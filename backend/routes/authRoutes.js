const express = require('express');
const router = express.Router();
const {
    getCsrfToken,
    login,
    verifyMfaLogin,
    setupMfa,
    verifyMfaSetup,
    disableMfa,
    refreshAccessToken,
    logout,
    getMe,
    getSession,
    forgotPassword,
    resetPassword,
    changePassword
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { authLimiter } = require('../middleware/securityMiddleware');

router.get('/csrf-token', getCsrfToken);
router.post('/login', authLimiter, login);
router.post('/mfa/verify', authLimiter, verifyMfaLogin);
router.post('/mfa/setup', protect, setupMfa);
router.post('/mfa/verify-setup', protect, verifyMfaSetup);
router.post('/mfa/disable', protect, disableMfa);
router.post('/refresh', refreshAccessToken);
router.post('/logout', logout);
router.get('/session', getSession);
router.get('/me', protect, getMe);
router.post('/forgot-password', authLimiter, forgotPassword);
router.put('/reset-password/:resettoken', authLimiter, resetPassword);
router.put('/change-password', protect, authLimiter, changePassword);

module.exports = router;
