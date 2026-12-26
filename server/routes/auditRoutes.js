const express = require('express');
const router = express.Router();
const { getAudit } = require('../controllers/auditController');
const { protect } = require('../middleware/authMiddleware');
const { adminOr } = require('../middleware/adminMiddleware');

router.get('/', protect, adminOr('audit.view'), getAudit);

module.exports = router;
