const express = require('express');
const router = express.Router();
const { readSettings, readUnconfirmed, changeSettings, readTaxes, addTax, deleteTax } = require('../controllers/settingsController');
const { protect } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');

router.route('/')
  .get(readSettings)
  .put(protect, admin, changeSettings);

router.get('/unconfirmed', protect, admin, readUnconfirmed);

router.route('/taxes').get(protect, admin, readTaxes).post(protect, admin, addTax);
router.delete('/taxes/:id', protect, admin, deleteTax);

module.exports = router;
