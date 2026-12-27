// Things to do every day: written by the owner, ticked off at each branch.
const mongoose = require('mongoose');
const Checklist = require('../models/Checklist');
const ChecklistTick = require('../models/ChecklistTick');
const { getSettings } = require('./settingsService');
const { businessDate } = require('./businessDay');
const { inBranch, currentBranch } = require('./branchScope');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { readDay } = require('./workTime');
const { httpError } = require('./httpError');

const WHEN = ['opening', 'during', 'closing'];
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
// An owner who looks at all branches ticks for the main one.
const here = (work) => inBranch(currentBranch() ?? null, work);

const readList = ({ name, when, items }, before) => {
  if (!text(name, 60)) throw httpError(400, 'Give the list a name');
  if (!WHEN.includes(when)) throw httpError(400, 'Choose when it is done');
  if (!Array.isArray(items) || !items.length || items.length > 60) throw httpError(400, 'Add 1 to 60 things to do');
  const known = new Set((before?.items || []).map((i) => String(i._id)));
  return {
    name: text(name, 60), when,
    items: items.map((item) => {
      const line = text(typeof item === 'string' ? item : item?.text, 200);
      if (!line) throw httpError(400, 'Say what has to be done');
      return { text: line, ...(known.has(String(item?._id)) && { _id: item._id }) };
    }),
  };
};

const saveList = (id, body, actor) => runInTransaction(async () => {
  const list = id ? mongoose.isValidObjectId(id) && await Checklist.findOne({ _id: id, isActive: true }) : new Checklist();
  if (!list) throw httpError(404, 'Checklist not found');
  list.set(readList(body, id && list));
  await list.save();
  await recordAudit(actor, 'checklist.changed', `${id ? 'Changed' : 'Added'} the checklist ${list.name}`, { entity: 'checklist', entityId: list._id });
  return list;
});

// Hidden, not deleted: earlier days still refer to it.
const removeList = (id, actor) => runInTransaction(async () => {
  const list = mongoose.isValidObjectId(id) && await Checklist.findOneAndUpdate({ _id: id, isActive: true }, { $set: { isActive: false } });
  if (!list) throw httpError(404, 'Checklist not found');
  await recordAudit(actor, 'checklist.changed', `Removed the checklist ${list.name}`, { entity: 'checklist', entityId: list._id });
});

const viewDay = (wanted) => here(async () => {
  const today = businessDate(new Date(), await getSettings());
  const day = wanted ? readDay(wanted) : today;
  const lists = await Checklist.find({ isActive: true }).sort({ name: 1 }).lean();
  const ticks = await ChecklistTick.find({ day }).lean();
  return {
    day, today,
    checklists: lists.sort((a, b) => WHEN.indexOf(a.when) - WHEN.indexOf(b.when)).map((list) => ({
      _id: list._id, name: list.name, when: list.when,
      items: list.items.map((item) => {
        const tick = ticks.find((t) => String(t.item) === String(item._id));
        return { _id: item._id, text: item.text, done: tick ? { by: tick.byName, at: tick.createdAt } : null };
      }),
    })),
  };
});

/** Tick something off for today, or take the tick back. */
const setTick = (listId, itemId, done, actor) => here(async () => {
  if (typeof done !== 'boolean') throw httpError(400, 'done must be true or false');
  const list = mongoose.isValidObjectId(listId) && await Checklist.findOne({ _id: listId, isActive: true }).lean();
  const item = list && list.items.find((i) => String(i._id) === itemId);
  if (!item) throw httpError(404, 'This is no longer on the list');
  const key = { checklist: list._id, item: item._id, day: businessDate(new Date(), await getSettings()) };
  if (!done) { await ChecklistTick.deleteOne(key); return; }
  try {
    await ChecklistTick.create({ ...key, text: item.text, by: actor._id, byName: [actor.firstName, actor.lastName].filter(Boolean).join(' ') });
  } catch (error) {
    if (error.code !== 11000) throw error; // someone else ticked it already
  }
});

module.exports = { saveList, removeList, viewDay, setTick };
