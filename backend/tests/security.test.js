const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

// Configure isolated test environment BEFORE importing app modules
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_key_with_at_least_64_characters_for_hmac_sha256_signing_12345';
process.env.MFA_ENCRYPTION_KEY = 'test_mfa_encryption_key_with_at_least_64_characters_for_aes_256_gcm_67890';
process.env.CORS_ORIGINS = 'http://localhost:5173';

const security = require('../utils/security');
const User = require('../models/User');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const Branch = require('../models/Branch');
const Fee = require('../models/Fee');
const Attendance = require('../models/Attendance');
const Mark = require('../models/Mark');
const Certificate = require('../models/Certificate');
const Notice = require('../models/Notice');
const RefreshToken = require('../models/RefreshToken');
const { createApp } = require('../server');
const { authLimiter } = require('../middleware/securityMiddleware');

// ─── In-memory Mongoose stub harness (never touches production DB) ───
const oid = () => new mongoose.Types.ObjectId();

const branchCSE = oid();
const branchECE = oid();
const adminUserId = oid();
const teacherUserId = oid();
const teacherId = oid();
const studentCSEUserId = oid();
const studentCSEId = oid();
const studentECEUserId = oid();
const studentECEId = oid();

let store = {};

function resetStore() {
    const hash = bcrypt.hashSync('StrongPass#2026', 10);
    store = {
        users: [
            { _id: adminUserId, name: 'Admin User', loginId: 'admin@test.local', password: hash, role: 'admin', isActive: true, tokenVersion: 0, failedLoginAttempts: 0, lockUntil: null, mfaEnabled: false },
            { _id: teacherUserId, name: 'Prof CSE', loginId: 'teacher.cse@test.local', password: hash, role: 'teacher', refId: teacherId, isActive: true, tokenVersion: 0, failedLoginAttempts: 0, lockUntil: null, mfaEnabled: false },
            { _id: studentCSEUserId, name: 'Student CSE', loginId: 'stu.cse@test.local', password: hash, role: 'student', refId: studentCSEId, isActive: true, tokenVersion: 0, failedLoginAttempts: 0, lockUntil: null, mfaEnabled: false },
            { _id: studentECEUserId, name: 'Student ECE', loginId: 'stu.ece@test.local', password: hash, role: 'student', refId: studentECEId, isActive: true, tokenVersion: 0, failedLoginAttempts: 0, lockUntil: null, mfaEnabled: false }
        ],
        branches: [
            { _id: branchCSE, name: 'Computer Science', code: 'CSE', isActive: true, feeStructure: { totalFee: 80000 }, subjects: ['DBMS'] },
            { _id: branchECE, name: 'Electronics', code: 'ECE', isActive: true, feeStructure: { totalFee: 75000 }, subjects: ['Circuits'] }
        ],
        teachers: [
            { _id: teacherId, name: 'Prof CSE', email: 'teacher.cse@test.local', employeeId: 'EMP1', branch: branchCSE, userId: teacherUserId, isActive: true }
        ],
        students: [
            { _id: studentCSEId, name: 'Student CSE', email: 'stu.cse@test.local', rollNo: 'CSE01', branch: branchCSE, userId: studentCSEUserId, isActive: true, bankAccountNo: 'SECRET_ACC_1', ifscCode: 'SBIN0001', nationalId: 'AADHAR_1' },
            { _id: studentECEId, name: 'Student ECE', email: 'stu.ece@test.local', rollNo: 'ECE01', branch: branchECE, userId: studentECEUserId, isActive: true, bankAccountNo: 'SECRET_ACC_2', ifscCode: 'SBIN0002', nationalId: 'AADHAR_2' }
        ],
        fees: [
            { _id: oid(), student: studentCSEId, branch: branchCSE, totalAmount: 80000, paidAmount: 20000, dueAmount: 60000, payments: [], charges: [] },
            { _id: oid(), student: studentECEId, branch: branchECE, totalAmount: 75000, paidAmount: 10000, dueAmount: 65000, payments: [], charges: [] }
        ],
        attendance: [],
        marks: [],
        certificates: [],
        notices: [],
        refreshTokens: []
    };

    // Attach helper methods to user docs
    for (const u of store.users) {
        u.comparePassword = (pw) => bcrypt.compare(pw, u.password);
        u.save = async () => {
            if (u.password && !u.password.startsWith('$2')) {
                u.password = await bcrypt.hash(u.password, 12);
            }
            return u;
        };
    }
}

function wrapDoc(doc, extra = {}) {
    if (!doc) return null;
    const obj = { ...doc, ...extra };
    obj.toObject = () => ({ ...doc });
    return obj;
}

