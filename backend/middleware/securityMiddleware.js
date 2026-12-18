const crypto = require('crypto');
const { rateLimit } = require('express-rate-limit');
const { sanitizeObject } = require('../utils/security');

const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Rejects unnecessary or dangerous HTTP methods such as TRACE, TRACK, CONNECT, etc.
 */
function rejectUnsupportedMethods(req, res, next) {
    if (!ALLOWED_METHODS.has(req.method)) {
        return res.status(405).json({ success: false, message: 'Method Not Allowed' });
    }
    next();
}

/**
 * Recursively strips MongoDB query operators ($...) and prototype pollution keys from req.body, req.query, req.params.
 */
function sanitizeInputs(req, res, next) {
    if (req.body && typeof req.body === 'object') {
        req.body = sanitizeObject(req.body);
    }
    if (req.query && typeof req.query === 'object') {
        const cleanQuery = sanitizeObject(req.query);
        for (const key of Object.keys(req.query)) {
            delete req.query[key];
        }
        Object.assign(req.query, cleanQuery);
    }
    if (req.params && typeof req.params === 'object') {
        const cleanParams = sanitizeObject(req.params);
        for (const key of Object.keys(req.params)) {
            req.params[key] = cleanParams[key];
        }
    }
    next();
}

/**
 * Signed Double-Submit CSRF protection for state-changing requests.
 * Checks X-CSRF-Token header against the HttpOnly csrf_secret cookie using constant-time comparison.
 */
function csrfProtection(req, res, next) {
    if (!STATE_CHANGING_METHODS.has(req.method)) {
        return next();
    }

    const cookieToken = req.cookies?.csrf_secret;
    const headerToken = req.get('X-CSRF-Token');

    if (!cookieToken || !headerToken || typeof headerToken !== 'string') {
        return res.status(403).json({ success: false, message: 'Invalid or missing CSRF token' });
    }

    const cookieBuf = Buffer.from(cookieToken);
    const headerBuf = Buffer.from(headerToken);

    if (cookieBuf.length !== headerBuf.length || !crypto.timingSafeEqual(cookieBuf, headerBuf)) {
        return res.status(403).json({ success: false, message: 'Invalid or missing CSRF token' });
    }

    next();
}

/**
 * Generates and sets an HttpOnly CSRF secret cookie, returning the token value for in-memory client storage.
 */
function getCookieOptions(extra = {}) {
    const isProd = process.env.NODE_ENV === 'production';
    const opts = {
        httpOnly: true,
        secure: isProd,
        sameSite: isProd ? 'none' : 'lax',
        path: '/',
        ...extra
    };
    if (isProd && process.env.COOKIE_DOMAIN) {
        opts.domain = process.env.COOKIE_DOMAIN;
    }
    return opts;
}

function issueCsrfToken(res) {
    const token = crypto.randomBytes(32).toString('hex');
    res.cookie('csrf_secret', token, getCookieOptions({ maxAge: 24 * 60 * 60 * 1000 }));
    return token;
}

const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests, please try again later.' }
});

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many authentication attempts. Please try again in 15 minutes.' }
});

module.exports = {
    rejectUnsupportedMethods,
    sanitizeInputs,
    csrfProtection,
    getCookieOptions,
    issueCsrfToken,
    apiLimiter,
    authLimiter
};
