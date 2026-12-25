const Notice = require('../models/Notice');
const Branch = require('../models/Branch');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const {
    isValidObjectId,
    pickAllowedFields,
    isSafeUrlOrFilename
} = require('../utils/security');

const VALID_CATEGORIES = new Set(['Announcement', 'Academic', 'Exam', 'Event', 'Holiday', 'Urgent', 'Other']);
const VALID_AUDIENCES = new Set(['All', 'Students', 'Teachers']);
const NOTICE_FIELDS = ['title', 'content', 'category', 'targetAudience', 'branch', 'isPinned', 'expiresAt', 'attachmentUrl'];

async function resolveUserContext(user) {
    if (!user || !user.role) return { error: 'Unauthorized', status: 401 };
    if (user.role === 'admin') {
        return { role: 'admin', branchId: null };
    }
    if (user.role === 'teacher') {
        const teacher = await Teacher.findOne({ userId: user._id }).select('_id branch isActive');
        if (!teacher || teacher.isActive === false) {
            return { error: 'Teacher profile not found', status: 403 };
        }
        return { role: 'teacher', branchId: teacher.branch?._id || teacher.branch || null };
    }
    if (user.role === 'student') {
        const student = await Student.findOne({ userId: user._id }).select('_id branch isActive');
        if (!student || student.isActive === false) {
            return { error: 'Student profile not found', status: 403 };
        }
        return { role: 'student', branchId: student.branch?._id || student.branch || null };
    }
    return { error: 'Access denied', status: 403 };
}

function isNoticeVisibleToContext(notice, ctx, now = new Date()) {
    if (!notice || notice.isActive === false) return false;
    if (ctx.role === 'admin') return true;

    if (notice.expiresAt) {
        const exp = new Date(notice.expiresAt);
        if (!Number.isNaN(exp.getTime()) && exp < now) return false;
    }

    const audience = notice.targetAudience || 'All';
    if (ctx.role === 'student' && audience !== 'All' && audience !== 'Students') return false;
    if (ctx.role === 'teacher' && audience !== 'All' && audience !== 'Teachers') return false;

    const noticeBranchId = notice.branch?._id || notice.branch;
    if (noticeBranchId) {
        if (!ctx.branchId || String(noticeBranchId) !== String(ctx.branchId)) return false;
    }
    return true;
}

function formatNotice(notice, userId) {
    const obj = typeof notice.toObject === 'function' ? notice.toObject() : { ...notice };
    const readIds = Array.isArray(obj.readBy) ? obj.readBy : [];
    const isUnread = !readIds.some((id) => String(id) === String(userId));
    delete obj.readBy;
    return {
        ...obj,
        isUnread
    };
}

async function validateNoticePayload(rawBody, { partial = false } = {}) {
    const input = pickAllowedFields(rawBody, NOTICE_FIELDS);
    const clean = {};

    if (!partial || input.title !== undefined) {
        if (typeof input.title !== 'string' || !input.title.trim()) {
            return { error: 'Notice title is required' };
        }
        clean.title = input.title.trim().slice(0, 200);
    }

    if (!partial || input.content !== undefined) {
        if (typeof input.content !== 'string' || !input.content.trim()) {
            return { error: 'Notice content is required' };
        }
        clean.content = input.content.trim().slice(0, 5000);
    }

    if (input.category !== undefined) {
        if (!VALID_CATEGORIES.has(input.category)) {
            return { error: 'Invalid notice category' };
        }
        clean.category = input.category;
    }

    if (input.targetAudience !== undefined) {
        if (!VALID_AUDIENCES.has(input.targetAudience)) {
            return { error: 'Invalid target audience' };
        }
        clean.targetAudience = input.targetAudience;
    }

    if (input.branch !== undefined) {
        if (input.branch === null || input.branch === '') {
            clean.branch = null;
        } else {
            if (!isValidObjectId(String(input.branch))) {
                return { error: 'Invalid branch ID' };
            }
            const branchDoc = await Branch.findById(input.branch);
            if (!branchDoc || branchDoc.isActive === false) {
                return { error: 'Selected branch not found' };
            }
            clean.branch = branchDoc._id;
        }
    }

    if (input.isPinned !== undefined) {
        clean.isPinned = Boolean(input.isPinned);
    }

    if (input.expiresAt !== undefined) {
        if (input.expiresAt === null || input.expiresAt === '') {
            clean.expiresAt = null;
        } else {
            const exp = new Date(input.expiresAt);
            if (Number.isNaN(exp.getTime())) {
                return { error: 'Invalid expiry date' };
            }
            clean.expiresAt = exp;
        }
    }

    if (input.attachmentUrl !== undefined) {
        if (input.attachmentUrl === '' || input.attachmentUrl === null) {
            clean.attachmentUrl = '';
        } else if (typeof input.attachmentUrl !== 'string' || !isSafeUrlOrFilename(input.attachmentUrl)) {
            return { error: 'Invalid or unsafe attachmentUrl' };
        } else {
            clean.attachmentUrl = input.attachmentUrl.trim();
        }
    }

    return { data: clean };
}

