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
  updatePerformance
} = require('../controllers/staffController');
const { protect } = require('../middleware/authMiddleware');
const { onlyAdmin, accountAdmin } = require('../middleware/adminMiddleware');

// All routes require admin authentication. Managing staff accounts stays
// available to an admin on leave; attendance, salary, shifts and performance
// are operational (onlyAdmin).
router.use(protect, accountAdmin);

// Dashboard stats (must be before /:id routes)
router.get('/dashboard/stats', getStaffStats);

// Bulk attendance
router.post('/attendance/bulk', onlyAdmin, bulkMarkAttendance);

// CRUD
router.route('/')
  .get(getAllStaff)
  .post(createStaff);

router.route('/:id')
  .get(getStaffById)
  .put(updateStaff)
  .delete(deleteStaff);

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
