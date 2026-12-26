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

const clearMenuCache = () => {
  menuCache.del('full_menu');
};

module.exports = { getCachedMenu, setCachedMenu, clearMenuCache };
