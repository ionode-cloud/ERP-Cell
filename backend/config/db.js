const mongoose = require('mongoose');

const connectDB = async () => {
    try {
        if (!process.env.MONGODB_URI) {
            throw new Error('MONGODB_URI environment variable is not defined');
        }
        // Enforce strict schema filtering while preserving trusted internal query operators ($gt, $in, $regex)
        // Untrusted request inputs are stripped in middleware/securityMiddleware.js (sanitizeInputs)
        mongoose.set('strictQuery', true);

        const conn = await mongoose.connect(process.env.MONGODB_URI, {
            serverSelectionTimeoutMS: 10000,
            socketTimeoutMS: 30000,
            maxPoolSize: 20,
            minPoolSize: 2,
            autoIndex: process.env.NODE_ENV !== 'production'
        });
        console.log(`MongoDB Connected: ${conn.connection.host}`);
    } catch (error) {
        console.error(`MongoDB Connection Error: ${error.message}`);
        process.exit(1);
    }
};

module.exports = connectDB;
