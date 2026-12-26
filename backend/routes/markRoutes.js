const express = require('express');
const router = express.Router();
const {
    recordMark,
    recordMarksBulk,
    getBranchMarks,
    getMyMarks,
    updateMark,
    deleteMark
} = require('../controllers/markController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/me', protect, allowRoles('student'), getMyMarks);
router.get('/branch/:branchId', protect, allowRoles('admin', 'teacher'), getBranchMarks);
router.post('/bulk', protect, allowRoles('teacher', 'admin'), recordMarksBulk);
router.post('/', protect, allowRoles('teacher', 'admin'), recordMark);
router.put('/:id', protect, allowRoles('teacher', 'admin'), updateMark);
router.delete('/:id', protect, allowRoles('teacher', 'admin'), deleteMark);

module.exports = router;
