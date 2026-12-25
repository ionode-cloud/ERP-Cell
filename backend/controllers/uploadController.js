const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const Certificate = require('../models/Certificate');
const Notice = require('../models/Notice');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

const ALLOWED_MIME_EXTENSIONS = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'application/pdf': '.pdf'
};

/**
 * Inspects file magic bytes to prevent MIME/extension spoofing.
 */
function detectFileTypeByMagicBytes(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return { mime: 'image/jpeg', ext: '.jpg' };
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
        buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
    ) {
        return { mime: 'image/png', ext: '.png' };
    }
    // WEBP: RIFF....WEBP
    if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
        return { mime: 'image/webp', ext: '.webp' };
    }
    // PDF: %PDF-
    if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
        return { mime: 'application/pdf', ext: '.pdf' };
    }
    return null;
}

// @desc  Upload a validated photo or PDF document
// @route POST /api/uploads
const uploadFile = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file uploaded' });
        }

        const kind = req.body?.kind === 'document' ? 'document' : 'image';
        const detected = detectFileTypeByMagicBytes(req.file.buffer);
        if (!detected) {
            return res.status(400).json({
                success: false,
                message: 'Unsupported or invalid file content. Only JPEG, PNG, WEBP, and PDF files are allowed.'
            });
        }

        if (kind === 'image' && detected.mime === 'application/pdf') {
            return res.status(400).json({
                success: false,
                message: 'PDF files are not allowed for photo fields. Upload JPEG, PNG, or WEBP.'
            });
        }

        const declaredExt = path.extname(req.file.originalname || '').toLowerCase();
        const validDeclaredExts = detected.ext === '.jpg' ? ['.jpg', '.jpeg'] : [detected.ext];
        if (declaredExt && !validDeclaredExts.includes(declaredExt)) {
            return res.status(400).json({
                success: false,
                message: 'File extension does not match file content.'
            });
        }

        if (!ALLOWED_MIME_EXTENSIONS[req.file.mimetype] || ALLOWED_MIME_EXTENSIONS[req.file.mimetype] !== detected.ext) {
            return res.status(400).json({
                success: false,
                message: 'Declared MIME type does not match file content.'
            });
        }

        fs.mkdirSync(UPLOAD_DIR, { recursive: true });
        const safeFilename = `${crypto.randomUUID()}${detected.ext}`;
        const destPath = path.join(UPLOAD_DIR, safeFilename);
        fs.writeFileSync(destPath, req.file.buffer, { mode: 0o600 });

        res.status(201).json({
            success: true,
            data: {
                filename: safeFilename,
                originalName: path.basename(req.file.originalname || safeFilename).slice(0, 120),
                url: `/api/uploads/${safeFilename}`,
                mimeType: detected.mime,
                size: req.file.size
            }
        });
    } catch (error) {
        console.error(`[ERROR] Upload error: ${error.message}`);
        res.status(500).json({ success: false, message: 'File upload failed' });
    }
};

function matchesUploadReference(value, filename) {
    if (typeof value !== 'string' || !value) return false;
    const clean = value.trim();
    return clean === filename || clean === `/api/uploads/${filename}` || clean.endsWith(`/api/uploads/${filename}`);
}

async function canAccessUploadedFile(user, filename) {
    if (!user || !user.role) return false;
    if (user.role === 'admin') return true;

    const candidates = [`/api/uploads/${filename}`, filename];

    if (user.role === 'student') {
        const student = await Student.findOne({ userId: user._id })
            .select('_id isActive photoUrl fatherPhotoUrl motherPhotoUrl guardianPhotoUrl docUrl');
        if (!student || student.isActive === false) return false;

        const ownFields = [
            student.photoUrl,
            student.fatherPhotoUrl,
            student.motherPhotoUrl,
            student.guardianPhotoUrl,
            student.docUrl
        ];
        if (ownFields.some((val) => matchesUploadReference(val, filename))) {
            return true;
        }

        const cert = await Certificate.findOne({
            student: student._id,
            status: 'Issued',
            fileUrl: { $in: candidates }
        }).select('_id');
        if (cert) return true;

        const stuNotice = await Notice.findOne({
            isActive: true,
            attachmentUrl: { $in: candidates },
            targetAudience: { $in: ['All', 'Students'] }
        }).select('_id branch expiresAt');
        if (stuNotice && (!stuNotice.branch || String(stuNotice.branch) === String(student.branch))) {
            if (!stuNotice.expiresAt || new Date(stuNotice.expiresAt) >= new Date()) return true;
        }
        return false;
    }

    if (user.role === 'teacher') {
        const teacher = await Teacher.findOne({ userId: user._id })
            .select('_id branch isActive photoUrl docUrl');
        if (!teacher || teacher.isActive === false) return false;

        if ([teacher.photoUrl, teacher.docUrl].some((val) => matchesUploadReference(val, filename))) {
            return true;
        }

        const branchStudents = await Student.find({ branch: teacher.branch })
            .select('_id isActive photoUrl fatherPhotoUrl motherPhotoUrl guardianPhotoUrl docUrl');
        const activeStudents = branchStudents.filter((s) => s.isActive !== false);
        for (const stu of activeStudents) {
            const fields = [stu.photoUrl, stu.fatherPhotoUrl, stu.motherPhotoUrl, stu.guardianPhotoUrl, stu.docUrl];
            if (fields.some((val) => matchesUploadReference(val, filename))) {
                return true;
            }
        }

        const activeIds = activeStudents.map((s) => s._id);
        if (activeIds.length > 0) {
            const cert = await Certificate.findOne({
                student: { $in: activeIds },
                status: 'Issued',
                fileUrl: { $in: candidates }
            }).select('_id');
            if (cert) return true;
        }

        const tNotice = await Notice.findOne({
            isActive: true,
            attachmentUrl: { $in: candidates },
            targetAudience: { $in: ['All', 'Teachers'] }
        }).select('_id branch expiresAt');
        if (tNotice && (!tNotice.branch || String(tNotice.branch) === String(teacher.branch))) {
            if (!tNotice.expiresAt || new Date(tNotice.expiresAt) >= new Date()) return true;
        }
        return false;
    }

    return false;
}

// @desc  Serve uploaded file safely to authorized owners
// @route GET /api/uploads/:filename
const getUploadedFile = async (req, res) => {
    try {
        const { filename } = req.params;
        if (!/^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/i.test(filename)) {
            return res.status(400).json({ success: false, message: 'Invalid filename' });
        }

        const allowed = await canAccessUploadedFile(req.user, filename);
        if (!allowed) {
            return res.status(403).json({ success: false, message: 'Access denied for this file' });
        }

        const resolvedBase = path.resolve(UPLOAD_DIR);
        const resolvedFile = path.resolve(UPLOAD_DIR, filename);
        if (!resolvedFile.startsWith(resolvedBase + path.sep) || !fs.existsSync(resolvedFile)) {
            return res.status(404).json({ success: false, message: 'File not found' });
        }

        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, max-age=3600');
        if (filename.toLowerCase().endsWith('.pdf')) {
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        } else {
            res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
        }
        res.sendFile(resolvedFile);
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve file' });
    }
};

module.exports = { uploadFile, getUploadedFile, MAX_FILE_SIZE };
