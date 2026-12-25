const express = require('express');
const router = express.Router();
const {
    createQuiz,
    getQuizzes,
    getQuizById,
    updateQuiz,
    deleteQuiz,
    publishQuiz,
    getQuizAttempts,
    getQuizResults,
    startQuiz,
    submitQuiz,
    getStudentQuizzes,
    getStudentAttempts
} = require('../controllers/quizController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

// Student specific routes MUST precede /:id
router.get('/student/my-quizzes', protect, allowRoles('student'), getStudentQuizzes);
router.get('/student/my-attempts', protect, allowRoles('student'), getStudentAttempts);

router.post('/', protect, allowRoles('teacher'), createQuiz);
router.get('/', protect, allowRoles('teacher', 'admin'), getQuizzes);
router.get('/:id', protect, allowRoles('teacher', 'admin'), getQuizById);
router.put('/:id', protect, allowRoles('teacher'), updateQuiz);
router.delete('/:id', protect, allowRoles('teacher', 'admin'), deleteQuiz);
router.post('/:id/publish', protect, allowRoles('teacher'), publishQuiz);
router.get('/:id/attempts', protect, allowRoles('teacher', 'admin'), getQuizAttempts);
router.get('/:id/results', protect, allowRoles('teacher', 'admin'), getQuizResults);
router.post('/:id/start', protect, allowRoles('student'), startQuiz);
router.post('/:id/submit', protect, allowRoles('student'), submitQuiz);

module.exports = router;
