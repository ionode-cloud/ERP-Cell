const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const { Resend } = require('resend');
const {
    validateStrongPassword,
    encryptSecret,
    decryptSecret,
    generateTotpSecret,
    verifyTotpToken,
    buildOtpAuthUrl
} = require('../utils/security');
const { getCookieOptions, issueCsrfToken } = require('../middleware/securityMiddleware');

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const ACCESS_EXPIRE = process.env.JWT_ACCESS_EXPIRE || '15m';
const REFRESH_EXPIRE = process.env.JWT_REFRESH_EXPIRE || '7d';
const ACCESS_MAX_AGE_MS = 15 * 60 * 1000;
const REFRESH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

function hashToken(rawToken) {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function signAccessToken(user, familyId) {
    return jwt.sign(
        {
            id: user._id.toString(),
            role: user.role,
            type: 'access',
            tokenVersion: user.tokenVersion ?? 0,
            familyId
        },
        process.env.JWT_SECRET,
        { algorithm: 'HS256', expiresIn: ACCESS_EXPIRE }
    );
}

function signRefreshToken(user, familyId, jti) {
    return jwt.sign(
        {
            id: user._id.toString(),
            type: 'refresh',
            tokenVersion: user.tokenVersion ?? 0,
            familyId,
            jti
        },
        process.env.JWT_SECRET,
        { algorithm: 'HS256', expiresIn: REFRESH_EXPIRE }
    );
}

async function createSessionAndSetCookies(req, res, user, existingFamilyId = null) {
    const familyId = existingFamilyId || crypto.randomUUID();
    const jti = crypto.randomUUID();
    const accessToken = signAccessToken(user, familyId);
    const refreshToken = signRefreshToken(user, familyId, jti);
    const refreshHash = hashToken(refreshToken);

    await RefreshToken.create({
        user: user._id,
        tokenHash: refreshHash,
        familyId,
        jti,
        expiresAt: new Date(Date.now() + REFRESH_MAX_AGE_MS),
        createdByIp: req.ip || '',
        userAgent: String(req.get('User-Agent') || '').slice(0, 250)
    });

    res.cookie('access_token', accessToken, getCookieOptions({ maxAge: ACCESS_MAX_AGE_MS }));
    res.cookie('refresh_token', refreshToken, getCookieOptions({
        maxAge: REFRESH_MAX_AGE_MS,
        path: '/api/auth'
    }));

    const csrfToken = issueCsrfToken(res);
    return { csrfToken, refreshHash };
}

function clearAuthCookies(res) {
    res.clearCookie('access_token', getCookieOptions({ path: '/' }));
    res.clearCookie('refresh_token', getCookieOptions({ path: '/api/auth' }));
    res.clearCookie('mfa_pending', getCookieOptions({ path: '/api/auth' }));
}

function formatUserResponse(user) {
    return {
        id: user._id,
        name: user.name,
        role: user.role,
        loginId: user.loginId,
        refId: user.refId,
        mfaEnabled: Boolean(user.mfaEnabled),
        mustChangePassword: Boolean(user.mustChangePassword)
    };
}

// @desc    Issue CSRF token
// @route   GET /api/auth/csrf-token
const getCsrfToken = (req, res) => {
    const existing = req.cookies?.csrf_secret;
    if (existing && /^[a-f0-9]{64}$/.test(existing)) {
        return res.json({ success: true, csrfToken: existing });
    }
    const csrfToken = issueCsrfToken(res);
    res.json({ success: true, csrfToken });
};

// @desc    Login user
// @route   POST /api/auth/login
const login = async (req, res) => {
    try {
        const { loginId, password } = req.body;

        if (typeof loginId !== 'string' || typeof password !== 'string' || !loginId.trim() || !password) {
            return res.status(400).json({ success: false, message: 'Please provide loginId and password' });
        }

        const normalizedId = loginId.trim().toLowerCase();
        const user = await User.findOne({ loginId: normalizedId });

        if (!user) {
            return res.status(401).json({ success: false, message: 'Invalid credentials' });
        }

        if (user.lockUntil && user.lockUntil > Date.now()) {
            const minutesLeft = Math.ceil((user.lockUntil - Date.now()) / 60000);
            return res.status(423).json({
                success: false,
                message: `Account temporarily locked due to failed attempts. Try again in ${minutesLeft} minute(s).`
            });
        }

        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
            if (user.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
                user.lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
            }
            await user.save();
            return res.status(401).json({ success: false, message: 'Invalid credentials' });
        }

        if (!user.isActive) {
            return res.status(403).json({ success: false, message: 'Account deactivated. Contact admin.' });
        }

        if (user.failedLoginAttempts > 0 || user.lockUntil) {
            user.failedLoginAttempts = 0;
            user.lockUntil = null;
            await user.save();
        }

        // If MFA is enabled, require second-factor verification before issuing auth cookies
        if (user.mfaEnabled) {
            const mfaPendingToken = jwt.sign(
                { id: user._id.toString(), purpose: 'mfa', tokenVersion: user.tokenVersion ?? 0 },
                process.env.JWT_SECRET,
                { algorithm: 'HS256', expiresIn: '5m' }
            );
            res.cookie('mfa_pending', mfaPendingToken, getCookieOptions({
                maxAge: 5 * 60 * 1000,
                path: '/api/auth'
            }));
            const csrfToken = issueCsrfToken(res);
            return res.json({
                success: true,
                mfaRequired: true,
                csrfToken,
                message: 'Multi-factor authentication code required'
            });
        }

        const { csrfToken } = await createSessionAndSetCookies(req, res, user);
        res.json({
            success: true,
            csrfToken,
            user: formatUserResponse(user)
        });
    } catch (error) {
        console.error(`[ERROR] Login failure: ${error.message}`);
        res.status(500).json({ success: false, message: 'Authentication error' });
    }
};

