const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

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

// Hash password before saving with bcrypt cost factor 12
userSchema.pre('save', async function (next) {
    if (!this.isModified('password')) return next();
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
});

// Compare password method (backward-compatible with existing bcrypt hashes)
userSchema.methods.comparePassword = async function (enteredPassword) {
    if (typeof enteredPassword !== 'string') return false;
    return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
