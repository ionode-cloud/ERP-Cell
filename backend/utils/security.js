const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const BCRYPT_COST = 12;
const BCRYPT_HASH_RE = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

const DANGEROUS_EXTENSIONS = new Set([
    '.exe', '.bat', '.cmd', '.com', '.msi', '.ps1', '.sh', '.bash',
    '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.html', '.htm',
    '.svg', '.xml', '.php', '.jsp', '.asp', '.aspx', '.py', '.rb', '.pl'
]);

/**
 * Escapes special RegExp characters and clamps length to prevent ReDoS.
 */
function escapeRegex(value, maxLength = 100) {
    if (typeof value !== 'string') return '';
    return value.slice(0, maxLength).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Validates a strict 24-char MongoDB ObjectId string.
 */
function isValidObjectId(id) {
    if (typeof id !== 'string') return false;
    return /^[a-fA-F0-9]{24}$/.test(id) && mongoose.Types.ObjectId.isValid(id);
}

/**
 * Recursively strips MongoDB operators ($-prefixed keys), dotted keys, and prototype pollution keys.
 */
function sanitizeObject(value) {
    if (Array.isArray(value)) {
        return value.map((item) => sanitizeObject(item));
    }
    if (value && typeof value === 'object' && !(value instanceof Date)) {
        const clean = {};
        for (const [key, val] of Object.entries(value)) {
            if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
            if (key.startsWith('$') || key.includes('.')) continue;
            clean[key] = sanitizeObject(val);
        }
        return clean;
    }
    return value;
}

/**
 * Returns a new object containing only explicitly allowlisted keys.
 */
function pickAllowedFields(source, allowedFields) {
    if (!source || typeof source !== 'object') return {};
    const out = {};
    for (const field of allowedFields) {
        if (Object.prototype.hasOwnProperty.call(source, field) && source[field] !== undefined) {
            out[field] = source[field];
        }
    }
    return out;
}

/**
 * Checks whether an IPv4 or hostname targets private/loopback/link-local ranges (SSRF guard).
 */
function isPrivateOrLoopbackHost(hostname) {
    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
        host === 'localhost' ||
        host === '0.0.0.0' ||
        host === '::1' ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        host.endsWith('.localhost')
    ) {
        return true;
    }

    // IPv4 literal check
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
        const [, a, b] = ipv4.map(Number);
        if (a === 10 || a === 127 || a === 0) return true;
        if (a === 169 && b === 254) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 192 && b === 168) return true;
        if (a === 100 && b >= 64 && b <= 127) return true;
    }

    // IPv6 ULA / link-local
    if (/^(fc|fd|fe80)/i.test(host)) return true;
    return false;
}

/**
 * Validates photoUrl/docUrl/social links against XSS schemes, SSRF internal hosts, and dangerous extensions.
 */
function isSafeUrlOrFilename(value) {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 1000) return false;

    const lower = trimmed.toLowerCase();
    if (
        lower.startsWith('javascript:') ||
        lower.startsWith('data:') ||
        lower.startsWith('vbscript:') ||
        lower.startsWith('file:')
    ) {
        return false;
    }

    // Allow relative safe upload path (/api/uploads/<uuid>.<ext>)
    if (trimmed.startsWith('/api/uploads/')) {
        return /^\/api\/uploads\/[a-zA-Z0-9._-]+$/.test(trimmed) && !trimmed.includes('..');
    }

    // Allow plain safe filename (legacy FileDropZone behavior) without path traversal or dangerous extension
    if (!trimmed.includes('://') && !trimmed.startsWith('/')) {
        if (trimmed.includes('..') || /[<>:"\\|?*\x00-\x1f]/.test(trimmed)) return false;
        const dotIdx = trimmed.lastIndexOf('.');
        if (dotIdx !== -1) {
            const ext = trimmed.slice(dotIdx).toLowerCase();
            if (DANGEROUS_EXTENSIONS.has(ext)) return false;
        }
        return true;
    }

    // Full URL check (SSRF & scheme guard)
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
        if (isPrivateOrLoopbackHost(parsed.hostname)) return false;
        const pathname = parsed.pathname.toLowerCase();
        const dotIdx = pathname.lastIndexOf('.');
        if (dotIdx !== -1 && DANGEROUS_EXTENSIONS.has(pathname.slice(dotIdx))) return false;
        return true;
    } catch {
        return false;
    }
}

