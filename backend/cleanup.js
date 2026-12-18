require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const Branch = require('./models/Branch');
const Student = require('./models/Student');
const Teacher = require('./models/Teacher');
const Fee = require('./models/Fee');
const Attendance = require('./models/Attendance');
const Mark = require('./models/Mark');

const cleanup = async () => {
    try {
        if (process.env.NODE_ENV === 'production' && process.env.ALLOW_CLEANUP_IN_PROD !== 'true') {
            console.error('Refusing to run destructive cleanup in production.');
            process.exit(1);
        }

        await mongoose.connect(process.env.MONGODB_URI);
        console.log('Connected to DB for cleanup...');

        const clearEntirely = [Branch, Student, Teacher, Fee, Attendance, Mark];
        for (const model of clearEntirely) {
            await model.deleteMany({});
            console.log(`Cleared ${model.modelName} collection`);
        }

        const preserveAdminEmail = (process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
        const filter = preserveAdminEmail
            ? { loginId: { $ne: preserveAdminEmail } }
            : { role: { $ne: 'admin' } };
        const result = await User.deleteMany(filter);
        console.log(`Deleted ${result.deletedCount} non-admin users`);

        console.log('Cleanup complete.');
        process.exit(0);
    } catch (error) {
        console.error('Cleanup failed:', error.message);
        process.exit(1);
    }
};

cleanup();
