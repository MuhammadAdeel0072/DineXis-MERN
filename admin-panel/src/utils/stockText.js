// Amounts of ingredients. The server keeps grams, millilitres and pieces;
// people read and type kilograms and litres too.
const BIG = { g: 'kg', ml: 'litre' };
const tidy = (n) => Math.round(n * 1000) / 1000;

export const UNIT_KINDS = [['g', 'Weight (g, kg)'], ['ml', 'Volume (ml, litre)'], ['piece', 'Pieces']];

/** 2500 g -> "2.5 kg" */
export const amountText = (quantity, unit) => {
  const minus = quantity < 0 ? '−' : '';
  const n = Math.abs(quantity);
  if (unit === 'piece') return `${minus}${tidy(n).toLocaleString()} ${n === 1 ? 'piece' : 'pieces'}`;
  return n >= 1000 ? `${minus}${tidy(n / 1000).toLocaleString()} ${BIG[unit]}${unit === 'ml' && n !== 1000 ? 's' : ''}` : `${minus}${tidy(n).toLocaleString()} ${unit}`;
};

/** A typed amount: { text, big }. `big` means kilograms or litres. */
export const emptyAmount = (big = true) => ({ text: '', big });
export const toAmount = (quantity, unit) => (unit !== 'piece' && quantity >= 1000 ? { text: String(tidy(quantity / 1000)), big: true } : { text: String(tidy(quantity)), big: false });
export const fromAmount = ({ text, big }, unit) => tidy(Number(text) * (big && BIG[unit] ? 1000 : 1));

export const bigUnit = (unit) => BIG[unit];
/** The price people compare: of a kilogram, a litre or one piece. */
export const priceOf = (cost, unit) => (BIG[unit] ? cost * 1000 : cost);
export const priceUnit = (unit) => (BIG[unit] ? `a ${BIG[unit]}` : 'each');

export const CAUSES = ['Spoiled', 'Expired', 'Dropped or spilled', 'Cooked wrong', 'Other'];
export const newKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