function isBcryptHash(value) {
    return typeof value === 'string' && BCRYPT_HASH_RE.test(value);
}

/**
 * Hashes a plaintext password using bcrypt cost 12, refusing to double-hash existing bcrypt hashes.
 */
async function hashPassword(plainText) {
    if (typeof plainText !== 'string' || !plainText) {
        throw new Error('Password must be a non-empty string');
    }
    if (isBcryptHash(plainText)) {
        return plainText;
    }
    const salt = await bcrypt.genSalt(BCRYPT_COST);
    return await bcrypt.hash(plainText, salt);
}

/**
 * Computes human-readable password lifecycle status without exposing hashes.
 */
function computePasswordStatus(user) {
    if (!user || !isBcryptHash(user.password)) {
        return 'Reset Required';
    }
    if (user.mustChangePassword) {
        return 'Temporary Password Active';
    }
    return 'Password Set';
}

/**
 * Validates password strength: min 8 chars, max 128, upper, lower, digit, and symbol.
 */
function validateStrongPassword(password) {
    if (typeof password !== 'string') return 'Password must be a string';
    if (password.length < 8) return 'Password must be at least 8 characters long';
    if (password.length > 128) return 'Password must not exceed 128 characters';
    if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter';
    if (!/[a-z]/.test(password)) return 'Password must include at least one lowercase letter';
    if (!/[0-9]/.test(password)) return 'Password must include at least one number';
    if (!/[^A-Za-z0-9]/.test(password)) return 'Password must include at least one special character';
    return null;
}

/**
 * Generates a cryptographically random password in format: Name + SpecialChar + Numbers.
 * Always satisfies strong password rules (min 12 chars, upper, lower, digit, symbol).
 */
function generateStrongPassword(name = '') {
    const cleaned = String(name || '')
        .trim()
        .replace(/^(dr|prof|mr|mrs|ms)\.?\s+/i, '');
    const firstLetters = (cleaned.split(/\s+/)[0] || '').replace(/[^A-Za-z]/g, '');
    const rawBase = firstLetters.length >= 2 ? firstLetters.slice(0, 7) : 'User';
    const namePart = rawBase.charAt(0).toUpperCase() + rawBase.slice(1).toLowerCase();

    const symbols = '@#$%&*!';
    const specialChar = symbols[crypto.randomInt(symbols.length)];

    const digitCount = Math.max(4, 12 - namePart.length - 1);
    let numbers = '';
    for (let i = 0; i < digitCount; i++) {
        numbers += String(crypto.randomInt(10));
    }

    return `${namePart}${specialChar}${numbers}`;
}

function getMfaKey() {
    const raw = process.env.MFA_ENCRYPTION_KEY || process.env.JWT_SECRET;
    if (!raw) throw new Error('MFA encryption key source is not configured');
    return crypto.createHash('sha256').update(raw).digest();
}

/**
 * Encrypts sensitive strings (e.g., TOTP secrets) using AES-256-GCM.
 */
function encryptSecret(plainText) {
    const key = getMfaKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts AES-256-GCM encrypted strings.
 */
function decryptSecret(payload) {
    const parts = String(payload || '').split(':');
    if (parts.length !== 3) throw new Error('Invalid encrypted secret format');
    const [ivHex, tagHex, dataHex] = parts;
    const key = getMfaKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
    return decrypted.toString('utf8');
}

// RFC 4648 Base32 encode/decode for TOTP secrets
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buffer) {
    let bits = 0;
    let value = 0;
    let output = '';
    for (const byte of buffer) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) {
        output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    }
    return output;
}

