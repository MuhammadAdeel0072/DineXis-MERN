const express = require('express');
const router = express.Router();
const {
    getCategories,
    addCategory,
    renameCategory,
    deleteCategory,
    getCategoryProducts
} = require('../controllers/categoryController');
const { protect } = require('../middleware/authMiddleware');
const { adminOr } = require('../middleware/adminMiddleware');

router.get('/', getCategories);
// Category writes are admin-only (controller documents Private/Admin;
// sibling product/deal routes already enforce this).
router.post('/', protect, adminOr('menu.manage'), addCategory);
router.put('/:name', protect, adminOr('menu.manage'), renameCategory);
router.delete('/:name', protect, adminOr('menu.manage'), deleteCategory);
router.get('/:categoryName/products', getCategoryProducts);

module.exports = router;
