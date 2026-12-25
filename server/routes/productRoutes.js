const express = require('express');
const router = express.Router();
const {
  getProducts,
  getProductsByMood,
  getProductById,
  createProduct,
  updateProduct,
  setAvailability,
  deleteProduct,
} = require('../controllers/productController');
const { protect, requirePermission } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');

router.route('/')
  .get(getProducts)
  .post(protect, admin, createProduct);

router.route('/mood/:mood').get(getProductsByMood);

router.patch('/:id/availability', protect, requirePermission('menu.availability'), setAvailability);

router.route('/:id')
  .get(getProductById)
  .put(protect, admin, updateProduct)
  .delete(protect, admin, deleteProduct);

module.exports = router;
