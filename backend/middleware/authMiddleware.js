const jwt = require('jsonwebtoken');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');

const protect = async (req, res, next) => {
    try {
        let token = req.cookies?.access_token;

        if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
            token = req.headers.authorization.split(' ')[1];
        }

        if (!token || typeof token !== 'string') {
            return res.status(401).json({ success: false, message: 'Access denied. No token provided.' });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        if (!decoded || decoded.type !== 'access' || !decoded.id) {
            return res.status(401).json({ success: false, message: 'Invalid token.' });
        }

        const user = await User.findById(decoded.id).select('-password');
        if (!user || !user.isActive) {
            return res.status(401).json({ success: false, message: 'User not found or deactivated.' });
        }

        if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
            return res.status(401).json({ success: false, message: 'Session expired. Please login again.' });
        }

        // If bound to a session family, ensure that session has not been revoked on logout
        if (decoded.familyId) {
            const activeSession = await RefreshToken.findOne({
                user: user._id,
                familyId: decoded.familyId,
                revokedAt: null,
                expiresAt: { $gt: new Date() }
            }).select('_id');
            if (!activeSession) {
                return res.status(401).json({ success: false, message: 'Session has been logged out.' });
            }
        }

        req.user = user;
        req.authFamilyId = decoded.familyId || null;
        next();
    } catch (error) {
        return res.status(401).json({ success: false, message: 'Invalid or expired token.' });
    }
};

module.exports = { protect };
