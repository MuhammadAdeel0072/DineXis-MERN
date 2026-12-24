const express = require('express');
const router = express.Router();
const {
    getCategories,
    addCategory,
    deleteCategory,
    getCategoryProducts
} = require('../controllers/categoryController');
const { protect } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');

router.get('/', getCategories);
// Category writes are admin-only (controller documents Private/Admin;
// sibling product/deal routes already enforce this).
router.post('/', protect, admin, addCategory);
router.delete('/:name', protect, admin, deleteCategory);
router.get('/:categoryName/products', getCategoryProducts);

module.exports = router;