function matchesFilter(doc, filter = {}) {
    for (const [k, v] of Object.entries(filter)) {
        if (k === '$or' && Array.isArray(v)) {
            if (!v.some((sub) => matchesFilter(doc, sub))) return false;
            continue;
        }
        const dv = doc[k];
        if (v && typeof v === 'object' && !(v instanceof mongoose.Types.ObjectId) && !(v instanceof Date)) {
            if ('$in' in v) {
                if (!v.$in.some((item) => String(item) === String(dv))) return false;
                continue;
            }
            if ('$gt' in v) {
                if (!(dv > v.$gt)) return false;
                continue;
            }
            if ('$regex' in v) {
                const re = new RegExp(v.$regex, v.$options || '');
                if (!re.test(String(dv || ''))) return false;
                continue;
            }
        }
        if (String(dv) !== String(v)) return false;
    }
    return true;
}

function makeQuery(resultOrFn) {
    let selected = null;
    const q = {
        select(fields) { selected = fields; return q; },
        populate() { return q; },
        sort() { return q; },
        skip() { return q; },
        limit() { return q; },
        then(resolve, reject) {
            Promise.resolve().then(async () => {
                let res = typeof resultOrFn === 'function' ? await resultOrFn() : resultOrFn;
                if (selected && res) {
                    const exclusions = String(selected).split(/\s+/).filter(s => s.startsWith('-')).map(s => s.slice(1));
                    if (exclusions.length > 0) {
                        const strip = (item) => {
                            if (!item || typeof item !== 'object') return item;
                            const copy = { ...item };
                            for (const f of exclusions) delete copy[f];
                            return copy;
                        };
                        res = Array.isArray(res) ? res.map(strip) : strip(res);
                    }
                }
                return res;
            }).then(resolve, reject);
        }
    };
    return q;
}

function installStubs() {
    User.find = (filter) => makeQuery(() => store.users.filter(u => matchesFilter(u, filter)));
    User.countDocuments = async (filter) => store.users.filter(u => matchesFilter(u, filter)).length;
    User.deleteOne = async (filter) => {
        const before = store.users.length;
        store.users = store.users.filter(u => !matchesFilter(u, filter));
        return { deletedCount: before - store.users.length };
    };
    User.findOne = (filter) => makeQuery(() => store.users.find(u => matchesFilter(u, filter)) || null);
    User.findById = (id) => makeQuery(() => store.users.find(u => String(u._id) === String(id)) || null);
    User.findByIdAndUpdate = (id, update) => makeQuery(() => {
        const u = store.users.find(x => String(x._id) === String(id));
        if (!u) return null;
        if (update.$inc?.tokenVersion) u.tokenVersion = (u.tokenVersion || 0) + update.$inc.tokenVersion;
        if (update.isActive !== undefined) u.isActive = update.isActive;
        return u;
    });
    User.create = async (data) => {
        const doc = {
            _id: oid(),
            ...data,
            password: bcrypt.hashSync(data.password, 10),
            isActive: true,
            tokenVersion: 0,
            failedLoginAttempts: 0,
            lockUntil: null,
            mfaEnabled: false
        };
        doc.comparePassword = (pw) => bcrypt.compare(pw, doc.password);
        doc.save = async () => doc;
        store.users.push(doc);
        return doc;
    };

    Teacher.findOne = (filter) => makeQuery(() => store.teachers.find(t => matchesFilter(t, filter)) || null);
    Teacher.find = (filter) => makeQuery(() => store.teachers.filter(t => matchesFilter(t, filter)));
    Teacher.countDocuments = async (filter) => store.teachers.filter(t => matchesFilter(t, filter)).length;

    Student.findOne = (filter) => makeQuery(() => store.students.find(s => matchesFilter(s, filter)) || null);
    Student.findById = (id) => makeQuery(() => store.students.find(s => String(s._id) === String(id)) || null);
    Student.find = (filter) => makeQuery(() => store.students.filter(s => matchesFilter(s, filter)));
    Student.countDocuments = async (filter) => store.students.filter(s => matchesFilter(s, filter)).length;
    Student.create = async (data) => {
        const doc = { _id: oid(), isActive: true, ...data };
        store.students.push(doc);
        return doc;
    };

    Branch.findById = (id) => makeQuery(() => {
        const b = store.branches.find(x => String(x._id) === String(id));
        return b ? wrapDoc(b) : null;
    });
    Branch.find = (filter) => makeQuery(() => store.branches.filter(b => matchesFilter(b, filter)).map(b => wrapDoc(b)));
    Branch.findByIdAndUpdate = (id, update) => makeQuery(() => {
        const b = store.branches.find(x => String(x._id) === String(id));
        if (!b) return null;
        if (update.$set) Object.assign(b, update.$set);
        return wrapDoc(b);
    });

    Certificate.findOne = (filter) => makeQuery(() => store.certificates.find(c => matchesFilter(c, filter)) || null);
    Certificate.findByIdAndUpdate = (id, update) => makeQuery(() => {
        const c = store.certificates.find(x => String(x._id) === String(id));
        if (!c) return null;
        if (update.$set) Object.assign(c, update.$set);
        return wrapDoc(c);
    });

    Fee.findOne = (filter) => makeQuery(() => store.fees.find(f => matchesFilter(f, filter)) || null);
    Fee.find = (filter) => makeQuery(() => store.fees.filter(f => matchesFilter(f, filter)));
    Fee.create = async (data) => {
        const doc = { _id: oid(), payments: [], charges: [], ...data };
        store.fees.push(doc);
        return doc;
    };

    Attendance.find = (filter) => makeQuery(() => store.attendance.filter(a => matchesFilter(a, filter)));
    Attendance.deleteMany = async (filter) => ({ deletedCount: store.attendance.filter(a => matchesFilter(a, filter)).length });

    Mark.find = (filter) => makeQuery(() => store.marks.filter(m => matchesFilter(m, filter)));
    Mark.create = async (data) => {
        const doc = { _id: oid(), ...data };
        store.marks.push(doc);
        return doc;
    };

    Notice.findOne = (filter) => makeQuery(() => store.notices.find(n => matchesFilter(n, filter)) || null);

    RefreshToken.create = async (data) => {
        const doc = {
            _id: oid(),
            revokedAt: null,
            replacedByHash: null,
            ...data,
            save: async () => doc
        };
        store.refreshTokens.push(doc);
        return doc;
    };
    RefreshToken.findOne = (filter) => makeQuery(() => store.refreshTokens.find(r => matchesFilter(r, filter)) || null);
    RefreshToken.updateMany = async (filter, update) => {
        let count = 0;
        for (const r of store.refreshTokens) {
            if (matchesFilter(r, filter)) {
                Object.assign(r, update);
                count++;
            }
        }
        return { modifiedCount: count };
    };
}

