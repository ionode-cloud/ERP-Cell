const express = require('express');
const router = express.Router();
const {
    getAllAdmins,
    createAdmin,
    resetAdminCredentials,
    toggleAdminStatus,
    deleteAdmin
} = require('../controllers/adminController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.use(protect, allowRoles('admin'));

router.get('/', getAllAdmins);
router.post('/', createAdmin);
router.post('/:id/credentials', resetAdminCredentials);
router.patch('/:id/status', toggleAdminStatus);
router.delete('/:id', deleteAdmin);

module.exports = router;
