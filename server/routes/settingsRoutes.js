const express = require('express');
const router = express.Router();
const { readSettings, readUnconfirmed, changeSettings } = require('../controllers/settingsController');
const { protect } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');

router.route('/')
  .get(readSettings)
  .put(protect, admin, changeSettings);

router.get('/unconfirmed', protect, admin, readUnconfirmed);

module.exports = router;
