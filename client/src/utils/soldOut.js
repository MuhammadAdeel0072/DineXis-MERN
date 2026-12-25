export const isSoldOut = (product) => product.isAvailable === false
  || Boolean(product.trackStock && product.countInStock <= 0);
