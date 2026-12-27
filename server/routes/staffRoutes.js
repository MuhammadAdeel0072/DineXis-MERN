const express = require('express');
const router = express.Router();
const {
  getStaffStats,
  getAllStaff,
  createStaff,
  getStaffById,
  updateStaff,
  deleteStaff,
  markAttendance,
  bulkMarkAttendance,
  getAttendance,
  updateSalary,
  updateShifts,
  updatePerformance,
  getPermissions,
  setPermissions,
  signOutEverywhere,
  inviteStaff
} = require('../controllers/staffController');
const { protect } = require('../middleware/authMiddleware');
const { onlyAdmin, accountAdmin, adminOr } = require('../middleware/adminMiddleware');

// All routes require admin authentication. Managing staff accounts stays
// available to an admin on leave; attendance, salary, shifts and performance
// are operational (onlyAdmin).
router.use(protect);

// Managers may list, add and invite people below them (see permissions.js);
// an admin on leave keeps access to accounts.
const mayAddStaff = (req, res, next) => (req.user.role === 'admin' ? next() : adminOr('staff.invite')(req, res, next));
router.route('/')
  .get(mayAddStaff, getAllStaff)
  .post(mayAddStaff, createStaff);
router.post('/:id/invite', mayAddStaff, inviteStaff);

router.use(accountAdmin);

// Dashboard stats (must be before /:id routes)
router.get('/dashboard/stats', getStaffStats);

// Bulk attendance
router.post('/attendance/bulk', onlyAdmin, bulkMarkAttendance);

// One person
router.route('/:id')
  .get(getStaffById)
  .put(updateStaff)
  .delete(deleteStaff);

// Access of one person
router.route('/:id/permissions').get(getPermissions).put(setPermissions);
router.post('/:id/signout', signOutEverywhere);

// Attendance
router.post('/:id/attendance', onlyAdmin, markAttendance);
router.get('/:id/attendance', onlyAdmin, getAttendance);

// Salary
router.put('/:id/salary', onlyAdmin, updateSalary);

// Shifts
router.put('/:id/shifts', onlyAdmin, updateShifts);

// Performance
router.put('/:id/performance', onlyAdmin, updatePerformance);

module.exports = router;
