const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_key_with_at_least_64_characters_for_hmac_sha256_signing_12345';
process.env.MFA_ENCRYPTION_KEY = 'test_mfa_encryption_key_with_at_least_64_characters_for_aes_256_gcm_67890';
process.env.CORS_ORIGINS = 'http://localhost:5173';

const User = require('../models/User');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const Branch = require('../models/Branch');
const Mark = require('../models/Mark');
const Fee = require('../models/Fee');
const RefreshToken = require('../models/RefreshToken');
const Timetable = require('../models/Timetable');
const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const Certificate = require('../models/Certificate');
const Notice = require('../models/Notice');
const Attendance = require('../models/Attendance');
const { getKolkataNow, computeClassStatus } = require('../utils/timetableSchedule');
const { createApp } = require('../server');
const { authLimiter } = require('../middleware/securityMiddleware');

const oid = () => new mongoose.Types.ObjectId();

const branchCSE = oid();
const branchECE = oid();
const adminUserId = oid();
const teacher1UserId = oid();
const teacher1Id = oid();
const teacher2UserId = oid();
const teacher2Id = oid();
const stu1UserId = oid();
const stu1Id = oid();
const stu2UserId = oid();
const stu2Id = oid();
const stuECEUserId = oid();
const stuECEId = oid();

let store = {};

