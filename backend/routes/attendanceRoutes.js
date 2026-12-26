const express = require('express');
const router = express.Router();
const {
    markAttendance,
    getStudentAttendance,
    getMyAttendance,
    getBranchAttendance,
    deleteSession,
    updateSession,
    getTeacherClasses,
    getTimetableClassStudents,
    submitTimetableAttendance,
    getTeacherAttendanceHistory
} = require('../controllers/attendanceController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/me', protect, allowRoles('student'), getMyAttendance);
router.get('/teacher/classes', protect, allowRoles('teacher'), getTeacherClasses);
router.get('/teacher/classes/:timetableId/students', protect, allowRoles('teacher'), getTimetableClassStudents);
router.post('/teacher/classes/:timetableId/submit', protect, allowRoles('teacher'), submitTimetableAttendance);
router.get('/teacher/history', protect, allowRoles('teacher'), getTeacherAttendanceHistory);
router.get('/student/:studentId', protect, allowRoles('admin', 'teacher'), getStudentAttendance);
router.get('/branch/:branchId', protect, allowRoles('admin', 'teacher'), getBranchAttendance);
router.post('/mark', protect, allowRoles('teacher', 'admin'), markAttendance);
router.delete('/session', protect, allowRoles('teacher', 'admin'), deleteSession);
router.put('/session', protect, allowRoles('teacher', 'admin'), updateSession);

module.exports = router;
