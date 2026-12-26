require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const User = require('../models/User');
const { isBcryptHash, hashPassword } = require('../utils/security');

/**
 * Safely migrates any plaintext user passwords to bcrypt hashes (cost 12)
 * without re-hashing existing bcrypt hashes or modifying unrelated user fields,
 * and removes any legacy adminPasswordEncrypted field from the users collection.
 */
async function migrateUserPasswords(collection = User.collection) {
    const docs = await collection
        .find({}, { projection: { _id: 1, role: 1, password: 1, adminPasswordEncrypted: 1 } })
        .toArray();

    let totalScanned = docs.length;
    let alreadyHashed = 0;
    let migratedPlaintext = 0;
    let missingPassword = 0;
    let removedVaultFields = 0;

    for (const doc of docs) {
        const update = {};
        const hasVaultField = Object.prototype.hasOwnProperty.call(doc, 'adminPasswordEncrypted');

        if (isBcryptHash(doc.password)) {
            alreadyHashed++;
        } else if (typeof doc.password === 'string' && doc.password.length > 0) {
            const hashed = await hashPassword(doc.password);
            update.$set = { password: hashed, passwordChangedAt: new Date() };
            migratedPlaintext++;
        } else {
            missingPassword++;
        }

        if (hasVaultField) {
            update.$unset = { adminPasswordEncrypted: '' };
            removedVaultFields++;
        }

        if (Object.keys(update).length > 0) {
            await collection.updateOne({ _id: doc._id }, update);
        }
    }

    return {
        totalScanned,
        alreadyHashed,
        migratedPlaintext,
        missingPassword,
        removedVaultFields
    };
}

async function runCli() {
    if (!process.env.MONGODB_URI) {
        console.error('MONGODB_URI is not configured.');
        process.exit(1);
    }
    try {
        await mongoose.connect(process.env.MONGODB_URI, {
            serverSelectionTimeoutMS: 8000,
            family: 4
        });
        const summary = await migrateUserPasswords();
        console.log('[Password Migration Summary]', JSON.stringify(summary));
        await mongoose.disconnect();
        process.exit(0);
    } catch (err) {
        console.error('[Password Migration Error]', err.message);
        process.exit(1);
    }
}

if (require.main === module) {
    runCli();
}

module.exports = { isBcryptHash, migrateUserPasswords };