// @desc    Verify MFA second factor during login
// @route   POST /api/auth/mfa/verify
const verifyMfaLogin = async (req, res) => {
    try {
        const pendingToken = req.cookies?.mfa_pending;
        const { code } = req.body;

        if (!pendingToken || typeof code !== 'string' || !code.trim()) {
            return res.status(400).json({ success: false, message: 'MFA session or code missing' });
        }

        let decoded;
        try {
            decoded = jwt.verify(pendingToken, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        } catch {
            return res.status(401).json({ success: false, message: 'MFA challenge expired. Please login again.' });
        }

        if (decoded.purpose !== 'mfa' || !decoded.id) {
            return res.status(401).json({ success: false, message: 'Invalid MFA challenge' });
        }

        const user = await User.findById(decoded.id).select('+mfaSecret +mfaBackupCodes');
        if (!user || !user.isActive || !user.mfaEnabled || !user.mfaSecret) {
            return res.status(401).json({ success: false, message: 'Invalid MFA state' });
        }
        if (user.lockUntil && user.lockUntil > Date.now()) {
            res.clearCookie('mfa_pending', getCookieOptions({ path: '/api/auth' }));
            const minutesLeft = Math.ceil((user.lockUntil - Date.now()) / 60000);
            return res.status(423).json({
                success: false,
                message: `Account temporarily locked due to failed attempts. Try again in ${minutesLeft} minute(s).`
            });
        }
        if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
            return res.status(401).json({ success: false, message: 'Session invalidated. Please login again.' });
        }

        const trimmedCode = code.trim();
        const decryptedSecret = decryptSecret(user.mfaSecret);
        let verified = verifyTotpToken(decryptedSecret, trimmedCode);

        // Allow one-time backup code fallback
        if (!verified && Array.isArray(user.mfaBackupCodes) && user.mfaBackupCodes.length > 0) {
            const candidateHash = hashToken(trimmedCode.toUpperCase());
            const idx = user.mfaBackupCodes.findIndex((h) => h === candidateHash);
            if (idx !== -1) {
                verified = true;
                user.mfaBackupCodes.splice(idx, 1);
                await user.save();
            }
        }

        if (!verified) {
            user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
            if (user.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
                user.lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
                await user.save();
                res.clearCookie('mfa_pending', getCookieOptions({ path: '/api/auth' }));
                return res.status(423).json({
                    success: false,
                    message: 'Account temporarily locked due to failed MFA attempts. Try again later.'
                });
            }
            await user.save();
            return res.status(401).json({ success: false, message: 'Invalid MFA verification code' });
        }

        if (user.failedLoginAttempts > 0 || user.lockUntil) {
            user.failedLoginAttempts = 0;
            user.lockUntil = null;
            await user.save();
        }

        res.clearCookie('mfa_pending', getCookieOptions({ path: '/api/auth' }));
        const { csrfToken } = await createSessionAndSetCookies(req, res, user);

        res.json({
            success: true,
            csrfToken,
            user: formatUserResponse(user)
        });
    } catch (error) {
        console.error(`[ERROR] MFA verify error: ${error.message}`);
        res.status(500).json({ success: false, message: 'MFA verification failed' });
    }
};

