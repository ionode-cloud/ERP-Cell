const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Certificate = require('../models/Certificate');
const Student = require('../models/Student');
const { isValidObjectId, isSafeUrlOrFilename, pickAllowedFields } = require('../utils/security');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
const VALID_TYPES = new Set(['Course Completion', 'Merit', 'Achievement', 'Bonafide', 'Transfer', 'Other']);
const VALID_STATUSES = new Set(['Issued', 'Revoked']);

// @desc  Get issued certificates for logged-in student
// @route GET /api/certificates/me
const getMyCertificates = async (req, res) => {
    try {
        const student = await Student.findOne({ userId: req.user._id, isActive: true });
        if (!student) return res.status(404).json({ success: false, message: 'Student profile not found' });

        const certificates = await Certificate.find({
            student: student._id,
            status: 'Issued'
        })
            .populate('issuedBy', 'name')
            .sort({ issueDate: -1, createdAt: -1 });

        res.json({ success: true, data: certificates });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve certificates' });
    }
};

// @desc  Get all certificates (admin only)
// @route GET /api/certificates
const getAllCertificates = async (req, res) => {
    try {
        const { studentId, status } = req.query;
        const query = {};
        if (studentId) {
            if (!isValidObjectId(String(studentId))) {
                return res.status(400).json({ success: false, message: 'Invalid studentId' });
            }
            query.student = studentId;
        }
        if (typeof status === 'string' && VALID_STATUSES.has(status)) {
            query.status = status;
        }

        const certificates = await Certificate.find(query)
            .populate({ path: 'student', select: 'name rollNo email branch semester', populate: { path: 'branch', select: 'name code' } })
            .populate('issuedBy', 'name loginId')
            .sort({ createdAt: -1 });

        res.json({ success: true, data: certificates });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve certificates' });
    }
};

