// One id for each basket until its order is placed. If the reply gets lost, or
// the page is loaded again, trying again finds the same order instead of
// making a second one. After half an hour the same basket is a new order.
const KEY = 'dinexis_checkout_try';
const LASTS = 30 * 60 * 1000;

export const checkoutId = (basket) => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.basket === basket && Date.now() - saved.at < LASTS) return saved.id;
  } catch { /* start a new one */ }
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  localStorage.setItem(KEY, JSON.stringify({ basket, id, at: Date.now() }));
  return id;
};
export const checkoutDone = () => localStorage.removeItem(KEY);
