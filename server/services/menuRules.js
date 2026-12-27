// When a menu is served, and what may be chosen with a dish. No database here.
const { httpError } = require('./httpError');
const { localClock } = require('./businessDay');

const minutes = (text) => { const [h, m] = text.split(':').map(Number); return h * 60 + m; };

const menuIsOn = (menu, now, settings) => {
  if (!menu.isActive) return false;
  const { weekday, minute } = localClock(now, settings);
  const onDay = (day) => !menu.days?.length || menu.days.includes(day);
  if (!menu.from) return onDay(weekday);
  const [from, to] = [minutes(menu.from), minutes(menu.to)];
  if (from < to) return onDay(weekday) && minute >= from && minute < to;
  // Past midnight it is still the menu of the evening before.
  return (onDay(weekday) && minute >= from) || (onDay((weekday + 6) % 7) && minute < to);
};

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const menuHours = (menu) => [
  menu.name, menu.days?.length ? menu.days.map((day) => DAYS[day]).join(' ') : '', menu.from ? `${menu.from} to ${menu.to}` : '',
].filter(Boolean).join(', ');

const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const cleanName = (value) => (typeof value === 'string' ? value.trim().slice(0, 60) : '');

/** The groups of choices to save with a dish: sizes are separate (variants). */
const readGroups = (groups) => {
  if (!Array.isArray(groups) || groups.length > 20) throw httpError(400, 'Choices must be a list of at most 20 groups');
  const unique = (list, what) => {
    if (list.some((item, i) => list.findIndex((other) => sameName(other.name, item.name)) !== i)) throw httpError(400, `Two ${what} have the same name`);
    return list;
  };
  return unique(groups.map((group) => {
    const name = cleanName(group?.name);
    if (!name) throw httpError(400, 'Give every group of choices a name');
    if (!Array.isArray(group.options) || !group.options.length || group.options.length > 50) throw httpError(400, `Add at least one choice to "${name}"`);
    if (![undefined, 'single', 'multiple'].includes(group.type)) throw httpError(400, 'A group takes one choice or several');
    return {
      name,
      type: group.type || 'single',
      required: group.required === true,
      options: unique(group.options.map((option) => {
        const optionName = cleanName(option?.name);
        const price = option?.price === '' || option?.price === null ? NaN : Number(option?.price ?? 0);
        if (!optionName) throw httpError(400, `Give every choice in "${name}" a name`);
        if (!Number.isFinite(price) || price < 0 || price > 1000000) throw httpError(400, `"${optionName}" needs a price of 0 or more`);
        return { name: optionName, price, isAvailable: option.isAvailable !== false };
      }), `choices in "${name}"`),
    };
  }), 'groups');
};

/** Check what a guest chose and give it the menu's prices. */
const priceOptions = (product, chosen) => {
  const groups = product.variationGroups || [];
  const wanted = Array.isArray(chosen) ? chosen.filter((o) => o && typeof o === 'object') : [];
  const priced = [];
  for (const { groupName, optionName } of wanted) {
    const group = groups.find((g) => sameName(g.name, groupName));
    const option = group?.options.find((o) => sameName(o.name, optionName));
    if (!option) throw httpError(400, `"${product.name}" no longer offers "${cleanName(optionName)}". Please choose again.`);
    if (option.isAvailable === false) throw httpError(400, `"${option.name}" for "${product.name}" is sold out`);
    if (priced.some((p) => p.groupName === group.name && (group.type === 'single' || p.optionName === option.name))) {
      throw httpError(400, `Choose ${group.type === 'single' ? 'only one' : 'each only once'} of "${group.name}" for "${product.name}"`);
    }
    priced.push({ groupName: group.name, optionName: option.name, price: option.price });
  }
  const missing = groups.find((g) => g.required && !priced.some((p) => p.groupName === g.name));
  if (missing) throw httpError(400, `Choose "${missing.name}" for "${product.name}"`);
  return priced;
};

module.exports = { menuIsOn, menuHours, minutes, readGroups, priceOptions };
