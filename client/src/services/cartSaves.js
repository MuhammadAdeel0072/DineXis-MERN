import apiClient from './apiClient';

// One at a time: the server refuses two saves of a cart that arrive together,
// and a placed order empties the saved cart.
let last = Promise.resolve();

/** Runs after every save before it, whether or not those worked. */
export const afterSaves = (task) => {
  const run = last.then(task);
  last = run.catch(() => {});
  return run;
};

/** `wanted` says whether this is still the newest cart. True when it was saved. */
export const saveCart = (cartItems, wanted) => afterSaves(async () => {
  if (!wanted()) return false;
  await apiClient.post('/cart', { cartItems });
  return true;
});
