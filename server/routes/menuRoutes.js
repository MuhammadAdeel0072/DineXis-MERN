const express = require('express');
const router = express.Router();
const { getMenus, createMenu, updateMenu, deleteMenu } = require('../controllers/menuController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('menu.manage'));
router.route('/').get(getMenus).post(createMenu);
router.route('/:id').put(updateMenu).delete(deleteMenu);

module.exports = router;
