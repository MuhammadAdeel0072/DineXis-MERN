// A dish chosen at the counter or for a table, before it is sent.
export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export const notSold = (product) => {
  if (product.isAvailable === false || (product.trackStock && product.countInStock <= 0)) return 'Sold out';
  if (product.isServed === false) return product.servedWhen ? `Only ${product.servedWhen}` : 'Not served now';
  return '';
};

export const toItems = (cart) => cart.map(({ product, variantName, selectedOptions, qty, notes }) => ({
  product: product._id, variantName, selectedOptions: selectedOptions.map(({ groupName, optionName }) => ({ groupName, optionName })), qty, notes,
}));

const choices = (line) => [line.variantName, ...line.selectedOptions.map((o) => `${o.groupName}:${o.optionName}`)].join('|');

/** The same dish with the same choices is counted up, unless it has a note. */
export const addLine = (cart, { product, variantName, selectedOptions = [] }) => {
  const line = { key: newId(), product, variantName, selectedOptions, qty: 1, notes: '' };
  const same = cart.find((old) => old.product._id === product._id && !old.notes && choices(old) === choices(line));
  return same ? cart.map((old) => (old === same ? { ...old, qty: old.qty + 1 } : old)) : [...cart, line];
};
export const changeLine = (cart, key, fields) => cart.map((line) => (line.key === key ? { ...line, ...fields } : line)).filter((line) => line.qty > 0);