// ─── HTTP Cookie-jar client helper ───
function request(port, method, reqPath, { body, headers = {}, cookies = {} } = {}) {
    return new Promise((resolve, reject) => {
        const reqHeaders = { ...headers };
        const cookieStr = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
        if (cookieStr) reqHeaders.Cookie = cookieStr;

        let payload = null;
        if (body !== undefined) {
            if (Buffer.isBuffer(body)) {
                payload = body;
            } else {
                payload = Buffer.from(JSON.stringify(body));
                reqHeaders['Content-Type'] = reqHeaders['Content-Type'] || 'application/json';
            }
            reqHeaders['Content-Length'] = payload.length;
        }

        const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers: reqHeaders }, (res) => {
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => {
                const text = Buffer.concat(chunks).toString('utf8');
                let json = null;
                try { json = JSON.parse(text); } catch { /* non-JSON */ }
                const nextCookies = { ...cookies };
                const setCookies = res.headers['set-cookie'] || [];
                for (const sc of setCookies) {
                    const [kv] = sc.split(';');
                    const eq = kv.indexOf('=');
                    const name = kv.slice(0, eq).trim();
                    const val = kv.slice(eq + 1).trim();
                    if (!val) delete nextCookies[name];
                    else nextCookies[name] = val;
                }
                resolve({ status: res.statusCode, headers: res.headers, setCookies, cookies: nextCookies, json, text });
            });
        });
        req.on('error', reject);
        if (payload) req.write(payload);
        req.end();
    });
}

function generateValidTotp(secretBase32) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = 0, value = 0;
    const bytes = [];
    for (const ch of secretBase32.toUpperCase()) {
        const idx = alphabet.indexOf(ch);
        value = (value << 5) | idx;
        bits += 5;
        if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
    }
    const key = Buffer.from(bytes);
    const step = Math.floor(Date.now() / 1000 / 30);
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(step));
    const hmac = crypto.createHmac('sha1', key).update(buf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const code = ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
    return String(code % 1000000).padStart(6, '0');
}

async function loginAs(port, loginId, password = 'StrongPass#2026') {
    const csrfRes = await request(port, 'GET', '/api/auth/csrf-token');
    const csrfToken = csrfRes.json.csrfToken;
    const loginRes = await request(port, 'POST', '/api/auth/login', {
        body: { loginId, password },
        headers: { 'X-CSRF-Token': csrfToken },
        cookies: csrfRes.cookies
    });
    return { res: loginRes, cookies: loginRes.cookies, csrfToken: loginRes.json?.csrfToken || csrfToken };
}

