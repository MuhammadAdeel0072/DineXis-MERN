const asyncHandler = require('express-async-handler');
const { saveMenu, removeMenu, listMenus } = require('../services/menuService');
const { clearMenuCache } = require('../services/cacheService');
const { emitEvent } = require('../services/socketService');

const announce = () => {
  clearMenuCache();
  emitEvent(null, 'adminAction', { type: 'menuUpdate' });
};

// @route   GET /api/menus
const getMenus = asyncHandler(async (req, res) => { res.json(await listMenus()); });

// @route   POST /api/menus {name, products, days, from, to, isActive}
const createMenu = asyncHandler(async (req, res) => {
  const menu = await saveMenu(req.body, { actor: req.user });
  announce();
  res.status(201).json(menu);
});

// @route   PUT /api/menus/:id
const updateMenu = asyncHandler(async (req, res) => {
  const menu = await saveMenu(req.body, { id: req.params.id, actor: req.user });
  announce();
  res.json(menu);
});

// @route   DELETE /api/menus/:id
const deleteMenu = asyncHandler(async (req, res) => {
  await removeMenu(req.params.id, req.user);
  announce();
  res.json({ message: 'Menu removed. Its dishes are served all day again.' });
});

module.exports = { getMenus, createMenu, updateMenu, deleteMenu };
