const express = require('express');
const router = express.Router();
const {
    getTimetables,
    getMyTimetable,
    getTimetableById,
    createTimetable,
    createBulkTimetable,
    updateTimetable,
    deleteTimetable
} = require('../controllers/timetableController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/me', protect, allowRoles('teacher', 'student'), getMyTimetable);
router.get('/', protect, allowRoles('admin', 'teacher'), getTimetables);
router.get('/:id', protect, allowRoles('admin', 'teacher'), getTimetableById);
router.post('/bulk', protect, allowRoles('admin'), createBulkTimetable);
router.post('/', protect, allowRoles('admin'), createTimetable);
router.put('/:id', protect, allowRoles('admin'), updateTimetable);
router.delete('/:id', protect, allowRoles('admin'), deleteTimetable);

module.exports = router;
