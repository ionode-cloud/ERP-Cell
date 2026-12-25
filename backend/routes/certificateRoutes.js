const express = require('express');
const router = express.Router();
const {
    getMyCertificates,
    getAllCertificates,
    issueCertificate,
    updateCertificate,
    deleteCertificate,
    downloadCertificate
} = require('../controllers/certificateController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/me', protect, allowRoles('student'), getMyCertificates);
router.get('/', protect, allowRoles('admin'), getAllCertificates);
router.post('/', protect, allowRoles('admin'), issueCertificate);
router.put('/:id', protect, allowRoles('admin'), updateCertificate);
router.delete('/:id', protect, allowRoles('admin'), deleteCertificate);
router.get('/:id/download', protect, allowRoles('admin', 'student'), downloadCertificate);

module.exports = router;