// @desc    Start MFA setup for logged-in user
// @route   POST /api/auth/mfa/setup
const setupMfa = async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('+mfaTempSecret');
        if (!user || !user.isActive) return res.status(404).json({ success: false, message: 'User not found' });

        const secret = generateTotpSecret();
        user.mfaTempSecret = encryptSecret(secret);
        await user.save();

        const otpauthUrl = buildOtpAuthUrl(user.loginId, 'College ERP', secret);
        res.json({
            success: true,
            data: { otpauthUrl, secret }
        });
    } catch (error) {
        console.error(`[ERROR] MFA setup error: ${error.message}`);
        res.status(500).json({ success: false, message: 'Failed to initialize MFA setup' });
    }
};

// @desc    Confirm and enable MFA with initial TOTP code
// @route   POST /api/auth/mfa/verify-setup
const verifyMfaSetup = async (req, res) => {
    try {
        const { code } = req.body;
        if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
            return res.status(400).json({ success: false, message: 'Please provide a valid 6-digit authenticator code' });
        }

        const user = await User.findById(req.user._id).select('+mfaTempSecret +mfaSecret +mfaBackupCodes');
        if (!user || !user.mfaTempSecret) {
            return res.status(400).json({ success: false, message: 'MFA setup not initiated' });
        }

        const tempSecret = decryptSecret(user.mfaTempSecret);
        if (!verifyTotpToken(tempSecret, code.trim())) {
            return res.status(400).json({ success: false, message: 'Invalid verification code' });
        }

        const backupCodes = Array.from({ length: 8 }, () =>
            crypto.randomBytes(4).toString('hex').toUpperCase()
        );

        user.mfaSecret = encryptSecret(tempSecret);
        user.mfaTempSecret = undefined;
        user.mfaEnabled = true;
        user.mfaBackupCodes = backupCodes.map((c) => hashToken(c));
        await user.save();

        res.json({
            success: true,
            message: 'Multi-factor authentication enabled',
            backupCodes
        });
    } catch (error) {
        console.error(`[ERROR] MFA verify-setup error: ${error.message}`);
        res.status(500).json({ success: false, message: 'Failed to enable MFA' });
    }
};

// @desc    Disable MFA (requires current password and valid TOTP/backup code)
// @route   POST /api/auth/mfa/disable
const disableMfa = async (req, res) => {
    try {
        const { password, code } = req.body;
        if (typeof password !== 'string' || typeof code !== 'string') {
            return res.status(400).json({ success: false, message: 'Password and MFA code are required' });
        }

        const user = await User.findById(req.user._id).select('+mfaSecret +mfaBackupCodes');
        if (!user || !user.isActive || !user.mfaEnabled) {
            return res.status(400).json({ success: false, message: 'MFA is not enabled' });
        }

        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: 'Invalid password' });
        }

        const secret = decryptSecret(user.mfaSecret);
        const trimmed = code.trim();
        let codeValid = verifyTotpToken(secret, trimmed);
        if (!codeValid && Array.isArray(user.mfaBackupCodes)) {
            codeValid = user.mfaBackupCodes.includes(hashToken(trimmed.toUpperCase()));
        }
        if (!codeValid) {
            return res.status(401).json({ success: false, message: 'Invalid MFA code' });
        }

        user.mfaEnabled = false;
        user.mfaSecret = undefined;
        user.mfaTempSecret = undefined;
        user.mfaBackupCodes = [];
        await user.save();

        res.json({ success: true, message: 'Multi-factor authentication disabled' });
    } catch (error) {
        console.error(`[ERROR] MFA disable error: ${error.message}`);
        res.status(500).json({ success: false, message: 'Failed to disable MFA' });
    }
};

