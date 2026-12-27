// The restaurant's branches, and whether each takes online orders.
const mongoose = require('mongoose');
const Branch = require('../models/Branch');
const Order = require('../models/Order');
const CashShift = require('../models/CashShift');
const DeliveryZone = require('../models/DeliveryZone');
const Reservation = require('../models/Reservation');
const Staff = require('../models/Staff');
const { inBranch, currentBranch, sameBranch } = require('./branchScope');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');

const MAIN = 'main'; // what the apps call the main branch
const NO_RECORD = { name: 'Main branch', address: '', phone: '', isMain: true, isActive: true };
const text = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const view = (branch) => ({
  _id: branch.isMain ? MAIN : String(branch._id), name: branch.name, address: branch.address, phone: branch.phone, isMain: Boolean(branch.isMain),
  isActive: branch.isActive, isPaused: Boolean(branch.pausedAt), pauseReason: branch.pauseReason || '',
});

/** Every branch, the main one first. */
const listBranches = async () => {
  const saved = await Branch.find().sort({ name: 1 }).lean();
  return [saved.find((b) => b.isMain) || NO_RECORD, ...saved.filter((b) => !b.isMain)].map(view);
};
const hasBranches = async () => Boolean(await Branch.exists({ isMain: { $ne: true } }));
/** One part of a restaurant that has several. */
const isOnePart = async () => currentBranch() !== undefined && hasBranches();

/** The branch an app means: null for the main one, or its id. */
const readBranch = async (value, { active = true } = {}) => {
  if (value === undefined || value === null || value === '' || value === MAIN) return null;
  const branch = mongoose.isValidObjectId(value) && await Branch.findOne({ _id: value, isMain: { $ne: true } }).select('isActive').lean();
  if (!branch || (active && !branch.isActive)) throw httpError(400, 'Choose a branch from the list');
  return branch._id;
};
const findBranch = async (id) => view((id ? await Branch.findById(id).lean() : await Branch.findOne({ isMain: true }).lean()) || NO_RECORD);

/** Which branch an online order goes to, and why it cannot take it now. */
const branchForOrder = async ({ delivery, zone, branchId }) => {
  if (!delivery && !branchId && await Branch.exists({ isMain: { $ne: true }, isActive: true })) return { problem: 'Choose the branch where you will collect it' };
  const id = delivery ? zone?.branch || null : await readBranch(branchId);
  const branch = await findBranch(id);
  if (!branch.isActive) return { problem: 'This branch is closed' };
  const problem = branch.isPaused ? `We are not taking online orders right now${branch.pauseReason ? `: ${branch.pauseReason}` : ''}` : undefined;
  return { branch: id, problem };
};

// The record of the main branch is made when it is first needed.
const load = async (id) => {
  const branch = id === MAIN
    ? await Branch.findOneAndUpdate({ isMain: true }, { $inc: { changes: 1 }, $setOnInsert: { name: NO_RECORD.name, key: NO_RECORD.name.toLowerCase() } }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true })
    : mongoose.isValidObjectId(id) && await Branch.findOneAndUpdate({ _id: id, isMain: { $ne: true } }, { $inc: { changes: 1 } }, { returnDocument: 'after' });
  if (!branch) throw httpError(404, 'Branch not found');
  return branch;
};

const assertEmpty = async (branch) => {
  const inUse = [
    [Order, { status: { $nin: ['DELIVERED', 'CANCELLED'] } }, 'orders that are not finished'],
    [CashShift, { status: { $ne: 'closed' } }, 'a cash drawer that is not closed'],
    [Reservation, { status: { $in: ['Pending', 'Confirmed', 'Seated'] }, endsAt: { $gt: new Date() } }, 'bookings'],
    [DeliveryZone, { isActive: true }, 'delivery zones in use'],
    [Staff, { status: { $ne: 'Inactive' } }, 'staff'],
  ];
  for (const [Model, filter, what] of inUse) {
    if (await Model.exists({ ...filter, branch: branch._id })) throw httpError(409, `${branch.name} still has ${what}`);
  }
};

const saveBranch = (id, body, actor) => runInTransaction(async () => {
  const branch = id ? await load(id) : new Branch();
  const before = id && [branch.name, branch.address, branch.phone, branch.isActive ? 'open' : 'closed'].join(', ');
  const name = body.name === undefined ? branch.name : text(body.name, 60);
  if (!name) throw httpError(400, 'Give the branch a name');
  if (body.isActive !== undefined && typeof body.isActive !== 'boolean') throw httpError(400, 'isActive must be true or false');
  if (body.isActive === false && branch.isActive) {
    if (branch.isMain) throw httpError(409, 'The main branch cannot be closed');
    await assertEmpty(branch);
  }
  branch.set({ name, key: name.toLowerCase() });
  for (const [key, max] of [['address', 200], ['phone', 40]]) if (body[key] !== undefined) branch[key] = text(body[key], max);
  if (body.isActive !== undefined) branch.isActive = body.isActive;
  await branch.save();
  const after = [branch.name, branch.address, branch.phone, branch.isActive ? 'open' : 'closed'].join(', ');
  if (before !== after) await recordAudit(actor, id ? 'branch.changed' : 'branch.added', id ? `Branch from ${before}; to ${after}` : `Added the branch ${after}`, { entity: 'branch', entityId: branch._id });
  return view(branch);
}).catch((error) => { throw error.code === 11000 ? httpError(409, 'There is already a branch with this name') : error; });

/** Stop or start online orders. Staff do this for their own branch only. */
const setOrdering = async (id, { isPaused, reason }, actor) => {
  if (typeof isPaused !== 'boolean') throw httpError(400, 'isPaused must be true or false');
  const wanted = await readBranch(id, { active: false });
  if (currentBranch() !== undefined && !sameBranch(wanted, currentBranch())) throw httpError(403, 'You can only do this for your own branch');
  return runInTransaction(async () => {
    const branch = await load(id);
    if (Boolean(branch.pausedAt) === isPaused && (branch.pauseReason || '') === text(reason, 120)) return view(branch);
    branch.set(isPaused ? { pausedAt: new Date(), pauseReason: text(reason, 120) } : { pausedAt: undefined, pauseReason: undefined });
    await branch.save();
    await recordAudit(actor, 'branch.ordering', `${isPaused ? 'Stopped' : 'Started'} online orders at ${branch.name}${isPaused && branch.pauseReason ? `: ${branch.pauseReason}` : ''}`, { entity: 'branch', entityId: branch._id });
    return view(branch);
  });
};

/** `figures()` for each branch, one after the other. */
const compareBranches = async (figures) => {
  const rows = [];
  for (const branch of await listBranches()) {
    const id = branch.isMain ? null : new mongoose.Types.ObjectId(branch._id);
    rows.push({ branch, ...await inBranch(id, figures) });
  }
  return rows;
};

module.exports = { MAIN, listBranches, hasBranches, isOnePart, readBranch, findBranch, branchForOrder, saveBranch, setOrdering, compareBranches };
