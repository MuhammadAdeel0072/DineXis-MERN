// Menus with hours, and which dishes are served at this moment.
const mongoose = require('mongoose');
const Menu = require('../models/Menu');
const Product = require('../models/Product');
const { getSettings } = require('./settingsService');
const { runInTransaction } = require('./transaction');
const { recordAudit } = require('./auditService');
const { httpError } = require('./httpError');
const { menuIsOn, menuHours } = require('./menuRules');

/** For dishes that are not served now: when they are. */
const notServedNow = async (settings, now = new Date()) => {
  const menus = await Menu.find({}).lean();
  const hours = new Map();
  const on = new Set();
  for (const menu of menus) {
    const isOn = menuIsOn(menu, now, settings);
    for (const id of menu.products.map(String)) {
      if (isOn) on.add(id);
      else hours.set(id, [...(hours.get(id) || []), ...(menu.isActive ? [menuHours(menu)] : [])]);
    }
  }
  for (const id of on) hours.delete(id);
  return new Map([...hours].map(([id, list]) => [id, list.join(' · ')]));
};

const withServed = async (products) => {
  const closed = await notServedNow(await getSettings());
  return products.map((product) => {
    const id = String(product._id);
    return closed.has(id) ? { ...product, isServed: false, servedWhen: closed.get(id) } : { ...product, isServed: true };
  });
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const readMenu = async (body, saved) => {
  const { name, products, days, from, to, isActive } = { ...(saved ? saved.toObject() : { products: [], days: [], from: '', to: '', isActive: true }), ...body };
  const clean = typeof name === 'string' ? name.trim().slice(0, 60) : '';
  if (!clean) throw httpError(400, 'Give the menu a name');
  if (!Array.isArray(days) || days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) throw httpError(400, 'Choose days of the week');
  if ((from || to) && (!TIME.test(from) || !TIME.test(to) || from === to)) throw httpError(400, 'Enter when the menu starts and ends, such as 07:00 and 11:00');
  if (typeof isActive !== 'boolean') throw httpError(400, 'isActive must be true or false');
  if (!Array.isArray(products) || products.some((id) => !mongoose.isValidObjectId(id))) throw httpError(400, 'Choose dishes from the list');
  const ids = [...new Set(products.map(String))];
  if (await Product.countDocuments({ _id: { $in: ids } }) !== ids.length) throw httpError(400, 'One of these dishes no longer exists');
  return { name: clean, key: clean.toLowerCase(), products: ids, days: [...new Set(days)].sort(), from: from || '', to: to || '', isActive };
};

const nameTaken = (error) => { throw error.code === 11000 ? httpError(409, 'There is already a menu with this name') : error; };

const saveMenu = (body, { id, actor }) => runInTransaction(async () => {
  const menu = id ? mongoose.isValidObjectId(id) && await Menu.findById(id) : new Menu();
  if (!menu) throw httpError(404, 'Menu not found');
  menu.set(await readMenu(body, id ? menu : null));
  await menu.save();
  await recordAudit(actor, id ? 'menu.hours_changed' : 'menu.added', `${id ? 'Changed' : 'Added'} the menu ${menuHours(menu)} with ${menu.products.length} dishes${menu.isActive ? '' : ' (switched off)'}`, { entity: 'menu', entityId: menu._id });
  return menu.toObject();
}).catch(nameTaken);

const removeMenu = (id, actor) => runInTransaction(async () => {
  const menu = mongoose.isValidObjectId(id) && await Menu.findByIdAndDelete(id);
  if (!menu) throw httpError(404, 'Menu not found');
  await recordAudit(actor, 'menu.removed', `Removed the menu ${menu.name}`, { entity: 'menu', entityId: menu._id });
});

const listMenus = async () => {
  const settings = await getSettings();
  const now = new Date();
  return (await Menu.find({}).sort({ name: 1 }).lean()).map((menu) => ({ ...menu, isOn: menuIsOn(menu, now, settings) }));
};

module.exports = { notServedNow, withServed, saveMenu, removeMenu, listMenus };
