const express = require('express');
const router = express.Router();
const { readZones, readAllZones, addZone, changeZone, switchZone, deleteZone } = require('../controllers/zoneController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

const owner = requirePermission('owner'); // areas and fees are the owner's decision

router.get('/', readZones);
router.get('/all', protect, requirePermission('orders.manage'), readAllZones);
router.post('/', protect, owner, addZone);
router.put('/:id', protect, owner, changeZone);
router.patch('/:id/active', protect, requirePermission('orders.manage'), switchZone);
router.delete('/:id', protect, owner, deleteZone);

module.exports = router;
