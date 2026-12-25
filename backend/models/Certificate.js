const mongoose = require('mongoose');

const certificateSchema = new mongoose.Schema({
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    certificateTitle: { type: String, required: true, trim: true },
    certificateType: {
        type: String,
        enum: ['Course Completion', 'Merit', 'Achievement', 'Bonafide', 'Transfer', 'Other'],
        default: 'Achievement'
    },
    certificateNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    issueDate: { type: Date, required: true, default: Date.now },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fileUrl: { type: String, required: true, trim: true },
    remarks: { type: String, default: '', trim: true },
    status: { type: String, enum: ['Issued', 'Revoked'], default: 'Issued' }
}, { timestamps: true });

certificateSchema.index({ student: 1, status: 1 });

module.exports = mongoose.model('Certificate', certificateSchema);