// @desc    Rotate refresh token and issue new access token
// @route   POST /api/auth/refresh
const refreshAccessToken = async (req, res) => {
    try {
        const rawRefresh = req.cookies?.refresh_token;
        if (!rawRefresh || typeof rawRefresh !== 'string') {
            return res.status(401).json({ success: false, message: 'Refresh token missing' });
        }

        let decoded;
        try {
            decoded = jwt.verify(rawRefresh, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        } catch {
            clearAuthCookies(res);
            return res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
        }

        if (decoded.type !== 'refresh' || !decoded.id || !decoded.familyId) {
            clearAuthCookies(res);
            return res.status(401).json({ success: false, message: 'Invalid refresh token' });
        }

        const tokenHash = hashToken(rawRefresh);
        const storedToken = await RefreshToken.findOne({ tokenHash });

        if (!storedToken) {
            clearAuthCookies(res);
            return res.status(401).json({ success: false, message: 'Session not recognized' });
        }

        // Reuse detection: if a rotated/revoked refresh token is presented, revoke entire family
        if (storedToken.revokedAt) {
            await RefreshToken.updateMany(
                { familyId: storedToken.familyId, revokedAt: null },
                { revokedAt: new Date() }
            );
            clearAuthCookies(res);
            return res.status(401).json({ success: false, message: 'Token reuse detected. Session revoked.' });
        }

        if (storedToken.expiresAt <= new Date()) {
            clearAuthCookies(res);
            return res.status(401).json({ success: false, message: 'Refresh token expired' });
        }

        const user = await User.findById(decoded.id);
        if (!user || !user.isActive || (decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
            await RefreshToken.updateMany(
                { familyId: storedToken.familyId, revokedAt: null },
                { revokedAt: new Date() }
            );
            clearAuthCookies(res);
            return res.status(401).json({ success: false, message: 'Session invalidated' });
        }

        // Rotate refresh token
        const { csrfToken, refreshHash } = await createSessionAndSetCookies(req, res, user, storedToken.familyId);
        storedToken.revokedAt = new Date();
        storedToken.replacedByHash = refreshHash;
        await storedToken.save();

        res.json({
            success: true,
            csrfToken,
            user: formatUserResponse(user)
        });
    } catch (error) {
        console.error(`[ERROR] Refresh error: ${error.message}`);
        res.status(500).json({ success: false, message: 'Could not refresh session' });
    }
};

// @desc    Logout user and invalidate session
// @route   POST /api/auth/logout
const logout = async (req, res) => {
    try {
        const rawRefresh = req.cookies?.refresh_token;
        const rawAccess = req.cookies?.access_token;

        let familyId = null;
        for (const candidate of [rawAccess, rawRefresh]) {
            if (!candidate) continue;
            try {
                const decoded = jwt.verify(candidate, process.env.JWT_SECRET, {
                    algorithms: ['HS256'],
                    ignoreExpiration: true
                });
                if (decoded?.familyId) {
                    familyId = decoded.familyId;
                    break;
                }
            } catch {
                // ignore malformed cookie during logout cleanup
            }
        }

        if (familyId) {
            await RefreshToken.updateMany(
                { familyId, revokedAt: null },
                { revokedAt: new Date() }
            );
        }

        clearAuthCookies(res);
        res.clearCookie('csrf_secret', getCookieOptions({ path: '/' }));
        res.json({ success: true, message: 'Logged out successfully' });
    } catch (error) {
        clearAuthCookies(res);
        res.status(500).json({ success: false, message: 'Logout error' });
    }
};

// @desc    Get current logged-in user
// @route   GET /api/auth/me
const getMe = async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('-password');
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });
        const csrfToken = req.cookies?.csrf_secret || issueCsrfToken(res);
        res.json({ success: true, user: formatUserResponse(user), csrfToken });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to retrieve user profile' });
    }
};

