// Where we deliver, when, and what it costs there.
const mongoose = require('mongoose');
const DeliveryZone = require('../models/DeliveryZone');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');
const { menuIsOn, menuHours } = require('./menuRules');
const { readBranch, MAIN } = require('./branchService');

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const clean = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const keyOf = (name) => name.toLowerCase();
const hoursOf = (zone) => menuHours({ ...zone, name: '' });

const readFigure = (value, message) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1000000) throw httpError(400, message);
  return Math.round(value); // whole rupees, like every order total
};

const FIELDS = ['name', 'areas', 'fee', 'freeAbove', 'minOrder', 'isActive', 'days', 'from', 'to'];
const NEW = { areas: [], minOrder: 0, isActive: true, days: [], from: '', to: '' };
const readZone = (body, saved) => {
  const input = { ...NEW };
  for (const key of FIELDS) {
    if (saved && saved[key] !== undefined) input[key] = saved[key];
    if (body[key] !== undefined) input[key] = body[key];
  }
  const name = clean(input.name, 60);
  if (!name) throw httpError(400, 'Give the zone a name');
  if (!Array.isArray(input.areas) || !input.areas.length || input.areas.length > 200) throw httpError(400, 'Add at least one area');
  const areas = [...input.areas].map((area) => clean(area, 80));
  if (areas.some((area) => !area)) throw httpError(400, 'Every area needs a name');
  const areaKeys = areas.map(keyOf);
  if (new Set(areaKeys).size !== areas.length) throw httpError(400, 'The same area is in the list twice');
  const { days, from, to, isActive } = input;
  if (!Array.isArray(days) || days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) throw httpError(400, 'Choose days of the week');
  if ((from || to) && (!TIME.test(from) || !TIME.test(to) || from === to)) throw httpError(400, 'Enter when delivery starts and ends, such as 12:00 and 23:00');
  if (typeof isActive !== 'boolean') throw httpError(400, 'isActive must be true or false');
  return {
    name, key: keyOf(name), areas, areaKeys, isActive, from: from || '', to: to || '',
    fee: readFigure(input.fee, 'Enter the delivery fee, 0 or more'),
    minOrder: readFigure(input.minOrder, 'Enter the smallest order, 0 or more'),
    freeAbove: input.freeAbove === null || input.freeAbove === undefined ? undefined : readFigure(input.freeAbove, 'Enter the amount for free delivery, or leave it empty'),
    days: [...new Set(days)].sort(),
  };
};

const taken = (error) => {
  if (error.code !== 11000) throw error;
  throw httpError(409, error.keyPattern?.key ? 'There is already a zone with this name' : 'One of these areas is already in another zone');
};
const inWords = (zone) => `fee ${zone.fee}, smallest order ${zone.minOrder}, ${zone.freeAbove === undefined ? 'never free' : `free above ${zone.freeAbove}`}, ${zone.areas.join(', ')}${hoursOf(zone) ? `, ${hoursOf(zone)}` : ''}${zone.isActive ? '' : ', switched off'}`;

const find = async (id) => {
  const zone = mongoose.isValidObjectId(id) && await DeliveryZone.findById(id);
  if (!zone) throw httpError(404, 'Zone not found');
  return zone;
};
const saveZone = (body, { id, actor }) => runInTransaction(async () => {
  const zone = id ? await find(id) : new DeliveryZone();
  const before = id && inWords(zone.toObject());
  zone.set(readZone(body, id ? zone.toObject() : null));
  if (body.branchId !== undefined) zone.branch = (await readBranch(body.branchId)) || undefined; // who cooks for it
  await zone.save();
  const after = inWords(zone.toObject());
  if (before !== after) await recordAudit(actor, id ? 'zone.changed' : 'zone.added', id ? `Delivery zone ${zone.name}: from ${before}; to ${after}` : `Added the delivery zone ${zone.name}: ${after}`, { entity: 'zone', entityId: zone._id });
  return zone.toObject();
}).catch(taken);

const removeZone = (id, actor) => runInTransaction(async () => {
  const zone = await find(id);
  await zone.deleteOne();
  await recordAudit(actor, 'zone.removed', `Removed the delivery zone ${zone.name}: ${inWords(zone.toObject())}`, { entity: 'zone', entityId: zone._id });
});

const listZones = () => DeliveryZone.find().sort({ name: 1 }).lean();

const forVisitors = (zone, settings, now = new Date()) => ({
  _id: zone._id, name: zone.name, areas: zone.areas, fee: zone.fee, freeAbove: zone.freeAbove ?? null, minOrder: zone.minOrder,
  hours: hoursOf(zone), isOpen: menuIsOn(zone, now, settings),
});

/**
 * What delivery to `area` means for this basket. `settings` are those to price
 * with; `problem` says why the order cannot be delivered as it is.
 */
const checkDelivery = async (area, itemsPrice, settings, known) => {
  const zones = known || await listZones();
  if (!zones.length) return { area: clean(area, 100), settings };
  const wanted = keyOf(clean(area, 80));
  if (!wanted) return { problem: 'Choose your delivery area' };
  const zone = zones.find((z) => z.areaKeys.includes(wanted));
  if (!zone) return { problem: 'We do not deliver to this area. Choose another area, or collect your order.' };
  const found = {
    zone, area: zone.areas[zone.areaKeys.indexOf(wanted)],
    settings: { ...settings, deliveryFee: zone.fee, freeDeliveryAbove: zone.freeAbove || 0 },
  };
  if (!menuIsOn(zone, new Date(), settings)) {
    const hours = zone.isActive ? hoursOf(zone) : '';
    return { ...found, problem: `We cannot deliver to ${found.area} right now${hours ? ` (${hours})` : ''}` };
  }
  if (itemsPrice < zone.minOrder) return { ...found, problem: `The smallest order for ${found.area} is Rs. ${zone.minOrder}. Your food comes to Rs. ${itemsPrice}.` };
  return found;
};

/** For staff: everything, with the branch that cooks for it. */
const forStaff = (zone, settings) => ({ ...zone, ...forVisitors(zone, settings), branchId: zone.branch ? String(zone.branch) : MAIN });

module.exports = { forStaff, listZones, saveZone, removeZone, forVisitors, checkDelivery };