// @desc  Get all notices visible to logged-in user (admin: all; teacher/student: scoped by role, branch & expiry)
// @route GET /api/notices
const getNotices = async (req, res) => {
    try {
        const ctx = await resolveUserContext(req.user);
        if (ctx.error) return res.status(ctx.status).json({ success: false, message: ctx.error });

        const allActive = await Notice.find({ isActive: true })
            .populate('branch', 'name code')
            .populate('createdBy', 'name role')
            .sort({ isPinned: -1, createdAt: -1 });

        const now = new Date();
        let visible = allActive.filter((n) => isNoticeVisibleToContext(n, ctx, now));
        const unreadCount = visible.reduce(
            (count, n) => count + (Array.isArray(n.readBy) && n.readBy.some((id) => String(id) === String(req.user._id)) ? 0 : 1),
            0
        );

        const { category, targetAudience, search } = req.query;
        if (typeof category === 'string' && VALID_CATEGORIES.has(category)) {
            visible = visible.filter((n) => n.category === category);
        }
        if (ctx.role === 'admin' && typeof targetAudience === 'string' && VALID_AUDIENCES.has(targetAudience)) {
            visible = visible.filter((n) => n.targetAudience === targetAudience);
        }
        if (typeof search === 'string' && search.trim()) {
            const q = search.trim().toLowerCase();
            visible = visible.filter((n) =>
                String(n.title || '').toLowerCase().includes(q) ||
                String(n.content || '').toLowerCase().includes(q)
            );
        }

        visible.sort((a, b) => {
            if (Boolean(b.isPinned) !== Boolean(a.isPinned)) return b.isPinned ? 1 : -1;
            return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
        });

        res.json({
            success: true,
            data: visible.map((n) => formatNotice(n, req.user._id)),
            unreadCount
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to load notices' });
    }
};

// @desc  Lightweight unread notice count + latest unread summary for blinking alerts
// @route GET /api/notices/unread-count
const getUnreadCount = async (req, res) => {
    try {
        const ctx = await resolveUserContext(req.user);
        if (ctx.error) return res.status(ctx.status).json({ success: false, message: ctx.error });

        const allActive = await Notice.find({ isActive: true }).sort({ createdAt: -1 });
        const now = new Date();
        const visible = allActive.filter((n) => isNoticeVisibleToContext(n, ctx, now));
        const unread = visible
            .filter((n) => !(Array.isArray(n.readBy) && n.readBy.some((id) => String(id) === String(req.user._id))))
            .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

        const latest = unread[0]
            ? {
                _id: unread[0]._id,
                title: unread[0].title,
                category: unread[0].category,
                createdAt: unread[0].createdAt
            }
            : null;

        res.json({
            success: true,
            unreadCount: unread.length,
            latestNotice: latest
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to check unread notices' });
    }
};

// @desc  Mark all currently visible active notices as read for current user
// @route POST /api/notices/mark-read
const markNoticesRead = async (req, res) => {
    try {
        const ctx = await resolveUserContext(req.user);
        if (ctx.error) return res.status(ctx.status).json({ success: false, message: ctx.error });

        const allActive = await Notice.find({ isActive: true }).select('_id targetAudience branch expiresAt isActive readBy');
        const now = new Date();
        const visibleIds = allActive
            .filter((n) => isNoticeVisibleToContext(n, ctx, now))
            .map((n) => n._id);

        if (visibleIds.length > 0) {
            await Notice.updateMany(
                { _id: { $in: visibleIds } },
                { $addToSet: { readBy: req.user._id } }
            );
        }

        res.json({ success: true, unreadCount: 0 });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to mark notices as read' });
    }
};

// @desc  Get single notice (enforces audience/branch visibility)
// @route GET /api/notices/:id
const getNoticeById = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid notice ID' });
        }

        const ctx = await resolveUserContext(req.user);
        if (ctx.error) return res.status(ctx.status).json({ success: false, message: ctx.error });

        const notice = await Notice.findById(req.params.id)
            .populate('branch', 'name code')
            .populate('createdBy', 'name role');
        if (!notice || notice.isActive === false) {
            return res.status(404).json({ success: false, message: 'Notice not found' });
        }

        if (!isNoticeVisibleToContext(notice, ctx, new Date())) {
            return res.status(403).json({ success: false, message: 'Access denied for this notice' });
        }

        res.json({ success: true, data: formatNotice(notice, req.user._id) });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve notice' });
    }
};

// @desc  Create notice (admin only)
// @route POST /api/notices
const createNotice = async (req, res) => {
    try {
        const result = await validateNoticePayload(req.body, { partial: false });
        if (result.error) {
            return res.status(400).json({ success: false, message: result.error });
        }

        const created = await Notice.create({
            ...result.data,
            readBy: [],
            createdBy: req.user._id,
            isActive: true
        });

        const populated = await Notice.findById(created._id)
            .populate('branch', 'name code')
            .populate('createdBy', 'name role');

        res.status(201).json({
            success: true,
            data: formatNotice(populated, req.user._id),
            message: 'Notice published successfully'
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to publish notice' });
    }
};

// @desc  Update notice (admin only)
// @route PUT /api/notices/:id
const updateNotice = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid notice ID' });
        }

        const existing = await Notice.findById(req.params.id);
        if (!existing || existing.isActive === false) {
            return res.status(404).json({ success: false, message: 'Notice not found' });
        }

        const result = await validateNoticePayload(req.body, { partial: true });
        if (result.error) {
            return res.status(400).json({ success: false, message: result.error });
        }

        if (Object.keys(result.data).length === 0) {
            return res.status(400).json({ success: false, message: 'No valid update fields provided' });
        }

        const updated = await Notice.findByIdAndUpdate(
            req.params.id,
            { $set: result.data },
            { new: true, runValidators: true }
        )
            .populate('branch', 'name code')
            .populate('createdBy', 'name role');

        res.json({
            success: true,
            data: formatNotice(updated, req.user._id),
            message: 'Notice updated successfully'
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to update notice' });
    }
};

// @desc  Delete notice (soft delete, admin only)
// @route DELETE /api/notices/:id
const deleteNotice = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid notice ID' });
        }

        const existing = await Notice.findById(req.params.id);
        if (!existing || existing.isActive === false) {
            return res.status(404).json({ success: false, message: 'Notice not found' });
        }

        await Notice.findByIdAndUpdate(req.params.id, { $set: { isActive: false } });
        res.json({ success: true, message: 'Notice deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to delete notice' });
    }
};

module.exports = {
    getNotices,
    getUnreadCount,
    markNoticesRead,
    getNoticeById,
    createNotice,
    updateNotice,
    deleteNotice
};