// @desc    Non-failing session check for frontend startup (avoids 401 console errors on /login)
// @route   GET /api/auth/session
const getSession = async (req, res) => {
    try {
        const csrfToken = req.cookies?.csrf_secret || issueCsrfToken(res);
        const hasRefresh = Boolean(req.cookies?.refresh_token);
        const token = req.cookies?.access_token;
        if (!token || typeof token !== 'string') {
            return res.json({ success: true, authenticated: false, hasRefresh, user: null, csrfToken });
        }

        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        } catch {
            return res.json({ success: true, authenticated: false, hasRefresh, user: null, csrfToken });
        }

        if (!decoded || decoded.type !== 'access' || !decoded.id) {
            return res.json({ success: true, authenticated: false, hasRefresh, user: null, csrfToken });
        }

        const user = await User.findById(decoded.id).select('-password');
        if (!user || !user.isActive || (decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
            return res.json({ success: true, authenticated: false, hasRefresh, user: null, csrfToken });
        }

        if (decoded.familyId) {
            const activeSession = await RefreshToken.findOne({
                user: user._id,
                familyId: decoded.familyId,
                revokedAt: null,
                expiresAt: { $gt: new Date() }
            }).select('_id');
            if (!activeSession) {
                return res.json({ success: true, authenticated: false, hasRefresh, user: null, csrfToken });
            }
        }

        return res.json({ success: true, authenticated: true, hasRefresh, user: formatUserResponse(user), csrfToken });
    } catch (error) {
        return res.json({ success: true, authenticated: false, user: null });
    }
};

// @desc    Forgot Password (Admin Only — generic response prevents account enumeration)
// @route   POST /api/auth/forgot-password
const forgotPassword = async (req, res) => {
    const genericMessage = 'If an eligible administrator account exists, a password reset link has been sent.';
    try {
        const { loginId } = req.body;
        if (typeof loginId !== 'string' || !loginId.trim()) {
            return res.status(400).json({ success: false, message: 'Please provide a valid email address' });
        }

        const user = await User.findOne({ loginId: loginId.trim().toLowerCase() });

        if (!user || user.role !== 'admin' || !user.isActive) {
            return res.json({ success: true, message: genericMessage });
        }

        const resetToken = crypto.randomBytes(20).toString('hex');
        user.resetPasswordToken = hashToken(resetToken);
        user.resetPasswordExpire = new Date(Date.now() + 10 * 60 * 1000);
        await user.save();

        const frontendUrl = process.env.FRONTEND_URL
            || (process.env.NODE_ENV === 'development' ? 'http://localhost:5173' : 'https://erp-cell.ionode.cloud');
        const finalResetUrl = `${frontendUrl.replace(/\/+$/, '')}/reset-password/${resetToken}`;

        if (!resend) {
            console.error('[ERROR] RESEND_API_KEY is not configured');
            return res.status(500).json({ success: false, message: 'Email service unavailable' });
        }

        const { error } = await resend.emails.send({
            from: process.env.EMAIL_FROM || 'College ERP <onboarding@resend.dev>',
            to: [user.loginId],
            subject: 'Password Reset Request',
            html: `
                <h3>Password Reset Request</h3>
                <p>You requested a password reset for your College ERP administrator account.</p>
                <p>Please click the link below within 10 minutes to complete the reset:</p>
                <a href="${finalResetUrl}" clicktracking="off">${finalResetUrl}</a>
                <p>If you did not request this, please ignore this email.</p>
            `
        });

        if (error) {
            console.error('[ERROR] Password reset email delivery failed');
            return res.status(500).json({ success: false, message: 'Email could not be sent' });
        }

        res.json({ success: true, message: genericMessage });
    } catch (error) {
        console.error(`[ERROR] Forgot password failure: ${error.message}`);
        res.status(500).json({ success: false, message: 'Failed to process password reset request' });
    }
};

