const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { isBcryptHash, hashPassword } = require('../utils/security');

const userSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    loginId: { type: String, required: true, unique: true, trim: true, lowercase: true },
    password: { type: String, required: true },
    role: { type: String, enum: ['admin', 'student', 'teacher'], required: true },
    refId: { type: mongoose.Schema.Types.ObjectId, refPath: 'role' },
    isActive: { type: Boolean, default: true },
    tokenVersion: { type: Number, default: 0 },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    mfaEnabled: { type: Boolean, default: false },
    mfaSecret: { type: String, select: false },
    mfaTempSecret: { type: String, select: false },
    mfaBackupCodes: { type: [String], select: false },
    mustChangePassword: { type: Boolean, default: false },
    passwordChangedAt: { type: Date, default: null },
    resetPasswordToken: { type: String, select: false },
    resetPasswordExpire: { type: Date, select: false }
}, { timestamps: true });

const sanitizeSerializedUser = (_, ret) => {
    delete ret.password;
    delete ret.resetPasswordToken;
    delete ret.resetPasswordExpire;
    delete ret.mfaSecret;
    delete ret.mfaTempSecret;
    delete ret.mfaBackupCodes;
    delete ret.__v;
    return ret;
};

userSchema.set('toJSON', { transform: sanitizeSerializedUser });
userSchema.set('toObject', { transform: sanitizeSerializedUser });

// Hash password before saving with bcrypt cost factor 12 (never double-hash existing bcrypt hashes)
userSchema.pre('save', async function (next) {
    if (!this.isModified('password')) return next();
    if (!isBcryptHash(this.password)) {
        this.password = await hashPassword(this.password);
    }
    if (!this.isNew || !this.passwordChangedAt) {
        this.passwordChangedAt = new Date();
    }
    next();
});

// Compare password method (backward-compatible with existing bcrypt hashes)
userSchema.methods.comparePassword = async function (enteredPassword) {
    if (typeof enteredPassword !== 'string' || !enteredPassword || typeof this.password !== 'string' || !this.password) {
        return false;
    }
    return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