function base32Decode(str) {
    const cleaned = String(str || '').toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
    let bits = 0;
    let value = 0;
    const bytes = [];
    for (const char of cleaned) {
        const idx = BASE32_ALPHABET.indexOf(char);
        if (idx === -1) throw new Error('Invalid base32 character');
        value = (value << 5) | idx;
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    return Buffer.from(bytes);
}

function generateTotpSecret() {
    return base32Encode(crypto.randomBytes(20));
}

function hotpCode(secretBase32, counter) {
    const key = base32Decode(secretBase32);
    const counterBuf = Buffer.alloc(8);
    counterBuf.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const code =
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff);
    return String(code % 1000000).padStart(6, '0');
}

/**
 * Verifies a 6-digit RFC 6238 TOTP code within +/- 1 time step (30s).
 */
function verifyTotpToken(secretBase32, token, windowSteps = 1) {
    if (typeof token !== 'string' || !/^\d{6}$/.test(token.trim())) return false;
    const normalized = token.trim();
    const currentStep = Math.floor(Date.now() / 1000 / 30);
    for (let offset = -windowSteps; offset <= windowSteps; offset++) {
        const expected = hotpCode(secretBase32, currentStep + offset);
        if (crypto.timingSafeEqual(Buffer.from(normalized), Buffer.from(expected))) {
            return true;
        }
    }
    return false;
}

function buildOtpAuthUrl(accountLabel, issuer, secretBase32) {
    const label = encodeURIComponent(`${issuer}:${accountLabel}`);
    const iss = encodeURIComponent(issuer);
    return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${iss}&algorithm=SHA1&digits=6&period=30`;
}

/**
 * Verifies an HMAC-SHA256 webhook signature and rejects replayed timestamps (> 5 minutes old).
 */
function verifyWebhookSignature(rawBody, signatureHeader, secret, timestampHeader, maxAgeSeconds = 300) {
    if (!secret || !signatureHeader || !timestampHeader) return false;
    const ts = Number(timestampHeader);
    if (!Number.isFinite(ts)) return false;
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - ts) > maxAgeSeconds) return false;

    const payload = `${ts}.${typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8')}`;
    const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    const providedSig = String(signatureHeader).replace(/^sha256=/i, '').trim();
    if (providedSig.length !== expectedSig.length) return false;
    return crypto.timingSafeEqual(Buffer.from(providedSig, 'hex'), Buffer.from(expectedSig, 'hex'));
}

/**
 * Redacts sensitive keys from objects before logging.
 */
function redactSensitive(obj) {
    const SENSITIVE_KEYS = new Set([
        'password', 'newPassword', 'token', 'accessToken', 'refreshToken',
        'authorization', 'cookie', 'set-cookie', 'jwt', 'secret', 'mfaSecret',
        'resetPasswordToken', 'apiKey', 'MONGODB_URI', 'JWT_SECRET', 'RESEND_API_KEY'
    ]);
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(redactSensitive);
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
        if (SENSITIVE_KEYS.has(k) || SENSITIVE_KEYS.has(k.toLowerCase())) {
            out[k] = '[REDACTED]';
        } else if (v && typeof v === 'object') {
            out[k] = redactSensitive(v);
        } else {
            out[k] = v;
        }
    }
    return out;
}

module.exports = {
    BCRYPT_COST,
    BCRYPT_HASH_RE,
    isBcryptHash,
    hashPassword,
    computePasswordStatus,
    escapeRegex,
    isValidObjectId,
    sanitizeObject,
    pickAllowedFields,
    isSafeUrlOrFilename,
    validateStrongPassword,
    generateStrongPassword,
    encryptSecret,
    decryptSecret,
    generateTotpSecret,
    verifyTotpToken,
    buildOtpAuthUrl,
    verifyWebhookSignature,
    redactSensitive
};