function resetStore() {
    const hash = bcrypt.hashSync('StrongPass#2026', 10);
    store = {
        users: [
            { _id: adminUserId, name: 'Admin', loginId: 'admin@erp.local', password: hash, role: 'admin', isActive: true, tokenVersion: 0, failedLoginAttempts: 0, lockUntil: null, mfaEnabled: false },
            { _id: teacher1UserId, name: 'Prof DBMS', loginId: 'teacher1@erp.local', password: hash, role: 'teacher', refId: teacher1Id, isActive: true, tokenVersion: 0, failedLoginAttempts: 0, lockUntil: null, mfaEnabled: false },
            { _id: teacher2UserId, name: 'Prof ECE', loginId: 'teacher2@erp.local', password: hash, role: 'teacher', refId: teacher2Id, isActive: true, tokenVersion: 0, failedLoginAttempts: 0, lockUntil: null, mfaEnabled: false },
            { _id: stu1UserId, name: 'Rahul CSE', loginId: 'stu1@erp.local', password: hash, role: 'student', refId: stu1Id, isActive: true, tokenVersion: 0, failedLoginAttempts: 0, lockUntil: null, mfaEnabled: false },
            { _id: stu2UserId, name: 'Priya CSE', loginId: 'stu2@erp.local', password: hash, role: 'student', refId: stu2Id, isActive: true, tokenVersion: 0, failedLoginAttempts: 0, lockUntil: null, mfaEnabled: false },
            { _id: stuECEUserId, name: 'Amit ECE', loginId: 'stuece@erp.local', password: hash, role: 'student', refId: stuECEId, isActive: true, tokenVersion: 0, failedLoginAttempts: 0, lockUntil: null, mfaEnabled: false }
        ],
        branches: [
            { _id: branchCSE, name: 'Computer Science', code: 'CSE', isActive: true, subjects: ['DBMS', 'Algorithms'] },
            { _id: branchECE, name: 'Electronics', code: 'ECE', isActive: true, subjects: ['Circuits'] }
        ],
        teachers: [
            { _id: teacher1Id, name: 'Prof DBMS', email: 'teacher1@erp.local', employeeId: 'EMP01', branch: branchCSE, subjects: ['DBMS'], userId: teacher1UserId, isActive: true },
            { _id: teacher2Id, name: 'Prof ECE', email: 'teacher2@erp.local', employeeId: 'EMP02', branch: branchECE, subjects: ['Circuits'], userId: teacher2UserId, isActive: true }
        ],
        students: [
            { _id: stu1Id, name: 'Rahul CSE', email: 'stu1@erp.local', rollNo: 'CSE01', branch: branchCSE, semester: 4, className: 'UG', section: 'A', academicYear: '2025/2026', userId: stu1UserId, isActive: true },
            { _id: stu2Id, name: 'Priya CSE', email: 'stu2@erp.local', rollNo: 'CSE02', branch: branchCSE, semester: 4, className: 'UG', section: 'A', academicYear: '2025/2026', userId: stu2UserId, isActive: true },
            { _id: stuECEId, name: 'Amit ECE', email: 'stuece@erp.local', rollNo: 'ECE01', branch: branchECE, semester: 4, className: 'UG', section: 'A', academicYear: '2025/2026', userId: stuECEUserId, isActive: true }
        ],
        timetables: [],
        quizzes: [],
        attempts: [],
        marks: [],
        certificates: [],
        notices: [],
        attendance: [],
        fees: [],
        refreshTokens: []
    };
    for (const u of store.users) {
        u.createdAt = u.createdAt || new Date();
        u.comparePassword = (pw) => bcrypt.compare(pw, u.password);
        u.save = async () => {
            if (typeof u.password === 'string' && !u.password.startsWith('$2')) {
                u.password = bcrypt.hashSync(u.password, 10);
            }
            return u;
        };
    }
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
            if ('$ne' in v) {
                if (String(dv) === String(v.$ne)) return false;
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

function wrapDoc(doc) {
    if (!doc) return null;
    const obj = { ...doc };
    obj.toObject = () => ({ ...doc });
    return obj;
}

function makeQuery(resultOrFn) {
    const q = {
        select() { return q; },
        populate() { return q; },
        sort() { return q; },
        then(resolve, reject) {
            Promise.resolve().then(async () => {
                const res = typeof resultOrFn === 'function' ? await resultOrFn() : resultOrFn;
                return res;
            }).then(resolve, reject);
        }
    };
    return q;
}

function installStubs() {
    User.find = (filter) => makeQuery(() => store.users.filter(u => matchesFilter(u, filter)));
    User.findOne = (filter) => makeQuery(() => store.users.find(u => matchesFilter(u, filter)) || null);
    User.findById = (id) => makeQuery(() => store.users.find(u => String(u._id) === String(id)) || null);
    User.create = async (data) => {
        const hashed = typeof data.password === 'string' && !data.password.startsWith('$2')
            ? bcrypt.hashSync(data.password, 10)
            : data.password;
        const doc = {
            _id: oid(),
            isActive: true,
            tokenVersion: 0,
            failedLoginAttempts: 0,
            lockUntil: null,
            mfaEnabled: false,
            mustChangePassword: false,
            passwordChangedAt: new Date(),
            createdAt: new Date(),
            ...data,
            password: hashed,
            comparePassword: (pw) => bcrypt.compare(pw, doc.password),
            save: async () => {
                if (typeof doc.password === 'string' && !doc.password.startsWith('$2')) {
                    doc.password = bcrypt.hashSync(doc.password, 10);
                }
                return doc;
            }
        };
        store.users.push(doc);
        return doc;
    };
    User.countDocuments = async (filter) => store.users.filter(u => matchesFilter(u, filter)).length;
    User.deleteOne = async (filter) => {
        store.users = store.users.filter(u => !matchesFilter(u, filter));
        return { deletedCount: 1 };
    };

    Teacher.find = (filter) => makeQuery(() => store.teachers.filter(t => matchesFilter(t, filter)));
    Teacher.findOne = (filter) => makeQuery(() => store.teachers.find(t => matchesFilter(t, filter)) || null);
    Teacher.findById = (id) => makeQuery(() => store.teachers.find(t => String(t._id) === String(id)) || null);
    Teacher.create = async (data) => {
        const doc = { _id: oid(), isActive: true, ...data };
        store.teachers.push(doc);
        return doc;
    };
    Teacher.updateMany = async (filter, update) => {
        for (const t of store.teachers) if (matchesFilter(t, filter)) Object.assign(t, update.$set || update);
        return { modifiedCount: 1 };
    };
    Student.findOne = (filter) => makeQuery(() => store.students.find(s => matchesFilter(s, filter)) || null);
    Student.findById = (id) => makeQuery(() => store.students.find(s => String(s._id) === String(id)) || null);
    Student.find = (filter) => makeQuery(() => store.students.filter(s => matchesFilter(s, filter)));
    Student.create = async (data) => {
        const doc = { _id: oid(), isActive: true, ...data };
        store.students.push(doc);
        return doc;
    };
    Student.updateMany = async (filter, update) => {
        for (const s of store.students) if (matchesFilter(s, filter)) Object.assign(s, update.$set || update);
        return { modifiedCount: 1 };
    };
    Fee.create = async (data) => {
        const doc = { _id: oid(), payments: [], charges: [], ...data };
        store.fees.push(doc);
        return doc;
    };
    Branch.findById = (id) => makeQuery(() => store.branches.find(b => String(b._id) === String(id)) || null);

    RefreshToken.create = async (data) => {
        const doc = { _id: oid(), revokedAt: null, ...data, save: async () => doc };
        store.refreshTokens.push(doc);
        return doc;
    };
    RefreshToken.findOne = (filter) => makeQuery(() => store.refreshTokens.find(r => matchesFilter(r, filter)) || null);
    RefreshToken.updateMany = async (filter, update) => {
        for (const r of store.refreshTokens) if (matchesFilter(r, filter)) Object.assign(r, update);
        return { modifiedCount: 1 };
    };

    Timetable.find = (filter) => makeQuery(() => store.timetables.filter(t => matchesFilter(t, filter)));
    Timetable.findById = (id) => makeQuery(() => store.timetables.find(t => String(t._id) === String(id)) || null);
    Timetable.create = async (data) => {
        const doc = { _id: oid(), isActive: true, ...data };
        store.timetables.push(doc);
        return doc;
    };
    Timetable.findByIdAndUpdate = (id, update) => makeQuery(() => {
        const item = store.timetables.find(t => String(t._id) === String(id));
        if (!item) return null;
        Object.assign(item, update.$set || update);
        return item;
    });

    Quiz.find = (filter) => makeQuery(() => store.quizzes.filter(q => matchesFilter(q, filter)).map(wrapDoc));
    Quiz.findById = (id) => makeQuery(() => {
        const found = store.quizzes.find(q => String(q._id) === String(id));
        if (!found) return null;
        found.save = async () => found;
        found.toObject = () => ({ ...found });
        return found;
    });
    Quiz.create = async (data) => {
        const doc = {
            _id: oid(),
            ...data,
            questions: (data.questions || []).map(q => ({ _id: q._id || oid(), ...q })),
            save: async () => doc,
            toObject: () => ({ ...doc })
        };
        store.quizzes.push(doc);
        return doc;
    };
    Quiz.deleteOne = async (filter) => {
        store.quizzes = store.quizzes.filter(q => !matchesFilter(q, filter));
        return { deletedCount: 1 };
    };

    QuizAttempt.find = (filter) => makeQuery(() => store.attempts.filter(a => matchesFilter(a, filter)).map(wrapDoc));
    QuizAttempt.findOne = (filter) => makeQuery(() => store.attempts.find(a => matchesFilter(a, filter)) || null);
    QuizAttempt.countDocuments = async (filter) => store.attempts.filter(a => matchesFilter(a, filter)).length;
    QuizAttempt.create = async (data) => {
        const dup = store.attempts.find(a =>
            String(a.quiz) === String(data.quiz) &&
            String(a.student) === String(data.student) &&
            a.attemptNumber === data.attemptNumber
        );
        if (dup) {
            const err = new Error('Duplicate');
            err.code = 11000;
            throw err;
        }
        const doc = { _id: oid(), ...data, toObject: () => ({ ...doc }) };
        store.attempts.push(doc);
        return doc;
    };
    QuizAttempt.findOneAndUpdate = (filter, update) => makeQuery(() => {
        const item = store.attempts.find(a => matchesFilter(a, filter));
        if (!item) return null;
        Object.assign(item, update.$set || update);
        return item;
    });

    Mark.find = (filter) => makeQuery(() => store.marks.filter(m => matchesFilter(m, filter)).map(wrapDoc));
    Mark.findById = (id) => makeQuery(() => store.marks.find(m => String(m._id) === String(id)) || null);
    Mark.findOneAndUpdate = (filter, update) => makeQuery(() => {
        let item = store.marks.find(m => matchesFilter(m, filter));
        if (!item) {
            item = { _id: oid(), createdAt: new Date(), updatedAt: new Date(), ...update };
            store.marks.push(item);
        } else {
            Object.assign(item, update, { updatedAt: new Date() });
        }
        return item;
    });
    Mark.findByIdAndUpdate = (id, update) => makeQuery(() => {
        const item = store.marks.find(m => String(m._id) === String(id));
        if (!item) return null;
        Object.assign(item, update.$set || update);
        return wrapDoc(item);
    });
    Mark.findByIdAndDelete = (id) => makeQuery(() => {
        const idx = store.marks.findIndex(m => String(m._id) === String(id));
        if (idx === -1) return null;
        return store.marks.splice(idx, 1)[0];
    });

    Certificate.find = (filter) => makeQuery(() => store.certificates.filter(c => matchesFilter(c, filter)).map(wrapDoc));
    Certificate.findOne = (filter) => makeQuery(() => store.certificates.find(c => matchesFilter(c, filter)) || null);
    Certificate.findById = (id) => makeQuery(() => store.certificates.find(c => String(c._id) === String(id)) || null);
    Certificate.create = async (data) => {
        const doc = { _id: oid(), ...data };
        store.certificates.push(doc);
        return doc;
    };
    Certificate.findByIdAndUpdate = (id, update) => makeQuery(() => {
        const item = store.certificates.find(c => String(c._id) === String(id));
        if (!item) return null;
        Object.assign(item, update.$set || update);
        return item;
    });
    Certificate.findByIdAndDelete = (id) => makeQuery(() => {
        const idx = store.certificates.findIndex(c => String(c._id) === String(id));
        if (idx === -1) return null;
        return store.certificates.splice(idx, 1)[0];
    });

    Notice.find = (filter) => makeQuery(() => store.notices.filter(n => matchesFilter(n, filter)).map(wrapDoc));
    Notice.findOne = (filter) => makeQuery(() => store.notices.find(n => matchesFilter(n, filter)) || null);
    Notice.findById = (id) => makeQuery(() => {
        const item = store.notices.find(n => String(n._id) === String(id));
        return item ? wrapDoc(item) : null;
    });
    Notice.create = async (data) => {
        const doc = {
            _id: oid(),
            category: 'Announcement',
            targetAudience: 'All',
            branch: null,
            isPinned: false,
            expiresAt: null,
            attachmentUrl: '',
            readBy: [],
            isActive: true,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data
        };
        store.notices.push(doc);
        return wrapDoc(doc);
    };
    Notice.findByIdAndUpdate = (id, update) => makeQuery(() => {
        const item = store.notices.find(n => String(n._id) === String(id));
        if (!item) return null;
        Object.assign(item, update.$set || update, { updatedAt: new Date() });
        return wrapDoc(item);
    });
    Notice.updateMany = async (filter, update) => {
        let modifiedCount = 0;
        for (const item of store.notices) {
            if (matchesFilter(item, filter)) {
                if (update.$addToSet?.readBy !== undefined) {
                    item.readBy = Array.isArray(item.readBy) ? item.readBy : [];
                    if (!item.readBy.some(id => String(id) === String(update.$addToSet.readBy))) {
                        item.readBy.push(update.$addToSet.readBy);
                        modifiedCount++;
                    }
                } else if (update.$set) {
                    Object.assign(item, update.$set);
                    modifiedCount++;
                }
            }
        }
        return { modifiedCount };
    };

    Attendance.find = (filter) => makeQuery(() => store.attendance.filter(a => matchesFilter(a, filter)).map(wrapDoc));
    Attendance.findOne = (filter) => makeQuery(() => store.attendance.find(a => matchesFilter(a, filter)) || null);
    Attendance.create = async (data) => {
        const doc = { _id: oid(), createdAt: new Date(), ...data };
        store.attendance.push(doc);
        return doc;
    };
    Attendance.insertMany = async (docs) => {
        const created = [];
        for (const data of docs) {
            const doc = { _id: oid(), createdAt: new Date(), ...data };
            store.attendance.push(doc);
            created.push(doc);
        }
        return created;
    };
    Attendance.findOneAndUpdate = (filter, update) => makeQuery(() => {
        const item = store.attendance.find(a => matchesFilter(a, filter));
        if (!item) return null;
        Object.assign(item, update.$set || update);
        return wrapDoc(item);
    });
    Attendance.deleteMany = async (filter) => {
        const before = store.attendance.length;
        store.attendance = store.attendance.filter(a => !matchesFilter(a, filter));
        return { deletedCount: before - store.attendance.length };
    };
}

function request(port, method, reqPath, { body, headers = {}, cookies = {} } = {}) {
    return new Promise((resolve, reject) => {
        const reqHeaders = { ...headers };
        const cookieStr = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
        if (cookieStr) reqHeaders.Cookie = cookieStr;
        let payload = null;
        if (body !== undefined) {
            payload = Buffer.from(JSON.stringify(body));
            reqHeaders['Content-Type'] = 'application/json';
            reqHeaders['Content-Length'] = payload.length;
        }
        const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers: reqHeaders }, (res) => {
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => {
                const text = Buffer.concat(chunks).toString('utf8');
                let json = null;
                try { json = JSON.parse(text); } catch { /* binary/non-JSON */ }
                const nextCookies = { ...cookies };
                for (const sc of (res.headers['set-cookie'] || [])) {
                    const [kv] = sc.split(';');
                    const eq = kv.indexOf('=');
                    const name = kv.slice(0, eq).trim();
                    const val = kv.slice(eq + 1).trim();
                    if (!val) delete nextCookies[name];
                    else nextCookies[name] = val;
                }
                resolve({ status: res.statusCode, headers: res.headers, cookies: nextCookies, json, text, raw: Buffer.concat(chunks) });
            });
        });
        req.on('error', reject);
        if (payload) req.write(payload);
        req.end();
    });
}

