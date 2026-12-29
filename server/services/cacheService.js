const NodeCache = require('node-cache');
// A change clears this copy at once, but only in this process. Vercel runs
// several, so there the others may be behind for a few seconds at most.
const menuCache = new NodeCache({ stdTTL: process.env.VERCEL ? 10 : 600, checkperiod: 120 });

const getCachedMenu = () => {
  return menuCache.get('full_menu');
};

const setCachedMenu = (menuData) => {
  menuCache.set('full_menu', menuData);
};

// The same menu with what is served at this moment, ready to send. Every visitor
// asks for it. Kept for seconds, because a menu's hours may begin or end.
const SECONDS = 5;
const getMenuAnswer = () => menuCache.get('answer');
const setMenuAnswer = (text) => menuCache.set('answer', text, SECONDS);

const clearMenuCache = () => {
  menuCache.del(['full_menu', 'answer']);
};

module.exports = { getMenuAnswer, setMenuAnswer, getCachedMenu, setCachedMenu, clearMenuCache };
