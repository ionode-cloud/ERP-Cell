const express = require('express');
const multer = require('multer');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');
const { uploadFile, getUploadedFile, MAX_FILE_SIZE } = require('../controllers/uploadController');

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_SIZE, files: 1 },
    fileFilter: (req, file, cb) => {
        const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
        if (!allowed.includes(file.mimetype)) {
            return cb(new Error('Unsupported file type. Only JPEG, PNG, WEBP, and PDF are allowed.'));
        }
        cb(null, true);
    }
});

router.post('/', protect, allowRoles('admin'), (req, res, next) => {
    upload.single('file')(req, res, (err) => {
        if (err) {
            return res.status(400).json({ success: false, message: err.message || 'Invalid file upload' });
        }
        next();
    });
}, uploadFile);

router.get('/:filename', protect, getUploadedFile);

module.exports = router;