async function loginAs(port, loginId) {
    authLimiter.resetKey('127.0.0.1');
    authLimiter.resetKey('::ffff:127.0.0.1');
    const csrf = await request(port, 'GET', '/api/auth/csrf-token');
    const res = await request(port, 'POST', '/api/auth/login', {
        body: { loginId, password: 'StrongPass#2026' },
        cookies: csrf.cookies,
        headers: { 'X-CSRF-Token': csrf.json.csrfToken }
    });
    return { cookies: res.cookies, csrfToken: res.json?.csrfToken || csrf.json.csrfToken };
}

test('Timetable, Online Quiz, Marks Sync, and Certificates End-to-End', async (t) => {
    installStubs();
    resetStore();
    const app = createApp();
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const { port } = server.address();
    t.after(() => server.close());

    const admin = await loginAs(port, 'admin@erp.local');
    const teacher1 = await loginAs(port, 'teacher1@erp.local');
    const teacher2 = await loginAs(port, 'teacher2@erp.local');
    const stu1 = await loginAs(port, 'stu1@erp.local');
    const stu2 = await loginAs(port, 'stu2@erp.local');
    const stuECE = await loginAs(port, 'stuece@erp.local');

    await t.test('Timetable: CRUD, teacher eligibility, overlap/conflict checks, and RBAC', async () => {
        // Teacher cannot create timetable
        const forbidden = await request(port, 'POST', '/api/timetable', {
            body: { branch: branchCSE, semester: 4, className: 'UG', section: 'A', academicYear: '2025/2026', subject: 'DBMS', teacher: teacher1Id, dayOfWeek: 'Monday', startTime: '09:00', endTime: '10:00', roomNumber: '101' },
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        });
        assert.equal(forbidden.status, 403);

        // Ineligible teacher (wrong branch) blocked
        const badTeacher = await request(port, 'POST', '/api/timetable', {
            body: { branch: branchCSE, semester: 4, className: 'UG', section: 'A', academicYear: '2025/2026', subject: 'DBMS', teacher: teacher2Id, dayOfWeek: 'Monday', startTime: '09:00', endTime: '10:00', roomNumber: '101' },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(badTeacher.status, 400);

        // Invalid time range blocked
        const badTime = await request(port, 'POST', '/api/timetable', {
            body: { branch: branchCSE, semester: 4, className: 'UG', section: 'A', academicYear: '2025/2026', subject: 'DBMS', teacher: teacher1Id, dayOfWeek: 'Monday', startTime: '11:00', endTime: '10:00', roomNumber: '101' },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(badTime.status, 400);

        // Valid creation
        const created = await request(port, 'POST', '/api/timetable', {
            body: { branch: branchCSE, semester: 4, className: 'UG', section: 'A', academicYear: '2025/2026', subject: 'DBMS', teacher: teacher1Id, dayOfWeek: 'Monday', startTime: '09:00', endTime: '10:00', roomNumber: 'B-101' },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(created.status, 201);
        const ttId = created.json.data._id;

        // Teacher overlap blocked (409)
        const overlapTeacher = await request(port, 'POST', '/api/timetable', {
            body: { branch: branchCSE, semester: 4, className: 'UG', section: 'B', academicYear: '2025/2026', subject: 'DBMS', teacher: teacher1Id, dayOfWeek: 'Monday', startTime: '09:30', endTime: '10:30', roomNumber: 'B-102' },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(overlapTeacher.status, 409);

        // Room overlap blocked (409)
        const overlapRoom = await request(port, 'POST', '/api/timetable', {
            body: { branch: branchECE, semester: 4, className: 'UG', section: 'A', academicYear: '2025/2026', subject: 'Circuits', teacher: teacher2Id, dayOfWeek: 'Monday', startTime: '09:30', endTime: '10:30', roomNumber: 'b-101' },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(overlapRoom.status, 409);

        // Teacher2 cannot read Teacher1 timetable entry (403)
        assert.equal((await request(port, 'GET', `/api/timetable/${ttId}`, { cookies: teacher2.cookies })).status, 403);

        // Teacher1 & Student1 /me work
        const tMe = await request(port, 'GET', '/api/timetable/me', { cookies: teacher1.cookies });
        assert.equal(tMe.status, 200);
        assert.equal(tMe.json.data.length, 1);

        const sMe = await request(port, 'GET', '/api/timetable/me', { cookies: stu1.cookies });
        assert.equal(sMe.status, 200);
        assert.equal(sMe.json.data.length, 1);

        // Update & verify student /me immediately sees updated startTime & room
        const upd = await request(port, 'PUT', `/api/timetable/${ttId}`, {
            body: { startTime: '09:30', endTime: '10:30', roomNumber: 'B-205' },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(upd.status, 200);
        assert.equal(upd.json.data.roomNumber, 'B-205');

        const sMeUpdated = await request(port, 'GET', '/api/timetable/me', { cookies: stu1.cookies });
        assert.equal(sMeUpdated.status, 200);
        assert.match(String(sMeUpdated.headers['cache-control'] || ''), /no-store/);
        assert.equal(sMeUpdated.json.data[0].startTime, '09:30');
        assert.equal(sMeUpdated.json.data[0].roomNumber, 'B-205');

        const del = await request(port, 'DELETE', `/api/timetable/${ttId}`, {
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(del.status, 200);

        // Bulk branch-wide break + branch class visible to registered students in branch
        const bulkLunch = await request(port, 'POST', '/api/timetable/bulk', {
            body: {
                branch: branchCSE,
                entryType: 'break',
                subject: 'LUNCH',
                days: ['Monday', 'Tuesday'],
                startTime: '12:30',
                endTime: '13:00'
            },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(bulkLunch.status, 201);
        assert.equal(bulkLunch.json.createdCount, 2);

        const stu1BranchTT = await request(port, 'GET', '/api/timetable/me', { cookies: stu1.cookies });
        assert.equal(stu1BranchTT.status, 200);
        assert.equal(stu1BranchTT.json.data.length, 2);

        // Different branch student still sees 0 CSE entries
        const stuEceTT = await request(port, 'GET', '/api/timetable/me', { cookies: stuECE.cookies });
        assert.equal(stuEceTT.status, 200);
        assert.equal(stuEceTT.json.data.length, 0);

        // Clean up bulk entries
        for (const entry of bulkLunch.json.data) {
            await request(port, 'DELETE', `/api/timetable/${entry._id}`, {
                cookies: admin.cookies,
                headers: { 'X-CSRF-Token': admin.csrfToken }
            });
        }
    });

    await t.test('Online Quiz: Create, Publish, No Answer Leak, Attempt, Auto-Submit, Duplicate Block & Marks Sync', async () => {
        const today = new Date();
        const yyyy = today.getUTCFullYear();
        const mm = String(today.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(today.getUTCDate()).padStart(2, '0');
        const todayStr = `${yyyy}-${mm}-${dd}`;
        const tomorrow = new Date(today.getTime() + 86400000).toISOString().slice(0, 10);

        // Wrong subject rejected
        const wrongSubj = await request(port, 'POST', '/api/quizzes', {
            body: { title: 'Bad Quiz', semester: 4, className: 'UG', section: 'A', subject: 'Circuits', totalMarks: 10, passMarks: 4, duration: 15, startDate: todayStr, endDate: tomorrow, startTime: '00:00' },
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        });
        assert.equal(wrongSubj.status, 403);

        // Create Draft quiz without className/section (branch + semester wide)
        const draftRes = await request(port, 'POST', '/api/quizzes', {
            body: {
                title: 'DBMS Quiz 1',
                semester: 4,
                subject: 'DBMS',
                totalMarks: 10,
                passMarks: 5,
                duration: 20,
                startDate: todayStr,
                endDate: tomorrow,
                startTime: '00:00',
                questions: [
                    { questionText: 'What is SQL?', options: ['Query Language', 'OS', 'Hardware', 'Router'], correctAnswer: 0, marks: 5 },
                    { questionText: 'Primary key is?', options: ['Null', 'Unique', 'Duplicate', 'None'], correctAnswer: 1, marks: 5 }
                ]
            },
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        });
        assert.equal(draftRes.status, 201);
        const quizId = draftRes.json.data._id;

        // Publish quiz
        const pubRes = await request(port, 'POST', `/api/quizzes/${quizId}/publish`, {
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        });
        assert.equal(pubRes.status, 200);

        // Published quiz cannot have questions modified
        const editPub = await request(port, 'PUT', `/api/quizzes/${quizId}`, {
            body: { title: 'Tampered' },
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        });
        assert.equal(editPub.status, 400);

        // Student from ECE cannot start CSE quiz (403)
        const eceStart = await request(port, 'POST', `/api/quizzes/${quizId}/start`, {
            cookies: stuECE.cookies,
            headers: { 'X-CSRF-Token': stuECE.csrfToken }
        });
        assert.equal(eceStart.status, 403);

        // Student 1 sees quiz under available (no correctAnswer leaked)
        const myQ = await request(port, 'GET', '/api/quizzes/student/my-quizzes', { cookies: stu1.cookies });
        assert.equal(myQ.status, 200);
        assert.equal(myQ.json.data.available.length, 1);

        // Student 1 starts quiz — verify correctAnswer is stripped from all questions
        const startRes = await request(port, 'POST', `/api/quizzes/${quizId}/start`, {
            cookies: stu1.cookies,
            headers: { 'X-CSRF-Token': stu1.csrfToken }
        });
        assert.equal(startRes.status, 201);
        const questions = startRes.json.data.quiz.questions;
        assert.equal(questions.length, 2);
        assert.equal(questions[0].correctAnswer, undefined);
        assert.equal(questions[1].correctAnswer, undefined);

        // Submit answers (both correct -> 10/10 Pass)
        const submitRes = await request(port, 'POST', `/api/quizzes/${quizId}/submit`, {
            body: {
                attemptId: startRes.json.data.attemptId,
                answers: [
                    { questionId: questions[0]._id, selectedOption: 0 },
                    { questionId: questions[1]._id, selectedOption: 1 }
                ]
            },
            cookies: stu1.cookies,
            headers: { 'X-CSRF-Token': stu1.csrfToken }
        });
        assert.equal(submitRes.status, 200);
        assert.equal(submitRes.json.data.obtainedMarks, 10);
        assert.equal(submitRes.json.data.result, 'Pass');

        // Duplicate submission & duplicate start blocked (400)
        const dupSubmit = await request(port, 'POST', `/api/quizzes/${quizId}/submit`, {
            body: { attemptId: startRes.json.data.attemptId, answers: [] },
            cookies: stu1.cookies,
            headers: { 'X-CSRF-Token': stu1.csrfToken }
        });
        assert.equal(dupSubmit.status, 400);

        const dupStart = await request(port, 'POST', `/api/quizzes/${quizId}/start`, {
            cookies: stu1.cookies,
            headers: { 'X-CSRF-Token': stu1.csrfToken }
        });
        assert.equal(dupStart.status, 400);

        // Verify Marks synced to Mark book and returned in /api/marks/me
        const myMarks = await request(port, 'GET', '/api/marks/me', { cookies: stu1.cookies });
        assert.equal(myMarks.status, 200);
        assert.equal(myMarks.json.data.length, 1);
        assert.equal(myMarks.json.data[0].examType, 'Quiz');
        assert.equal(myMarks.json.data[0].marks, 10);

        // Student 2 starts quiz & expires -> auto-submitted when submitted after expiry
        const start2 = await request(port, 'POST', `/api/quizzes/${quizId}/start`, {
            cookies: stu2.cookies,
            headers: { 'X-CSRF-Token': stu2.csrfToken }
        });
        assert.equal(start2.status, 201);
        // Simulate server timer expiration by setting expiresAt in past
        const att2 = store.attempts.find(a => String(a._id) === String(start2.json.data.attemptId));
        att2.expiresAt = new Date(Date.now() - 30000);
        const autoSub = await request(port, 'POST', `/api/quizzes/${quizId}/submit`, {
            body: { attemptId: att2._id, answers: [{ questionId: questions[0]._id, selectedOption: 0 }] },
            cookies: stu2.cookies,
            headers: { 'X-CSRF-Token': stu2.csrfToken }
        });
        assert.equal(autoSub.status, 200);
        assert.equal(autoSub.json.data.status, 'Auto Submitted');
        assert.equal(autoSub.json.data.obtainedMarks, 5);

        // Teacher results endpoint shows 2 submitted, 0 pending
        const resultsRes = await request(port, 'GET', `/api/quizzes/${quizId}/results`, { cookies: teacher1.cookies });
        assert.equal(resultsRes.status, 200);
        assert.equal(resultsRes.json.data.summary.submittedCount, 2);
        assert.equal(resultsRes.json.data.summary.pendingCount, 0);
    });

    await t.test('Certificates: Admin Issue, Student Own Access Only, Download & Revoke Protection', async () => {
        // Create temp safe upload file to verify download
        const uploadDir = path.join(__dirname, '..', 'uploads');
        fs.mkdirSync(uploadDir, { recursive: true });
        const uuidName = `${crypto.randomUUID()}.pdf`;
        const filePath = path.join(uploadDir, uuidName);
        fs.writeFileSync(filePath, Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'));

        try {
            // Non-admin blocked from issuing
            const stuIssue = await request(port, 'POST', '/api/certificates', {
                body: { studentId: stu1Id, certificateTitle: 'Fake', certificateNumber: 'FAKE-1', fileUrl: `/api/uploads/${uuidName}` },
                cookies: stu1.cookies,
                headers: { 'X-CSRF-Token': stu1.csrfToken }
            });
            assert.equal(stuIssue.status, 403);

            // Admin issues certificate to stu1
            const issued = await request(port, 'POST', '/api/certificates', {
                body: { studentId: stu1Id, certificateTitle: 'Merit Award', certificateType: 'Merit', certificateNumber: 'CERT-2026-01', fileUrl: `/api/uploads/${uuidName}` },
                cookies: admin.cookies,
                headers: { 'X-CSRF-Token': admin.csrfToken }
            });
            assert.equal(issued.status, 201);
            const certId = issued.json.data._id;

            // Student 1 sees it in /api/certificates/me and can download
            const s1Certs = await request(port, 'GET', '/api/certificates/me', { cookies: stu1.cookies });
            assert.equal(s1Certs.status, 200);
            assert.equal(s1Certs.json.data.length, 1);

            const s1Dl = await request(port, 'GET', `/api/certificates/${certId}/download`, { cookies: stu1.cookies });
            assert.equal(s1Dl.status, 200);
            assert.equal(s1Dl.headers['x-content-type-options'], 'nosniff');

            // Student 2 cannot download Student 1's certificate (403 IDOR check)
            const s2Dl = await request(port, 'GET', `/api/certificates/${certId}/download`, { cookies: stu2.cookies });
            assert.equal(s2Dl.status, 403);

            // Revoked certificate is hidden and download blocked
            const revoke = await request(port, 'PUT', `/api/certificates/${certId}`, {
                body: { status: 'Revoked' },
                cookies: admin.cookies,
                headers: { 'X-CSRF-Token': admin.csrfToken }
            });
            assert.equal(revoke.status, 200);

            const s1AfterRevoke = await request(port, 'GET', '/api/certificates/me', { cookies: stu1.cookies });
            assert.equal(s1AfterRevoke.json.data.length, 0);
            const s1DlAfterRevoke = await request(port, 'GET', `/api/certificates/${certId}/download`, { cookies: stu1.cookies });
            assert.equal(s1DlAfterRevoke.status, 403);
        } finally {
            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        }
    });

    await t.test('Change Password (Credentials tab): validates old password, strength, and updates session', async () => {
        // Wrong old password rejected (401)
        const badOld = await request(port, 'PUT', '/api/auth/change-password', {
            body: { oldPassword: 'WrongPassword!', newPassword: 'NewStrong#2026' },
            cookies: stu1.cookies,
            headers: { 'X-CSRF-Token': stu1.csrfToken }
        });
        assert.equal(badOld.status, 401);

        // Weak new password rejected (400)
        const weakNew = await request(port, 'PUT', '/api/auth/change-password', {
            body: { oldPassword: 'StrongPass#2026', newPassword: '123' },
            cookies: stu1.cookies,
            headers: { 'X-CSRF-Token': stu1.csrfToken }
        });
        assert.equal(weakNew.status, 400);

        // Valid password update succeeds (200) and keeps current session alive
        const goodChange = await request(port, 'PUT', '/api/auth/change-password', {
            body: { oldPassword: 'StrongPass#2026', newPassword: 'NewStrong#2026' },
            cookies: stu1.cookies,
            headers: { 'X-CSRF-Token': stu1.csrfToken }
        });
        assert.equal(goodChange.status, 200);

        // Note: in-memory stub stores plain/hashed; verify new password works via login
        const stu1Doc = store.users.find(u => String(u._id) === String(stu1UserId));
        stu1Doc.password = bcrypt.hashSync('NewStrong#2026', 10);
        const meStillWorks = await request(port, 'GET', '/api/auth/me', { cookies: goodChange.cookies });
        assert.equal(meStillWorks.status, 200);
    });

    await t.test('Admin Console Password Management: lists users safely, resets Admin/Teacher/Student passwords, revokes sessions', async () => {
        authLimiter.resetKey('127.0.0.1');
        authLimiter.resetKey('::ffff:127.0.0.1');

        // Non-admin blocked from listing users or resetting passwords
        const stuForbidden = await request(port, 'GET', '/api/admins/users', { cookies: stu2.cookies });
        assert.equal(stuForbidden.status, 403);
        const teaForbidden = await request(port, 'POST', `/api/admins/users/${stu2UserId}/reset-password`, {
            body: {},
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        });
        assert.equal(teaForbidden.status, 403);

        // Admin lists all users without exposing password hashes & includes passwordStatus/passwordChangedAt
        const usersRes = await request(port, 'GET', '/api/admins/users', { cookies: admin.cookies });
        assert.equal(usersRes.status, 200);
        assert.equal(usersRes.json.data.length, 6);
        for (const row of usersRes.json.data) {
            assert.equal(row.password, undefined);
            assert.equal(row.mfaSecret, undefined);
            assert.equal(row.passwordStatus, 'Password Set');
            assert.ok(row.passwordChangedAt);
        }

        // Create new Student, Teacher, and Admin -> verify bcrypt hashing & Temporary Password Active status
        const createStuRes = await request(port, 'POST', '/api/students', {
            body: { name: 'New Student', email: 'newstu@erp.local', rollNo: 'CSE99', branch: String(branchCSE), semester: 2 },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(createStuRes.status, 201);
        assert.ok(createStuRes.json.credentials.password.length >= 12);
        const newStuUser = store.users.find(u => u.loginId === 'newstu@erp.local');
        assert.ok(newStuUser.password.startsWith('$2'));
        assert.equal(newStuUser.mustChangePassword, false);

        const createTeaRes = await request(port, 'POST', '/api/teachers', {
            body: { name: 'New Teacher', email: 'newtea@erp.local', employeeId: 'EMP99', branch: String(branchCSE) },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(createTeaRes.status, 201);
        assert.ok(createTeaRes.json.credentials.password.length >= 12);
        const newTeaUser = store.users.find(u => u.loginId === 'newtea@erp.local');
        assert.ok(newTeaUser.password.startsWith('$2'));
        assert.equal(newTeaUser.mustChangePassword, false);

        const createAdmRes = await request(port, 'POST', '/api/admins', {
            body: { name: 'Second Admin', loginId: 'admin2@erp.local' },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(createAdmRes.status, 201);
        assert.ok(createAdmRes.json.credentials.password.length >= 12);
        const admin2UserId = createAdmRes.json.data._id;
        assert.equal(createAdmRes.json.data.passwordStatus, 'Password Set');

        // Snapshot unrelated user hash/tokenVersion to confirm resets do not alter unrelated accounts
        const unrelatedHashBefore = store.users.find(u => String(u._id) === String(stuECEUserId)).password;
        const unrelatedVerBefore = store.users.find(u => String(u._id) === String(stuECEUserId)).tokenVersion;

        // Invalid ObjectId rejected
        const badId = await request(port, 'POST', '/api/admins/users/not-an-id/reset-password', {
            body: {},
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(badId.status, 400);

        // Self-reset via Admin Console blocked (400) and Admin remains logged in
        const selfResetBlocked = await request(port, 'POST', `/api/admins/users/${adminUserId}/reset-password`, {
            body: {},
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(selfResetBlocked.status, 400);
        assert.equal((await request(port, 'GET', '/api/auth/me', { cookies: admin.cookies })).status, 200);

        // Reset Student password (auto-generated) + verify Admin stays logged in & student's old session revoked
        const prevStuTokenVer = store.users.find(u => String(u._id) === String(stu2UserId)).tokenVersion;
        const resetStu = await request(port, 'POST', `/api/admins/users/${stu2UserId}/reset-password`, {
            body: {},
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(resetStu.status, 200);
        assert.equal(resetStu.json.credentials.role, 'student');
        assert.ok(resetStu.json.credentials.password.length >= 12);
        const stu2Doc = store.users.find(u => String(u._id) === String(stu2UserId));
        assert.equal(stu2Doc.tokenVersion, prevStuTokenVer + 1);
        assert.ok(stu2Doc.password.startsWith('$2'));
        // Admin still logged in (refresh & me both work)
        assert.equal((await request(port, 'GET', '/api/auth/me', { cookies: admin.cookies })).status, 200);
        // Student's old session revoked
        assert.equal((await request(port, 'GET', '/api/auth/me', { cookies: stu2.cookies })).status, 401);

        // Verify student logs in directly with reset password without forced password-change gate
        const csrfStu = await request(port, 'GET', '/api/auth/csrf-token');
        const stuNewLogin = await request(port, 'POST', '/api/auth/login', {
            body: { loginId: 'stu2@erp.local', password: resetStu.json.credentials.password },
            cookies: csrfStu.cookies,
            headers: { 'X-CSRF-Token': csrfStu.json.csrfToken }
        });
        assert.equal(stuNewLogin.status, 200);
        assert.equal(stuNewLogin.json.user.mustChangePassword, false);
        assert.equal((await request(port, 'GET', '/api/students/me', { cookies: stuNewLogin.cookies })).status, 200);

        const stuChanged = await request(port, 'PUT', '/api/auth/change-password', {
            body: { oldPassword: resetStu.json.credentials.password, newPassword: 'StuPersonal#2026' },
            cookies: stuNewLogin.cookies,
            headers: { 'X-CSRF-Token': stuNewLogin.json.csrfToken }
        });
        assert.equal(stuChanged.status, 200);
        assert.equal(stuChanged.json.user.mustChangePassword, false);
        assert.equal((await request(port, 'GET', '/api/students/me', { cookies: stuChanged.cookies })).status, 200);

        // Logout student, verify login works with new password & old temp password is rejected (401)
        await request(port, 'POST', '/api/auth/logout', {
            cookies: stuChanged.cookies,
            headers: { 'X-CSRF-Token': stuChanged.json.csrfToken }
        });
        const csrfStu2 = await request(port, 'GET', '/api/auth/csrf-token');
        assert.equal((await request(port, 'POST', '/api/auth/login', {
            body: { loginId: 'stu2@erp.local', password: resetStu.json.credentials.password },
            cookies: csrfStu2.cookies,
            headers: { 'X-CSRF-Token': csrfStu2.json.csrfToken }
        })).status, 401);
        const stuFinalLogin = await request(port, 'POST', '/api/auth/login', {
            body: { loginId: 'stu2@erp.local', password: 'StuPersonal#2026' },
            cookies: csrfStu2.cookies,
            headers: { 'X-CSRF-Token': csrfStu2.json.csrfToken }
        });
        assert.equal(stuFinalLogin.status, 200);
        assert.equal(stuFinalLogin.json.user.mustChangePassword, false);

        // Reset Teacher password (weak password rejected 400, strong temporary password succeeds 200)
        const weakReset = await request(port, 'POST', `/api/admins/users/${teacher2UserId}/reset-password`, {
            body: { password: 'weak' },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(weakReset.status, 400);

        const resetTea = await request(port, 'POST', `/api/admins/users/${teacher2UserId}/reset-password`, {
            body: { password: 'TeacherReset#2026' },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(resetTea.status, 200);
        assert.equal(resetTea.json.credentials.password, 'TeacherReset#2026');
        assert.equal(resetTea.json.mustChangePassword, false);
        assert.equal((await request(port, 'GET', '/api/auth/me', { cookies: teacher2.cookies })).status, 401);
        // Admin still logged in
        assert.equal((await request(port, 'GET', '/api/auth/me', { cookies: admin.cookies })).status, 200);

        const csrfTea = await request(port, 'GET', '/api/auth/csrf-token');
        const teaNewLogin = await request(port, 'POST', '/api/auth/login', {
            body: { loginId: 'teacher2@erp.local', password: 'TeacherReset#2026' },
            cookies: csrfTea.cookies,
            headers: { 'X-CSRF-Token': csrfTea.json.csrfToken }
        });
        assert.equal(teaNewLogin.status, 200);
        assert.equal(teaNewLogin.json.user.mustChangePassword, false);
        assert.equal((await request(port, 'GET', '/api/teachers/me', { cookies: teaNewLogin.cookies })).status, 200);

        const teaChanged = await request(port, 'PUT', '/api/auth/change-password', {
            body: { oldPassword: 'TeacherReset#2026', newPassword: 'TeaPersonal#2026' },
            cookies: teaNewLogin.cookies,
            headers: { 'X-CSRF-Token': teaNewLogin.json.csrfToken }
        });
        assert.equal(teaChanged.status, 200);
        assert.equal((await request(port, 'GET', '/api/teachers/me', { cookies: teaChanged.cookies })).status, 200);

        // Reset second Admin password -> Admin1 stays logged in, Admin2 logs in directly
        const resetAdm2 = await request(port, 'POST', `/api/admins/users/${admin2UserId}/reset-password`, {
            body: {},
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(resetAdm2.status, 200);
        assert.equal(resetAdm2.json.credentials.role, 'admin');
        assert.equal(resetAdm2.json.mustChangePassword, false);
        assert.equal((await request(port, 'GET', '/api/auth/me', { cookies: admin.cookies })).status, 200);

        const csrfAdm2 = await request(port, 'GET', '/api/auth/csrf-token');
        const adm2NewLogin = await request(port, 'POST', '/api/auth/login', {
            body: { loginId: 'admin2@erp.local', password: resetAdm2.json.credentials.password },
            cookies: csrfAdm2.cookies,
            headers: { 'X-CSRF-Token': csrfAdm2.json.csrfToken }
        });
        assert.equal(adm2NewLogin.status, 200);
        assert.equal(adm2NewLogin.json.user.mustChangePassword, false);
        assert.equal((await request(port, 'GET', '/api/admins', { cookies: adm2NewLogin.cookies })).status, 200);

        const adm2Changed = await request(port, 'PUT', '/api/auth/change-password', {
            body: { oldPassword: resetAdm2.json.credentials.password, newPassword: 'AdminPersonal#2026' },
            cookies: adm2NewLogin.cookies,
            headers: { 'X-CSRF-Token': adm2NewLogin.json.csrfToken }
        });
        assert.equal(adm2Changed.status, 200);
        assert.equal(adm2Changed.json.user.mustChangePassword, false);

        authLimiter.resetKey('127.0.0.1');
        authLimiter.resetKey('::ffff:127.0.0.1');

        // Non-admin blocked from direct admin password change (403)
        assert.equal((await request(port, 'PUT', '/api/admins/me/password', {
            body: { newPassword: 'StudentTry#2026' },
            cookies: stuFinalLogin.cookies,
            headers: { 'X-CSRF-Token': stuFinalLogin.json.csrfToken }
        })).status, 403);

        // Admin direct password change without oldPassword rejects weak (400) and succeeds strong (200)
        assert.equal((await request(port, 'PUT', '/api/admins/me/password', {
            body: { newPassword: 'weak' },
            cookies: adm2Changed.cookies,
            headers: { 'X-CSRF-Token': adm2Changed.json.csrfToken }
        })).status, 400);

        const adm2Direct = await request(port, 'PUT', '/api/admins/me/password', {
            body: { newPassword: 'AdminDirect#2026' },
            cookies: adm2Changed.cookies,
            headers: { 'X-CSRF-Token': adm2Changed.json.csrfToken }
        });
        assert.equal(adm2Direct.status, 200);
        assert.equal(adm2Direct.json.user.mustChangePassword, false);
        assert.equal((await request(port, 'GET', '/api/auth/me', { cookies: adm2Direct.cookies })).status, 200);

        const csrfAdm2Direct = await request(port, 'GET', '/api/auth/csrf-token');
        assert.equal((await request(port, 'POST', '/api/auth/login', {
            body: { loginId: 'admin2@erp.local', password: 'AdminDirect#2026' },
            cookies: csrfAdm2Direct.cookies,
            headers: { 'X-CSRF-Token': csrfAdm2Direct.json.csrfToken }
        })).status, 200);

        // Unrelated student account remained untouched
        const unrelatedAfter = store.users.find(u => String(u._id) === String(stuECEUserId));
        assert.equal(unrelatedAfter.password, unrelatedHashBefore);
        assert.equal(unrelatedAfter.tokenVersion, unrelatedVerBefore);

        const adminList = await request(port, 'GET', '/api/admins', { cookies: admin.cookies });
        assert.equal(adminList.status, 200);
        for (const aRow of adminList.json.data) {
            assert.equal(aRow.password, undefined);
            assert.equal(aRow.adminPasswordEncrypted, undefined);
            assert.equal(aRow.passwordStatus, 'Password Set');
        }

        // Recoverable password retrieval endpoint is permanently removed (404)
        assert.equal((await request(port, 'GET', `/api/admins/${adminUserId}/password`, { cookies: admin.cookies })).status, 404);

        // Delete User from Admin Console: self-delete blocked (400), student deletion succeeds (200)
        const freshCsrf = admin.csrfToken;
        const selfDel = await request(port, 'DELETE', `/api/admins/users/${adminUserId}`, {
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': freshCsrf }
        });
        assert.equal(selfDel.status, 400);

        const delStu = await request(port, 'DELETE', `/api/admins/users/${stu2UserId}`, {
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': freshCsrf }
        });
        assert.equal(delStu.status, 200);
        assert.equal(store.users.some(u => String(u._id) === String(stu2UserId)), false);
        assert.equal(store.students.find(s => String(s._id) === String(stu2Id)).isActive, false);
    });

    await t.test('Notice Board: Admin CRUD, Role/Branch Visibility, RBAC Lock, and Unread Tracking', async () => {
        resetStore();
        authLimiter.resetKey('127.0.0.1');
        authLimiter.resetKey('::ffff:127.0.0.1');

        const admin = await loginAs(port, 'admin@erp.local');
        const teacher1 = await loginAs(port, 'teacher1@erp.local');
        const stu1 = await loginAs(port, 'stu1@erp.local');
        const stuEce = await loginAs(port, 'stuece@erp.local');

        // Teacher & Student blocked from creating notices
        assert.equal((await request(port, 'POST', '/api/notices', {
            body: { title: 'Unauthorized', content: 'Test' },
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        })).status, 403);
        assert.equal((await request(port, 'POST', '/api/notices', {
            body: { title: 'Unauthorized', content: 'Test' },
            cookies: stu1.cookies,
            headers: { 'X-CSRF-Token': stu1.csrfToken }
        })).status, 403);

        // Admin publishes global notice, CSE student notice, and Teachers-only notice
        const nAll = await request(port, 'POST', '/api/notices', {
            body: { title: 'Annual Convocation', content: 'All students and faculty invited.', category: 'Event', targetAudience: 'All', isPinned: true },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(nAll.status, 201);

        const nCseStu = await request(port, 'POST', '/api/notices', {
            body: { title: 'CSE Lab Exam', content: 'Report at 9 AM.', category: 'Exam', targetAudience: 'Students', branch: String(branchCSE) },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(nCseStu.status, 201);

        const nTeachers = await request(port, 'POST', '/api/notices', {
            body: { title: 'Faculty Meeting', content: 'Room 101 at 4 PM.', category: 'Urgent', targetAudience: 'Teachers' },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(nTeachers.status, 201);

        // Unread counts before reading
        const stu1Unread = await request(port, 'GET', '/api/notices/unread-count', { cookies: stu1.cookies });
        assert.equal(stu1Unread.status, 200);
        assert.equal(stu1Unread.json.unreadCount, 2);

        const stuEceUnread = await request(port, 'GET', '/api/notices/unread-count', { cookies: stuEce.cookies });
        assert.equal(stuEceUnread.status, 200);
        assert.equal(stuEceUnread.json.unreadCount, 1);

        const teacherUnread = await request(port, 'GET', '/api/notices/unread-count', { cookies: teacher1.cookies });
        assert.equal(teacherUnread.status, 200);
        assert.equal(teacherUnread.json.unreadCount, 2);

        // Student cannot read Teachers-only or another branch notice directly (403); readBy array never leaked
        assert.equal((await request(port, 'GET', `/api/notices/${nTeachers.json.data._id}`, { cookies: stu1.cookies })).status, 403);
        assert.equal((await request(port, 'GET', `/api/notices/${nCseStu.json.data._id}`, { cookies: stuEce.cookies })).status, 403);

        const stuList = await request(port, 'GET', '/api/notices', { cookies: stu1.cookies });
        assert.equal(stuList.status, 200);
        assert.equal(stuList.json.data.length, 2);
        assert.equal(stuList.json.data[0].readBy, undefined);
        assert.equal(stuList.json.data[0].isUnread, true);

        // Marking notices read clears unreadCount for stu1 without clearing for stuEce
        const markRead = await request(port, 'POST', '/api/notices/mark-read', {
            cookies: stu1.cookies,
            headers: { 'X-CSRF-Token': stu1.csrfToken }
        });
        assert.equal(markRead.status, 200);
        assert.equal((await request(port, 'GET', '/api/notices/unread-count', { cookies: stu1.cookies })).json.unreadCount, 0);
        assert.equal((await request(port, 'GET', '/api/notices/unread-count', { cookies: stuEce.cookies })).json.unreadCount, 1);

        // Teacher/Student blocked from modifying or deleting notices (403)
        assert.equal((await request(port, 'PUT', `/api/notices/${nAll.json.data._id}`, {
            body: { title: 'Hacked' },
            cookies: stu1.cookies,
            headers: { 'X-CSRF-Token': stu1.csrfToken }
        })).status, 403);
        assert.equal((await request(port, 'DELETE', `/api/notices/${nAll.json.data._id}`, {
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        })).status, 403);

        // Admin edits and deletes notice
        const edited = await request(port, 'PUT', `/api/notices/${nAll.json.data._id}`, {
            body: { title: 'Annual Convocation 2026' },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(edited.status, 200);
        assert.equal(edited.json.data.title, 'Annual Convocation 2026');

        const deleted = await request(port, 'DELETE', `/api/notices/${nAll.json.data._id}`, {
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(deleted.status, 200);
        assert.equal((await request(port, 'GET', `/api/notices/${nAll.json.data._id}`, { cookies: admin.cookies })).status, 404);
    });

    await t.test('Timetable-Based Teacher Class Cards, Ownership, Attendance Submission & History', async () => {
        resetStore();
        authLimiter.resetKey('127.0.0.1');
        authLimiter.resetKey('::ffff:127.0.0.1');

        // Verify Asia/Kolkata status engine across all 5 states + midnight crossing
        assert.equal(computeClassStatus({ startTime: '10:00', endTime: '11:00', nowMinutes: 9 * 60, isSubmitted: false }), 'Upcoming');
        assert.equal(computeClassStatus({ startTime: '10:00', endTime: '11:00', nowMinutes: 10 * 60 + 30, isSubmitted: false }), 'Ongoing');
        assert.equal(computeClassStatus({ startTime: '10:00', endTime: '11:00', nowMinutes: 11 * 60 + 5, isSubmitted: false }), 'Attendance Pending');
        assert.equal(computeClassStatus({ startTime: '10:00', endTime: '11:00', nowMinutes: 10 * 60 + 30, isSubmitted: true }), 'Attendance Submitted');
        assert.equal(computeClassStatus({ startTime: '10:00', endTime: '11:00', nowMinutes: 11 * 60 + 5, isSubmitted: true }), 'Completed');
        assert.equal(computeClassStatus({ startTime: '23:00', endTime: '01:00', nowMinutes: 23 * 60 + 30, isSubmitted: false }), 'Ongoing');

        const admin = await loginAs(port, 'admin@erp.local');
        const teacher1 = await loginAs(port, 'teacher1@erp.local');
        const teacher2 = await loginAs(port, 'teacher2@erp.local');
        const stu1 = await loginAs(port, 'stu1@erp.local');

        const kolkataNow = getKolkataNow();
        const activeDay = kolkataNow.weekday === 'Sunday' ? 'Monday' : kolkataNow.weekday;
        const otherDay = activeDay === 'Monday' ? 'Tuesday' : 'Monday';

        // Admin creates today's class and another day's future class for teacher1 (CSE Sem 4)
        const createTodayTt = await request(port, 'POST', '/api/timetable', {
            body: {
                branch: String(branchCSE),
                semester: 4,
                className: 'UG',
                section: 'A',
                academicYear: '2025/2026',
                subject: 'DBMS',
                teacher: String(teacher1Id),
                dayOfWeek: activeDay,
                startTime: '00:00',
                endTime: '23:59',
                roomNumber: 'Room-301'
            },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(createTodayTt.status, 201);
        const ttId = createTodayTt.json.data._id;

        const createFutureTt = await request(port, 'POST', '/api/timetable', {
            body: {
                branch: String(branchCSE),
                semester: 4,
                className: 'UG',
                section: 'A',
                academicYear: '2025/2026',
                subject: 'DBMS',
                teacher: String(teacher1Id),
                dayOfWeek: otherDay,
                startTime: '09:00',
                endTime: '10:00',
                roomNumber: 'Room-301'
            },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(createFutureTt.status, 201);

        // Student role blocked (403) and teacher2 sees none of teacher1's classes
        assert.equal((await request(port, 'GET', '/api/attendance/teacher/classes', { cookies: stu1.cookies })).status, 403);
        const t2Classes = await request(port, 'GET', '/api/attendance/teacher/classes', { cookies: teacher2.cookies });
        assert.equal(t2Classes.status, 200);
        assert.equal(t2Classes.json.data.activeClasses.length, 0);

        // teacher2 blocked from opening or submitting teacher1's timetable class (403)
        assert.equal((await request(port, 'GET', `/api/attendance/teacher/classes/${ttId}/students`, { cookies: teacher2.cookies })).status, 403);
        assert.equal((await request(port, 'POST', `/api/attendance/teacher/classes/${ttId}/submit`, {
            body: { records: [{ studentId: String(stu1Id), status: 'Present' }] },
            cookies: teacher2.cookies,
            headers: { 'X-CSRF-Token': teacher2.csrfToken }
        })).status, 403);

        if (kolkataNow.weekday !== 'Sunday') {
            // teacher1 sees today's Ongoing class card & otherDay in upcomingWeekClasses
            const t1Classes = await request(port, 'GET', '/api/attendance/teacher/classes', { cookies: teacher1.cookies });
            assert.equal(t1Classes.status, 200);
            assert.equal(t1Classes.json.data.timezone, 'Asia/Kolkata');
            assert.equal(t1Classes.json.data.activeClasses.length, 1);
            assert.equal(t1Classes.json.data.activeClasses[0].status, 'Ongoing');
            assert.equal(t1Classes.json.data.activeClasses[0].totalStudents, 2);
            assert.equal(t1Classes.json.data.upcomingWeekClasses.length, 1);

            // Opening class card returns strictly CSE Sem 4 students (never ECE student)
            const rosterRes = await request(port, 'GET', `/api/attendance/teacher/classes/${ttId}/students`, { cookies: teacher1.cookies });
            assert.equal(rosterRes.status, 200);
            assert.equal(rosterRes.json.data.students.length, 2);
            assert.equal(rosterRes.json.data.students.some(s => String(s._id) === String(stuECEId)), false);

            // Submitting with missing student or foreign student rejected (400 / 403)
            const missingRes = await request(port, 'POST', `/api/attendance/teacher/classes/${ttId}/submit`, {
                body: { records: [{ studentId: String(stu1Id), status: 'Present' }] },
                cookies: teacher1.cookies,
                headers: { 'X-CSRF-Token': teacher1.csrfToken }
            });
            assert.equal(missingRes.status, 400);

            const foreignRes = await request(port, 'POST', `/api/attendance/teacher/classes/${ttId}/submit`, {
                body: { records: [{ studentId: String(stuECEId), status: 'Present' }, { studentId: String(stu1Id), status: 'Present' }] },
                cookies: teacher1.cookies,
                headers: { 'X-CSRF-Token': teacher1.csrfToken }
            });
            assert.equal(foreignRes.status, 403);

            // Valid attendance submission succeeds (201)
            const submitRes = await request(port, 'POST', `/api/attendance/teacher/classes/${ttId}/submit`, {
                body: {
                    records: [
                        { studentId: String(stu1Id), status: 'Present' },
                        { studentId: String(stu2Id), status: 'Late' }
                    ]
                },
                cookies: teacher1.cookies,
                headers: { 'X-CSRF-Token': teacher1.csrfToken }
            });
            assert.equal(submitRes.status, 201);
            assert.equal(submitRes.json.data.summary.total, 2);
            assert.equal(submitRes.json.data.summary.present, 1);
            assert.equal(submitRes.json.data.summary.late, 1);

            // Duplicate submission blocked (409)
            const dupRes = await request(port, 'POST', `/api/attendance/teacher/classes/${ttId}/submit`, {
                body: {
                    records: [
                        { studentId: String(stu1Id), status: 'Present' },
                        { studentId: String(stu2Id), status: 'Absent' }
                    ]
                },
                cookies: teacher1.cookies,
                headers: { 'X-CSRF-Token': teacher1.csrfToken }
            });
            assert.equal(dupRes.status, 409);

            // Refresh check: submitted class removed from activeClasses, moved to submittedToday, future week remains visible
            const afterClasses = await request(port, 'GET', '/api/attendance/teacher/classes', { cookies: teacher1.cookies });
            assert.equal(afterClasses.json.data.activeClasses.length, 0);
            assert.equal(afterClasses.json.data.submittedToday.length, 1);
            assert.equal(afterClasses.json.data.upcomingWeekClasses.length, 1);

            // Attendance History returns session summary + student-wise rows + canEdit (within 24h)
            const histRes = await request(port, 'GET', '/api/attendance/teacher/history', { cookies: teacher1.cookies });
            assert.equal(histRes.status, 200);
            assert.equal(histRes.json.data.length, 1);
            assert.equal(histRes.json.data[0].subject, 'DBMS');
            assert.equal(histRes.json.data[0].presentCount, 1);
            assert.equal(histRes.json.data[0].lateCount, 1);
            assert.equal(histRes.json.data[0].canEdit, true);
            assert.equal(histRes.json.data[0].students.length, 2);

            // Modify attendance within 24 hours succeeds (200)
            const editWithin24h = await request(port, 'PUT', '/api/attendance/session', {
                body: {
                    timetableId: ttId,
                    branchId: String(branchCSE),
                    subject: 'DBMS',
                    date: histRes.json.data[0].isoDate,
                    records: [
                        { studentId: String(stu1Id), status: 'Present' },
                        { studentId: String(stu2Id), status: 'Present' }
                    ]
                },
                cookies: teacher1.cookies,
                headers: { 'X-CSRF-Token': teacher1.csrfToken }
            });
            assert.equal(editWithin24h.status, 200);

            const histAfterEdit = await request(port, 'GET', '/api/attendance/teacher/history', { cookies: teacher1.cookies });
            assert.equal(histAfterEdit.json.data[0].presentCount, 2);
            assert.equal(histAfterEdit.json.data[0].lateCount, 0);

            // Simulate > 24 hours elapsed -> canEdit becomes false & PUT /api/attendance/session blocked (403)
            const expiredTime = new Date(Date.now() - 25 * 60 * 60 * 1000);
            for (const rec of store.attendance) rec.createdAt = expiredTime;

            const histExpired = await request(port, 'GET', '/api/attendance/teacher/history', { cookies: teacher1.cookies });
            assert.equal(histExpired.json.data[0].canEdit, false);

            const editExpired = await request(port, 'PUT', '/api/attendance/session', {
                body: {
                    timetableId: ttId,
                    branchId: String(branchCSE),
                    subject: 'DBMS',
                    date: histRes.json.data[0].isoDate,
                    records: [
                        { studentId: String(stu1Id), status: 'Absent' },
                        { studentId: String(stu2Id), status: 'Absent' }
                    ]
                },
                cookies: teacher1.cookies,
                headers: { 'X-CSRF-Token': teacher1.csrfToken }
            });
            assert.equal(editExpired.status, 403);
        } else {
            // Sunday fallback: verify trying to submit Monday's class on Sunday fails (400)
            const wrongDayRes = await request(port, 'POST', `/api/attendance/teacher/classes/${ttId}/submit`, {
                body: { records: [{ studentId: String(stu1Id), status: 'Present' }, { studentId: String(stu2Id), status: 'Present' }] },
                cookies: teacher1.cookies,
                headers: { 'X-CSRF-Token': teacher1.csrfToken }
            });
            assert.equal(wrongDayRes.status, 400);
        }
    });

    await t.test('Marks Tab: Bulk Entry, Branch Ownership, Edit, Delete & Validation', async () => {
        resetStore();
        authLimiter.resetKey('127.0.0.1');
        authLimiter.resetKey('::ffff:127.0.0.1');

        const teacher1 = await loginAs(port, 'teacher1@erp.local');
        const teacher2 = await loginAs(port, 'teacher2@erp.local');
        const stu1 = await loginAs(port, 'stu1@erp.local');

        // Student cannot record or modify marks (403)
        assert.equal((await request(port, 'POST', '/api/marks/bulk', {
            body: { records: [{ studentId: String(stu1Id), marks: 80 }], subject: 'DBMS', examType: 'Mid-Term', maxMarks: 100 },
            cookies: stu1.cookies,
            headers: { 'X-CSRF-Token': stu1.csrfToken }
        })).status, 403);

        // Teacher1 records bulk marks for CSE students
        const bulkRes = await request(port, 'POST', '/api/marks/bulk', {
            body: {
                records: [
                    { studentId: String(stu1Id), marks: 78, remarks: 'Good' },
                    { studentId: String(stu2Id), marks: 85, remarks: 'Very good' }
                ],
                subject: 'DBMS',
                examType: 'Mid-Term',
                maxMarks: 100,
                date: '2026-12-26'
            },
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        });
        assert.equal(bulkRes.status, 200);
        const markId = bulkRes.json.data[0]._id;
        const secondMarkId = bulkRes.json.data[1]._id;

        // Fresh mark (< 24h) shows canEdit: true for teacher1
        const branchListRes = await request(port, 'GET', `/api/marks/branch/${branchCSE}`, { cookies: teacher1.cookies });
        assert.equal(branchListRes.status, 200);
        assert.equal(branchListRes.json.data.every(m => m.canEdit === true), true);

        // Cross-branch teacher2 blocked from editing or deleting CSE mark (403)
        assert.equal((await request(port, 'PUT', `/api/marks/${markId}`, {
            body: { marks: 50 },
            cookies: teacher2.cookies,
            headers: { 'X-CSRF-Token': teacher2.csrfToken }
        })).status, 403);
        assert.equal((await request(port, 'DELETE', `/api/marks/${markId}`, {
            cookies: teacher2.cookies,
            headers: { 'X-CSRF-Token': teacher2.csrfToken }
        })).status, 403);

        // Out-of-range mark update rejected (400)
        assert.equal((await request(port, 'PUT', `/api/marks/${markId}`, {
            body: { marks: 120, maxMarks: 100 },
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        })).status, 400);

        // Valid mark update within 24h succeeds (200)
        const updRes = await request(port, 'PUT', `/api/marks/${markId}`, {
            body: { marks: 88, remarks: 'Updated after review' },
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        });
        assert.equal(updRes.status, 200);
        assert.equal(updRes.json.data.marks, 88);

        // Valid mark delete within 24h succeeds (200)
        const delRes = await request(port, 'DELETE', `/api/marks/${markId}`, {
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        });
        assert.equal(delRes.status, 200);
        assert.equal(store.marks.some(m => String(m._id) === String(markId)), false);

        // Simulate > 24 hours elapsed on remaining mark -> canEdit false, teacher PUT/DELETE 403, admin PUT 200
        const remaining = store.marks.find(m => String(m._id) === String(secondMarkId));
        remaining.createdAt = new Date(Date.now() - 25 * 60 * 60 * 1000);

        const expiredListRes = await request(port, 'GET', `/api/marks/branch/${branchCSE}`, { cookies: teacher1.cookies });
        assert.equal(expiredListRes.status, 200);
        assert.equal(expiredListRes.json.data.find(m => String(m._id) === String(secondMarkId)).canEdit, false);

        assert.equal((await request(port, 'PUT', `/api/marks/${secondMarkId}`, {
            body: { marks: 90 },
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        })).status, 403);
        assert.equal((await request(port, 'DELETE', `/api/marks/${secondMarkId}`, {
            cookies: teacher1.cookies,
            headers: { 'X-CSRF-Token': teacher1.csrfToken }
        })).status, 403);

        const admin = await loginAs(port, 'admin@erp.local');
        const adminEditRes = await request(port, 'PUT', `/api/marks/${secondMarkId}`, {
            body: { marks: 92 },
            cookies: admin.cookies,
            headers: { 'X-CSRF-Token': admin.csrfToken }
        });
        assert.equal(adminEditRes.status, 200);
        assert.equal(adminEditRes.json.data.marks, 92);
    });
});
