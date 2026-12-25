const mongoose = require('mongoose');

const noticeSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true, maxlength: 200 },
    content: { type: String, required: true, trim: true, maxlength: 5000 },
    category: {
        type: String,
        enum: ['Announcement', 'Academic', 'Exam', 'Event', 'Holiday', 'Urgent', 'Other'],
        default: 'Announcement'
    },
    targetAudience: {
        type: String,
        enum: ['All', 'Students', 'Teachers'],
        default: 'All'
    },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    isPinned: { type: Boolean, default: false },
    expiresAt: { type: Date, default: null },
    attachmentUrl: { type: String, default: '', trim: true },
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    isActive: { type: Boolean, default: true }
}, { timestamps: true });

noticeSchema.index({ isActive: 1, targetAudience: 1, isPinned: -1, createdAt: -1 });

module.exports = mongoose.model('Notice', noticeSchema);