// @desc  Issue a certificate (admin only)
// @route POST /api/certificates
const issueCertificate = async (req, res) => {
    try {
        const { studentId, certificateTitle, certificateType, certificateNumber, issueDate, fileUrl, remarks } = req.body;

        if (!isValidObjectId(String(studentId || ''))) {
            return res.status(400).json({ success: false, message: 'Valid studentId is required' });
        }
        if (typeof certificateTitle !== 'string' || !certificateTitle.trim()) {
            return res.status(400).json({ success: false, message: 'certificateTitle is required' });
        }
        if (typeof fileUrl !== 'string' || !fileUrl.trim() || !isSafeUrlOrFilename(fileUrl)) {
            return res.status(400).json({ success: false, message: 'Valid and safe certificate fileUrl is required' });
        }

        const safeType = certificateType || 'Achievement';
        if (!VALID_TYPES.has(safeType)) {
            return res.status(400).json({ success: false, message: 'Invalid certificateType' });
        }

        const student = await Student.findOne({ _id: studentId, isActive: true });
        if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

        const cleanNumber = (typeof certificateNumber === 'string' && certificateNumber.trim())
            ? certificateNumber.trim().toUpperCase()
            : `CERT-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const existing = await Certificate.findOne({ certificateNumber: cleanNumber });
        if (existing) {
            return res.status(400).json({ success: false, message: 'Certificate number already exists' });
        }

        const parsedDate = issueDate ? new Date(issueDate) : new Date();
        if (Number.isNaN(parsedDate.getTime())) {
            return res.status(400).json({ success: false, message: 'Invalid issueDate' });
        }

        const cert = await Certificate.create({
            student: student._id,
            certificateTitle: certificateTitle.trim(),
            certificateType: safeType,
            certificateNumber: cleanNumber,
            issueDate: parsedDate,
            issuedBy: req.user._id,
            fileUrl: fileUrl.trim(),
            remarks: typeof remarks === 'string' ? remarks.trim().slice(0, 500) : '',
            status: 'Issued'
        });

        const populated = await Certificate.findById(cert._id)
            .populate({ path: 'student', select: 'name rollNo email branch semester', populate: { path: 'branch', select: 'name code' } })
            .populate('issuedBy', 'name loginId');

        res.status(201).json({ success: true, data: populated, message: 'Certificate issued successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to issue certificate' });
    }
};

// @desc  Update / revoke certificate (admin only)
// @route PUT /api/certificates/:id
const updateCertificate = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid certificate ID' });
        }

        const updates = pickAllowedFields(req.body, [
            'certificateTitle', 'certificateType', 'issueDate', 'fileUrl', 'status', 'remarks'
        ]);
        if (updates.certificateTitle !== undefined) {
            if (typeof updates.certificateTitle !== 'string' || !updates.certificateTitle.trim()) {
                return res.status(400).json({ success: false, message: 'certificateTitle must be a non-empty string' });
            }
            updates.certificateTitle = updates.certificateTitle.trim().slice(0, 200);
        }
        if (updates.certificateType !== undefined && !VALID_TYPES.has(updates.certificateType)) {
            return res.status(400).json({ success: false, message: 'Invalid certificateType' });
        }
        if (updates.status !== undefined && !VALID_STATUSES.has(updates.status)) {
            return res.status(400).json({ success: false, message: 'Invalid status' });
        }
        if (updates.issueDate !== undefined) {
            const parsedDate = new Date(updates.issueDate);
            if (Number.isNaN(parsedDate.getTime())) {
                return res.status(400).json({ success: false, message: 'Invalid issueDate' });
            }
            updates.issueDate = parsedDate;
        }
        if (updates.remarks !== undefined) {
            if (typeof updates.remarks !== 'string') {
                return res.status(400).json({ success: false, message: 'remarks must be a string' });
            }
            updates.remarks = updates.remarks.trim().slice(0, 500);
        }
        if (updates.fileUrl !== undefined && (!updates.fileUrl || !isSafeUrlOrFilename(updates.fileUrl))) {
            return res.status(400).json({ success: false, message: 'Invalid or unsafe fileUrl' });
        }

        const cert = await Certificate.findByIdAndUpdate(
            req.params.id,
            { $set: updates },
            { new: true, runValidators: true }
        )
            .populate({ path: 'student', select: 'name rollNo email branch semester', populate: { path: 'branch', select: 'name code' } })
            .populate('issuedBy', 'name loginId');

        if (!cert) return res.status(404).json({ success: false, message: 'Certificate not found' });
        res.json({ success: true, data: cert });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update certificate' });
    }
};

// @desc  Delete certificate (admin only)
// @route DELETE /api/certificates/:id
const deleteCertificate = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid certificate ID' });
        }
        const cert = await Certificate.findByIdAndDelete(req.params.id);
        if (!cert) return res.status(404).json({ success: false, message: 'Certificate not found' });
        res.json({ success: true, message: 'Certificate deleted' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete certificate' });
    }
};

// @desc  Download / verify certificate access (admin: any; student: own Issued certificate only)
// @route GET /api/certificates/:id/download
const downloadCertificate = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid certificate ID' });
        }

        const cert = await Certificate.findById(req.params.id);
        if (!cert) return res.status(404).json({ success: false, message: 'Certificate not found' });

        if (req.user.role === 'student') {
            const student = await Student.findOne({ userId: req.user._id, isActive: true }).select('_id');
            if (!student || String(cert.student) !== String(student._id) || cert.status !== 'Issued') {
                return res.status(403).json({ success: false, message: 'Access denied for this certificate' });
            }
        }

        if (cert.fileUrl.startsWith('/api/uploads/')) {
            const filename = path.basename(cert.fileUrl);
            if (!/^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/i.test(filename)) {
                return res.status(400).json({ success: false, message: 'Invalid certificate file path' });
            }
            const resolvedBase = path.resolve(UPLOAD_DIR);
            const resolvedFile = path.resolve(UPLOAD_DIR, filename);
            if (!resolvedFile.startsWith(resolvedBase + path.sep) || !fs.existsSync(resolvedFile)) {
                return res.status(404).json({ success: false, message: 'Certificate file not found on server' });
            }
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Content-Disposition', `attachment; filename="${cert.certificateNumber}${path.extname(filename)}"`);
            return res.sendFile(resolvedFile);
        }

        res.json({ success: true, data: { fileUrl: cert.fileUrl, certificateTitle: cert.certificateTitle } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to download certificate' });
    }
};

module.exports = {
    getMyCertificates,
    getAllCertificates,
    issueCertificate,
    updateCertificate,
    deleteCertificate,
    downloadCertificate
};
