const express = require('express');
const router = express.Router();
const { readSettings, changeSettings } = require('../controllers/settingsController');
const { protect } = require('../middleware/authMiddleware');
const { admin } = require('../middleware/adminMiddleware');

router.route('/')
  .get(readSettings)
  .put(protect, admin, changeSettings);

module.exports = router;
