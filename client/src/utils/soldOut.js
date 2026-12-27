/** Whether a dish cannot be ordered now: sold out, or not on a menu that is served now. */
export const isSoldOut = (product) => product.isAvailable === false
  || product.isServed === false
  || Boolean(product.trackStock && product.countInStock <= 0);

export const soldOutText = (product) => (product.isAvailable !== false && product.isServed === false
  ? (product.servedWhen ? `Served ${product.servedWhen}` : 'Not served now') : 'Sold out');

/** Whether a size or something else has to be chosen, or can be. */
export const hasChoices = (product) => Boolean(product.variants?.length || product.variationGroups?.length);
