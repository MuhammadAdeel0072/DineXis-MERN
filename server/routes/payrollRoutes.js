const express = require('express');
const router = express.Router();
const pay = require('../controllers/payrollController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

router.use(protect, requirePermission('owner'));

router.get('/', pay.getMonth);
router.get('/export/:month/:format', pay.exportMonth);
router.route('/:staffId/term').get(pay.getTerms).put(pay.setTerm);
router.post('/:staffId/pay', pay.pay);
router.put('/:staffId/:month', pay.saveDraft);
router.post('/:staffId/:month/approve', pay.approve);
router.post('/:staffId/:month/reopen', pay.reopen);
router.get('/:staffId/:month/pdf', pay.getSlip);

module.exports = router;
