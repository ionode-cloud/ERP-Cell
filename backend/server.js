require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const hpp = require('hpp');
const connectDB = require('./config/db');
const {
    rejectUnsupportedMethods,
    sanitizeInputs,
    csrfProtection,
    apiLimiter
} = require('./middleware/securityMiddleware');
const { redactSensitive } = require('./utils/security');

// Import Routes
const authRoutes = require('./routes/authRoutes');
const studentRoutes = require('./routes/studentRoutes');
const teacherRoutes = require('./routes/teacherRoutes');
const branchRoutes = require('./routes/branchRoutes');
const feeRoutes = require('./routes/feeRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const markRoutes = require('./routes/markRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const adminRoutes = require('./routes/adminRoutes');
const timetableRoutes = require('./routes/timetableRoutes');
const quizRoutes = require('./routes/quizRoutes');
const certificateRoutes = require('./routes/certificateRoutes');
const noticeRoutes = require('./routes/noticeRoutes');

function validateEnv() {
    if (!process.env.MONGODB_URI) {
        console.error('FATAL: MONGODB_URI environment variable is required.');
        process.exit(1);
    }
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
        console.error('FATAL: JWT_SECRET must be set and at least 32 characters long.');
        process.exit(1);
    }
}

function getAllowedOrigins() {
    const defaults = process.env.NODE_ENV === 'production'
        ? ['https://erp-cell.ionode.cloud']
        : ['https://erp-cell.ionode.cloud', 'http://localhost:5173', 'http://127.0.0.1:5173'];

    const extra = (process.env.CORS_ORIGINS || '')
        .split(',')
        .map(s => s.trim().replace(/\/+$/, ''))
        .filter(Boolean);

    return new Set([...defaults, ...extra]);
}

function createApp() {
    const app = express();
    const isProd = process.env.NODE_ENV === 'production';
    const allowedOrigins = getAllowedOrigins();

    app.disable('x-powered-by');
    app.set('trust proxy', 1);

    // Reject unnecessary HTTP methods (TRACE, TRACK, etc.)
    app.use(rejectUnsupportedMethods);

    // Security headers via Helmet
    app.use(helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'", "'unsafe-inline'"],
                imgSrc: ["'self'", 'data:', 'https:'],
                connectSrc: ["'self'", ...allowedOrigins],
                frameAncestors: ["'none'"],
                objectSrc: ["'none'"],
                baseUri: ["'self'"]
            }
        },
        frameguard: { action: 'deny' },
        referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
        hsts: isProd ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false
    }));

    // Strict CORS allowlist
    const corsOptions = {
        origin: (origin, callback) => {
            if (!origin || allowedOrigins.has(origin)) {
                return callback(null, true);
            }
            const err = new Error('Origin not allowed by CORS');
            err.statusCode = 403;
            return callback(err);
        },
        credentials: true,
        methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
        optionsSuccessStatus: 200,
        maxAge: 600
    };
    app.use(cors(corsOptions));
    app.options('*', cors(corsOptions));

    // Cookies & bounded body parsers
    app.use(cookieParser());
    app.use(express.json({ limit: '100kb' }));
    app.use(express.urlencoded({ extended: false, limit: '100kb' }));

    // Prevent HTTP Parameter Pollution & NoSQL operator injection
    app.use(hpp());
    app.use(sanitizeInputs);

    // API rate limiting and CSRF protection for state-changing requests
    app.use('/api', apiLimiter);
    app.use('/api', csrfProtection);

    // Routes
    app.use('/api/auth', authRoutes);
    app.use('/api/students', studentRoutes);
    app.use('/api/teachers', teacherRoutes);
    app.use('/api/branches', branchRoutes);
    app.use('/api/fees', feeRoutes);
    app.use('/api/attendance', attendanceRoutes);
    app.use('/api/marks', markRoutes);
    app.use('/api/uploads', uploadRoutes);
    app.use('/api/admins', adminRoutes);
    app.use('/api/timetable', timetableRoutes);
    app.use('/api/quizzes', quizRoutes);
    app.use('/api/certificates', certificateRoutes);
    app.use('/api/notices', noticeRoutes);

    // Health Check (no internal environment or version details)
    app.get('/', (req, res) => res.json({ status: 'ok', service: 'College ERP API' }));

    // Unknown API route handler
    app.use('/api/*', (req, res) => {
        res.status(404).json({ success: false, message: 'Resource not found' });
    });

    // Global Error Handler (never expose stack traces in production; redact sensitive fields in logs)
    app.use((err, req, res, next) => {
        const statusCode = err.statusCode || (err.type === 'entity.too.large' ? 413 : 500);
        const logSummary = redactSensitive({
            method: req.method,
            path: req.originalUrl,
            statusCode,
            message: err.message
        });
        console.error('[API Error]', JSON.stringify(logSummary));

        if (statusCode === 413) {
            return res.status(413).json({ success: false, message: 'Request payload too large' });
        }
        if (statusCode === 403 && err.message === 'Origin not allowed by CORS') {
            return res.status(403).json({ success: false, message: 'CORS policy: origin not allowed' });
        }
        if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
            return res.status(400).json({ success: false, message: 'Malformed JSON payload' });
        }

        res.status(statusCode).json({
            success: false,
            message: isProd ? 'An unexpected error occurred' : (err.message || 'Server Error')
        });
    });

    return app;
}

async function startServer() {
    validateEnv();
    await connectDB();
    const app = createApp();
    const PORT = process.env.PORT || 5000;
    const server = app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
    server.requestTimeout = 30000;
    server.headersTimeout = 15000;
    server.keepAliveTimeout = 5000;
}

if (require.main === module) {
    startServer();
}

module.exports = { createApp, validateEnv, getAllowedOrigins };