// @desc    Reset Password
// @route   PUT /api/auth/reset-password/:resettoken
const resetPassword = async (req, res) => {
    try {
        const rawToken = req.params.resettoken;
        if (typeof rawToken !== 'string' || !/^[a-fA-F0-9]{40}$/.test(rawToken)) {
            return res.status(400).json({ success: false, message: 'Invalid or expired token' });
        }

        const passwordError = validateStrongPassword(req.body.password);
        if (passwordError) {
            return res.status(400).json({ success: false, message: passwordError });
        }

        const resetPasswordToken = hashToken(rawToken);
        const user = await User.findOne({
            resetPasswordToken,
            resetPasswordExpire: { $gt: Date.now() }
        }).select('+resetPasswordToken +resetPasswordExpire');

        if (!user) {
            return res.status(400).json({ success: false, message: 'Invalid or expired token' });
        }

        user.password = req.body.password;
        user.mustChangePassword = false;
        user.passwordChangedAt = new Date();
        user.resetPasswordToken = undefined;
        user.resetPasswordExpire = undefined;
        user.failedLoginAttempts = 0;
        user.lockUntil = null;
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;
        await user.save();

        await RefreshToken.updateMany(
            { user: user._id, revokedAt: null },
            { revokedAt: new Date() }
        );

        console.info('[Password Audit]', JSON.stringify({
            action: 'resetPasswordEmailToken',
            userId: user._id,
            role: user.role
        }));

        res.json({ success: true, message: 'Password reset successful' });
    } catch (error) {
        console.error(`[ERROR] Reset password failure: ${error.message}`);
        res.status(500).json({ success: false, message: 'Password reset failed' });
    }
};

// @desc    Change password for currently authenticated user
// @route   PUT /api/auth/change-password
const changePassword = async (req, res) => {
    try {
        const { oldPassword, newPassword } = req.body;
        if (typeof oldPassword !== 'string' || !oldPassword || typeof newPassword !== 'string' || !newPassword) {
            return res.status(400).json({ success: false, message: 'Old password and new password are required' });
        }

        const user = await User.findById(req.user._id);
        if (!user || !user.isActive) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const isMatch = await user.comparePassword(oldPassword);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: 'Old password is incorrect' });
        }

        if (oldPassword === newPassword) {
            return res.status(400).json({ success: false, message: 'New password must be different from old password' });
        }

        const pwErr = validateStrongPassword(newPassword);
        if (pwErr) {
            return res.status(400).json({ success: false, message: pwErr });
        }

        user.password = newPassword;
        user.mustChangePassword = false;
        user.passwordChangedAt = new Date();
        user.failedLoginAttempts = 0;
        user.lockUntil = null;
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;
        await user.save();

        await RefreshToken.updateMany(
            { user: user._id, revokedAt: null },
            { revokedAt: new Date() }
        );

        console.info('[Password Audit]', JSON.stringify({
            action: 'changePassword',
            userId: user._id,
            role: user.role
        }));

        const { csrfToken } = await createSessionAndSetCookies(req, res, user);
        res.json({ success: true, message: 'Password updated successfully', csrfToken, user: formatUserResponse(user) });
    } catch (error) {
        console.error(`[ERROR] Change password failure: ${error.message}`);
        res.status(500).json({ success: false, message: 'Failed to update password' });
    }
};

module.exports = {
    getCsrfToken,
    login,
    verifyMfaLogin,
    setupMfa,
    verifyMfaSetup,
    disableMfa,
    refreshAccessToken,
    logout,
    getMe,
    getSession,
    forgotPassword,
    resetPassword,
    changePassword,
    createSessionAndSetCookies,
    formatUserResponse
};
