const express = require('express');
const router = express.Router();
const {
    getAllAdmins,
    createAdmin,
    resetAdminCredentials,
    changeOwnAdminPassword,
    toggleAdminStatus,
    deleteAdmin,
    getAllUsers,
    resetUserPassword,
    deleteUser
} = require('../controllers/adminController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');
const { authLimiter } = require('../middleware/securityMiddleware');

router.use(protect, allowRoles('admin'));

router.put('/me/password', authLimiter, changeOwnAdminPassword);
router.get('/users', getAllUsers);
router.post('/users/:id/reset-password', authLimiter, resetUserPassword);
router.delete('/users/:id', deleteUser);

router.get('/', getAllAdmins);
router.post('/', createAdmin);
router.post('/:id/credentials', authLimiter, resetAdminCredentials);
router.patch('/:id/status', toggleAdminStatus);
router.delete('/:id', deleteAdmin);

module.exports = router;
