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
const { adminOr } = require('../middleware/adminMiddleware');

router.route('/')
  .get(getProducts)
  .post(protect, adminOr('menu.manage'), createProduct);

router.route('/mood/:mood').get(getProductsByMood);

router.patch('/:id/availability', protect, requirePermission('menu.availability'), setAvailability);

router.route('/:id')
  .get(getProductById)
  .put(protect, adminOr('menu.manage'), updateProduct)
  .delete(protect, adminOr('menu.manage'), deleteProduct);

module.exports = router;
