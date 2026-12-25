const express = require('express');
const router = express.Router();
const {
    getNotices,
    getUnreadCount,
    markNoticesRead,
    getNoticeById,
    createNotice,
    updateNotice,
    deleteNotice
} = require('../controllers/noticeController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.use(protect);

router.get('/', allowRoles('admin', 'teacher', 'student'), getNotices);
router.get('/unread-count', allowRoles('admin', 'teacher', 'student'), getUnreadCount);
router.post('/mark-read', allowRoles('admin', 'teacher', 'student'), markNoticesRead);
router.get('/:id', allowRoles('admin', 'teacher', 'student'), getNoticeById);
router.post('/', allowRoles('admin'), createNotice);
router.put('/:id', allowRoles('admin'), updateNotice);
router.delete('/:id', allowRoles('admin'), deleteNotice);

module.exports = router;