test('Security Utilities (NoSQL sanitize, SSRF/XSS URL guard, TOTP, Webhook HMAC, Password Strength)', () => {
    assert.equal(security.escapeRegex('(a+)+$'), '\\(a\\+\\)\\+\\$');
    const clean = security.sanitizeObject({ name: 'ok', $ne: 'bad', 'a.b': 1, nested: { $gt: 0, ok: 2 } });
    assert.deepEqual(clean, { name: 'ok', nested: { ok: 2 } });

    assert.equal(security.isSafeUrlOrFilename('javascript:alert(1)'), false);
    assert.equal(security.isSafeUrlOrFilename('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(security.isSafeUrlOrFilename('http://169.254.169.254/latest/meta-data'), false);
    assert.equal(security.isSafeUrlOrFilename('http://127.0.0.1:5000/admin'), false);
    assert.equal(security.isSafeUrlOrFilename('http://10.0.0.5/secret'), false);
    assert.equal(security.isSafeUrlOrFilename('payload.svg'), false);
    assert.equal(security.isSafeUrlOrFilename('../../etc/passwd'), false);
    assert.equal(security.isSafeUrlOrFilename('/api/uploads/123e4567-e89b-12d3-a456-426614174000.jpg'), true);
    assert.equal(security.isSafeUrlOrFilename('https://cdn.example.edu/avatar.png'), true);

    assert.ok(security.validateStrongPassword('123456') !== null);
    assert.equal(security.validateStrongPassword(security.generateStrongPassword()), null);

    const enc = security.encryptSecret('MY_SECRET');
    assert.equal(security.decryptSecret(enc), 'MY_SECRET');

    const totpSecret = security.generateTotpSecret();
    const code = generateValidTotp(totpSecret);
    assert.equal(security.verifyTotpToken(totpSecret, code), true);
    assert.equal(security.verifyTotpToken(totpSecret, '000000'), false);

    // Webhook signature + anti-replay
    const body = '{"event":"payment.succeeded"}';
    const ts = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac('sha256', 'whsec_test').update(`${ts}.${body}`).digest('hex');
    assert.equal(security.verifyWebhookSignature(body, `sha256=${sig}`, 'whsec_test', String(ts)), true);
    assert.equal(security.verifyWebhookSignature(body, `sha256=${sig}`, 'whsec_test', String(ts - 600)), false);
    assert.equal(security.verifyWebhookSignature('{"tampered":true}', `sha256=${sig}`, 'whsec_test', String(ts)), false);
});

test('End-to-End API Security Controls', async (t) => {
    installStubs();
    resetStore();
    const app = createApp();
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const { port } = server.address();
    t.after(() => server.close());

    await t.test('Helmet headers, CORS allowlist, HTTP method restriction, and payload size limit', async () => {
        const res = await request(port, 'GET', '/', { headers: { Origin: 'http://localhost:5173' } });
        assert.equal(res.status, 200);
        assert.equal(res.headers['x-powered-by'], undefined);
        assert.equal(res.headers['x-content-type-options'], 'nosniff');
        assert.equal(res.headers['x-frame-options'], 'DENY');
        assert.ok(res.headers['content-security-policy']);
        assert.equal(res.headers['access-control-allow-origin'], 'http://localhost:5173');
        assert.equal(res.headers['access-control-allow-credentials'], 'true');

        const badCors = await request(port, 'GET', '/api/auth/csrf-token', { headers: { Origin: 'https://evil.example' } });
        assert.equal(badCors.status, 403);

        const traceRes = await request(port, 'TRACE', '/');
        assert.equal(traceRes.status, 405);

        const bigPayload = Buffer.from(JSON.stringify({ pad: 'a'.repeat(150 * 1024) }));
        const csrf = await request(port, 'GET', '/api/auth/csrf-token');
        const tooBig = await request(port, 'POST', '/api/auth/login', {
            body: bigPayload,
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf.json.csrfToken },
            cookies: csrf.cookies
        });
        assert.equal(tooBig.status, 413);
    });

    await t.test('CSRF protection blocks state-changing requests without matching cookie + header', async () => {
        const noCsrf = await request(port, 'POST', '/api/auth/login', {
            body: { loginId: 'admin@test.local', password: 'StrongPass#2026' }
        });
        assert.equal(noCsrf.status, 403);
    });

    await t.test('NoSQL injection payloads are blocked during login', async () => {
        const csrf = await request(port, 'GET', '/api/auth/csrf-token');
        const sqli = await request(port, 'POST', '/api/auth/login', {
            body: { loginId: { $ne: null }, password: { $ne: null } },
            headers: { 'X-CSRF-Token': csrf.json.csrfToken },
            cookies: csrf.cookies
        });
        assert.equal(sqli.status, 400);
    });

    await t.test('HttpOnly cookies, token hidden from JSON, refresh rotation & reuse detection, logout invalidation', async () => {
        // Unauthenticated /session returns 200 authenticated:false while /me strictly returns 401
        const anonSession = await request(port, 'GET', '/api/auth/session');
        assert.equal(anonSession.status, 200);
        assert.equal(anonSession.json.authenticated, false);
        assert.equal(anonSession.json.user, null);
        const anonMe = await request(port, 'GET', '/api/auth/me');
        assert.equal(anonMe.status, 401);

        const { res: loginRes, cookies, csrfToken } = await loginAs(port, 'admin@test.local');
        assert.equal(loginRes.status, 200);
        assert.equal(loginRes.json.token, undefined);
        assert.equal(loginRes.json.user.password, undefined);
        assert.ok(loginRes.setCookies.some(c => c.startsWith('access_token=') && /HttpOnly/i.test(c)));
        assert.ok(loginRes.setCookies.some(c => c.startsWith('refresh_token=') && /HttpOnly/i.test(c)));

        const oldAccess = cookies.access_token;
        const oldRefresh = cookies.refresh_token;

        // Refresh rotates tokens
        const refresh1 = await request(port, 'POST', '/api/auth/refresh', {
            cookies,
            headers: { 'X-CSRF-Token': csrfToken }
        });
        assert.equal(refresh1.status, 200);
        assert.notEqual(refresh1.cookies.refresh_token, oldRefresh);

        // Replaying old refresh token detects reuse and revokes session family
        const replay = await request(port, 'POST', '/api/auth/refresh', {
            cookies: { ...refresh1.cookies, refresh_token: oldRefresh },
            headers: { 'X-CSRF-Token': refresh1.json.csrfToken }
        });
        assert.equal(replay.status, 401);

        // Old access token is now rejected because session family was revoked
        const meAfterRevoke = await request(port, 'GET', '/api/auth/me', {
            cookies: { access_token: oldAccess }
        });
        assert.equal(meAfterRevoke.status, 401);

        // Fresh login then logout invalidates access token immediately
        const s2 = await loginAs(port, 'admin@test.local');
        const logoutRes = await request(port, 'POST', '/api/auth/logout', {
            cookies: s2.cookies,
            headers: { 'X-CSRF-Token': s2.csrfToken }
        });
        assert.equal(logoutRes.status, 200);

        const meAfterLogout = await request(port, 'GET', '/api/auth/me', {
            cookies: { access_token: s2.cookies.access_token }
        });
        assert.equal(meAfterLogout.status, 401);
    });

    await t.test('MFA setup and second-factor enforcement during login', async () => {
        const s = await loginAs(port, 'admin@test.local');
        const setup = await request(port, 'POST', '/api/auth/mfa/setup', {
            cookies: s.cookies,
            headers: { 'X-CSRF-Token': s.csrfToken }
        });
        assert.equal(setup.status, 200);
        const secret = setup.json.data.secret;
        const code = generateValidTotp(secret);

        const confirm = await request(port, 'POST', '/api/auth/mfa/verify-setup', {
            body: { code },
            cookies: s.cookies,
            headers: { 'X-CSRF-Token': s.csrfToken }
        });
        assert.equal(confirm.status, 200);
        assert.equal(confirm.json.backupCodes.length, 8);

        // Next login requires MFA
        const mfaLogin = await loginAs(port, 'admin@test.local');
        assert.equal(mfaLogin.res.status, 200);
        assert.equal(mfaLogin.res.json.mfaRequired, true);
        assert.equal(mfaLogin.cookies.access_token, undefined);

        // Wrong MFA code rejected
        const badMfa = await request(port, 'POST', '/api/auth/mfa/verify', {
            body: { code: '000000' },
            cookies: mfaLogin.cookies,
            headers: { 'X-CSRF-Token': mfaLogin.csrfToken }
        });
        assert.equal(badMfa.status, 401);

        // Valid backup code completes login
        const goodMfa = await request(port, 'POST', '/api/auth/mfa/verify', {
            body: { code: confirm.json.backupCodes[0] },
            cookies: mfaLogin.cookies,
            headers: { 'X-CSRF-Token': mfaLogin.csrfToken }
        });
        assert.equal(goodMfa.status, 200);
        assert.ok(goodMfa.cookies.access_token);

        // Disable MFA cleanly with password + valid TOTP
        const disableRes = await request(port, 'POST', '/api/auth/mfa/disable', {
            body: { password: 'StrongPass#2026', code: generateValidTotp(secret) },
            cookies: goodMfa.cookies,
            headers: { 'X-CSRF-Token': goodMfa.json.csrfToken }
        });
        assert.equal(disableRes.status, 200);
    });

    await t.test('RBAC & BOLA/IDOR enforcement across student, teacher, and admin roles', async () => {
        authLimiter.resetKey('127.0.0.1');
        authLimiter.resetKey('::ffff:127.0.0.1');
        const studentSession = await loginAs(port, 'stu.cse@test.local');
        const teacherSession = await loginAs(port, 'teacher.cse@test.local');
        const adminSession = await loginAs(port, 'admin@test.local');

        // Student blocked from admin/teacher routes and other branch
        assert.equal((await request(port, 'GET', '/api/students', { cookies: studentSession.cookies })).status, 403);
        assert.equal((await request(port, 'GET', '/api/teachers', { cookies: studentSession.cookies })).status, 403);
        assert.equal((await request(port, 'GET', `/api/branches/${branchECE}`, { cookies: studentSession.cookies })).status, 403);

        // Teacher blocked from admin routes & other branch (ECE) resources
        assert.equal((await request(port, 'GET', '/api/teachers', { cookies: teacherSession.cookies })).status, 403);
        assert.equal((await request(port, 'GET', `/api/students?branch=${branchECE}`, { cookies: teacherSession.cookies })).status, 403);
        assert.equal((await request(port, 'GET', `/api/students/${studentECEId}`, { cookies: teacherSession.cookies })).status, 403);
        assert.equal((await request(port, 'GET', `/api/fees/student/${studentECEId}`, { cookies: teacherSession.cookies })).status, 403);
        assert.equal((await request(port, 'GET', `/api/attendance/branch/${branchECE}`, { cookies: teacherSession.cookies })).status, 403);
        assert.equal((await request(port, 'GET', `/api/marks/branch/${branchECE}`, { cookies: teacherSession.cookies })).status, 403);
        assert.equal((await request(port, 'POST', '/api/marks', {
            body: { studentId: studentECEId, subject: 'Circuits', marks: 90 },
            cookies: teacherSession.cookies,
            headers: { 'X-CSRF-Token': teacherSession.csrfToken }
        })).status, 403);

        // Teacher reading own branch student receives 200 without banking/nationalId PII
        const ownStudents = await request(port, 'GET', '/api/students', { cookies: teacherSession.cookies });
        assert.equal(ownStudents.status, 200);
        assert.equal(ownStudents.json.data.length, 1);
        assert.equal(ownStudents.json.data[0].bankAccountNo, undefined);
        assert.equal(ownStudents.json.data[0].nationalId, undefined);

        // Admin XSS photoUrl blocked
        const badUrl = await request(port, 'POST', '/api/students', {
            body: { name: 'Test', email: 'xss@test.local', rollNo: 'CSE99', branch: String(branchCSE), photoUrl: 'javascript:alert(1)' },
            cookies: adminSession.cookies,
            headers: { 'X-CSRF-Token': adminSession.csrfToken }
        });
        assert.equal(badUrl.status, 400);

        // Admin valid create generates strong password
        const created = await request(port, 'POST', '/api/students', {
            body: { name: 'New Student', email: 'newstu@test.local', rollNo: 'CSE02', branch: String(branchCSE) },
            cookies: adminSession.cookies,
            headers: { 'X-CSRF-Token': adminSession.csrfToken }
        });
        assert.equal(created.status, 201);
        assert.equal(security.validateStrongPassword(created.json.credentials.password), null);

        // Admin Console RBAC & multi-admin creation
        assert.equal((await request(port, 'GET', '/api/admins', { cookies: studentSession.cookies })).status, 403);
        assert.equal((await request(port, 'GET', '/api/admins', { cookies: teacherSession.cookies })).status, 403);

        const weakAdmin = await request(port, 'POST', '/api/admins', {
            body: { name: 'Weak Admin', loginId: 'weak@test.local', password: '123' },
            cookies: adminSession.cookies,
            headers: { 'X-CSRF-Token': adminSession.csrfToken }
        });
        assert.equal(weakAdmin.status, 400);

        const admin2 = await request(port, 'POST', '/api/admins', {
            body: { name: 'Admin Two', loginId: 'admin2@test.local' },
            cookies: adminSession.cookies,
            headers: { 'X-CSRF-Token': adminSession.csrfToken }
        });
        assert.equal(admin2.status, 201);
        assert.equal(admin2.json.credentials.loginId, 'admin2@test.local');
        assert.equal(security.validateStrongPassword(admin2.json.credentials.password), null);

        const adminList = await request(port, 'GET', '/api/admins', { cookies: adminSession.cookies });
        assert.equal(adminList.status, 200);
        assert.ok(adminList.json.data.length >= 2);
        assert.equal(adminList.json.data[0].password, undefined);

        // Self-delete blocked
        const selfDel = await request(port, 'DELETE', `/api/admins/${adminUserId}`, {
            cookies: adminSession.cookies,
            headers: { 'X-CSRF-Token': adminSession.csrfToken }
        });
        assert.equal(selfDel.status, 400);

        // Reset admin2 credentials
        const resetAdmin2 = await request(port, 'POST', `/api/admins/${admin2.json.data._id}/credentials`, {
            body: {},
            cookies: adminSession.cookies,
            headers: { 'X-CSRF-Token': adminSession.csrfToken }
        });
        assert.equal(resetAdmin2.status, 200);
        assert.equal(resetAdmin2.json.mustChangePassword, false);
        assert.equal(security.validateStrongPassword(resetAdmin2.json.credentials.password), null);
        // Recoverable password endpoint must not exist
        assert.equal((await request(port, 'GET', `/api/admins/${admin2.json.data._id}/password`, { cookies: adminSession.cookies })).status, 404);
    });

    await t.test('Plaintext password migration hashes plaintext only and strips legacy vault fields', async () => {
        const { migrateUserPasswords, isBcryptHash } = require('../scripts/migratePasswords');
        const existingHash = bcrypt.hashSync('AlreadyHashed#2026', 10);
        const mockDocs = [
            { _id: '1', role: 'student', name: 'Plain Student', password: 'PlainText#Password1' },
            { _id: '2', role: 'admin', name: 'Legacy Admin', password: existingHash, adminPasswordEncrypted: 'deadbeef:cafebabe:1234' },
            { _id: '3', role: 'teacher', name: 'Clean Teacher', password: existingHash }
        ];
        const fakeCollection = {
            find: () => ({ toArray: async () => mockDocs }),
            updateOne: async (filter, update) => {
                const doc = mockDocs.find(d => d._id === filter._id);
                if (update.$set) Object.assign(doc, update.$set);
                if (update.$unset) {
                    for (const k of Object.keys(update.$unset)) delete doc[k];
                }
            }
        };

        const summary = await migrateUserPasswords(fakeCollection);
        assert.equal(summary.totalScanned, 3);
        assert.equal(summary.migratedPlaintext, 1);
        assert.equal(summary.alreadyHashed, 2);
        assert.equal(summary.removedVaultFields, 1);

        assert.equal(isBcryptHash(mockDocs[0].password), true);
        assert.equal(await bcrypt.compare('PlainText#Password1', mockDocs[0].password), true);
        assert.equal(mockDocs[1].password, existingHash);
        assert.equal('adminPasswordEncrypted' in mockDocs[1], false);
        assert.equal(mockDocs[2].password, existingHash);
        assert.equal(mockDocs[0].name, 'Plain Student');
    });

    await t.test('Malicious file upload rejection and safe PNG upload/download', async () => {
        authLimiter.resetKey('127.0.0.1');
        authLimiter.resetKey('::ffff:127.0.0.1');
        const adminSession = await loginAs(port, 'admin@test.local');
        const buildMultipart = (filename, mime, contentBuf, kind = 'image') => {
            const boundary = '----TestBoundary12345';
            const head = Buffer.from(
                `--${boundary}\r\nContent-Disposition: form-data; name="kind"\r\n\r\n${kind}\r\n` +
                `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`
            );
            const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
            return {
                boundary,
                body: Buffer.concat([head, contentBuf, tail])
            };
        };

        // Spoofed SVG / HTML payload disguised as .jpg
        const spoofed = buildMultipart('xss.jpg', 'image/jpeg', Buffer.from('<script>alert(1)</script>'));
        const r1 = await request(port, 'POST', '/api/uploads', {
            body: spoofed.body,
            cookies: adminSession.cookies,
            headers: { 'Content-Type': `multipart/form-data; boundary=${spoofed.boundary}`, 'X-CSRF-Token': adminSession.csrfToken }
        });
        assert.equal(r1.status, 400);

        // Valid PNG magic bytes
        const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
        const valid = buildMultipart('photo.png', 'image/png', pngHeader);
        const r2 = await request(port, 'POST', '/api/uploads', {
            body: valid.body,
            cookies: adminSession.cookies,
            headers: { 'Content-Type': `multipart/form-data; boundary=${valid.boundary}`, 'X-CSRF-Token': adminSession.csrfToken }
        });
        assert.equal(r2.status, 201);
        const uploadedUrl = r2.json.data.url;
        const filename = r2.json.data.filename;

        const fetched = await request(port, 'GET', uploadedUrl, { cookies: adminSession.cookies });
        assert.equal(fetched.status, 200);
        assert.equal(fetched.headers['x-content-type-options'], 'nosniff');

        // Unlinked file must not be accessible by student or teacher (BOLA/IDOR block)
        const stuCseSession = await loginAs(port, 'stu.cse@test.local');
        const teacherCseSession = await loginAs(port, 'teacher.cse@test.local');
        const stuEceSession = await loginAs(port, 'stu.ece@test.local');
        assert.equal((await request(port, 'GET', uploadedUrl, { cookies: stuCseSession.cookies })).status, 403);
        assert.equal((await request(port, 'GET', uploadedUrl, { cookies: teacherCseSession.cookies })).status, 403);

        // Once linked to Student CSE profile, Student CSE & Teacher CSE can view, Student ECE remains blocked
        store.students[0].photoUrl = uploadedUrl;
        assert.equal((await request(port, 'GET', uploadedUrl, { cookies: stuCseSession.cookies })).status, 200);
        assert.equal((await request(port, 'GET', uploadedUrl, { cookies: teacherCseSession.cookies })).status, 200);
        assert.equal((await request(port, 'GET', uploadedUrl, { cookies: stuEceSession.cookies })).status, 403);

        // Clean up test upload file
        const uploadedPath = path.join(__dirname, '..', 'uploads', filename);
        if (fs.existsSync(uploadedPath)) fs.unlinkSync(uploadedPath);
    });

    await t.test('Input validation hardening and MFA verification lockout', async () => {
        authLimiter.resetKey('127.0.0.1');
        authLimiter.resetKey('::ffff:127.0.0.1');
        resetStore();
        const adminSession = await loginAs(port, 'admin@test.local');

        // Invalid certificate issueDate rejected
        const badCertDate = await request(port, 'PUT', `/api/certificates/${oid()}`, {
            body: { issueDate: 'not-a-valid-date' },
            cookies: adminSession.cookies,
            headers: { 'X-CSRF-Token': adminSession.csrfToken }
        });
        assert.equal(badCertDate.status, 400);

        // Non-string subjects rejected on branch update
        const badSubjects = await request(port, 'PUT', `/api/branches/${branchCSE}`, {
            body: { subjects: [12345] },
            cookies: adminSession.cookies,
            headers: { 'X-CSRF-Token': adminSession.csrfToken }
        });
        assert.equal(badSubjects.status, 400);

        // Repeated wrong MFA verification codes trigger account lockout (423)
        const stuSession = await loginAs(port, 'stu.cse@test.local');
        const setup = await request(port, 'POST', '/api/auth/mfa/setup', {
            cookies: stuSession.cookies,
            headers: { 'X-CSRF-Token': stuSession.csrfToken }
        });
        await request(port, 'POST', '/api/auth/mfa/verify-setup', {
            body: { code: generateValidTotp(setup.json.data.secret) },
            cookies: stuSession.cookies,
            headers: { 'X-CSRF-Token': stuSession.csrfToken }
        });
        const mfaLogin = await request(port, 'POST', '/api/auth/login', {
            body: { loginId: 'stu.cse@test.local', password: 'StrongPass#2026' },
            headers: { 'X-CSRF-Token': stuSession.csrfToken },
            cookies: stuSession.cookies
        });
        assert.equal(mfaLogin.json.mfaRequired, true);
        let mfaStatus = 0;
        for (let i = 0; i < 5; i++) {
            const res = await request(port, 'POST', '/api/auth/mfa/verify', {
                body: { code: '000000' },
                cookies: mfaLogin.cookies,
                headers: { 'X-CSRF-Token': mfaLogin.json.csrfToken }
            });
            mfaStatus = res.status;
        }
        assert.equal(mfaStatus, 423);
        const lockedLogin = await request(port, 'POST', '/api/auth/login', {
            body: { loginId: 'stu.cse@test.local', password: 'StrongPass#2026' },
            headers: { 'X-CSRF-Token': mfaLogin.json.csrfToken },
            cookies: mfaLogin.cookies
        });
        assert.equal(lockedLogin.status, 423);
    });

    await t.test('Brute-force account lockout and auth rate limiting', async () => {
        authLimiter.resetKey('127.0.0.1');
        authLimiter.resetKey('::ffff:127.0.0.1');
        resetStore();
        const csrf = await request(port, 'GET', '/api/auth/csrf-token');
        let lastStatus = 0;
        for (let i = 0; i < 6; i++) {
            const res = await request(port, 'POST', '/api/auth/login', {
                body: { loginId: 'stu.ece@test.local', password: 'WrongPassword!' },
                headers: { 'X-CSRF-Token': csrf.json.csrfToken },
                cookies: csrf.cookies
            });
            lastStatus = res.status;
        }
        assert.equal(lastStatus, 423);

        // Exceed authLimiter threshold (15/15m) -> 429
        let hitRateLimit = false;
        for (let i = 0; i < 15; i++) {
            const res = await request(port, 'POST', '/api/auth/login', {
                body: { loginId: 'stu.ece@test.local', password: 'WrongPassword!' },
                headers: { 'X-CSRF-Token': csrf.json.csrfToken },
                cookies: csrf.cookies
            });
            if (res.status === 429) { hitRateLimit = true; break; }
        }
        assert.equal(hitRateLimit, true);
    });

    await t.test('Production error handler suppresses stack traces', async () => {
        const prevEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'production';
        const prodApp = createApp();
        const prodServer = prodApp.listen(0, '127.0.0.1');
        await new Promise(resolve => prodServer.once('listening', resolve));
        const prodPort = prodServer.address().port;
        try {
            const csrf = await request(prodPort, 'GET', '/api/auth/csrf-token');
            const badJson = await request(prodPort, 'POST', '/api/auth/login', {
                body: Buffer.from('{bad json'),
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf.json.csrfToken },
                cookies: csrf.cookies
            });
            assert.equal(badJson.status, 400);
            assert.equal(badJson.json.stack, undefined);
        } finally {
            process.env.NODE_ENV = prevEnv;
            prodServer.close();
        }
    });
});
