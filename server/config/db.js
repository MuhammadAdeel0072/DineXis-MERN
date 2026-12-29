const mongoose = require('mongoose');
const dns = require('dns');

// Local ISP/router DNS often fails to resolve MongoDB Atlas SRV/TXT records.
// Hosts have a resolver that works, so only override DNS in development.
if (!process.env.VERCEL && process.env.NODE_ENV !== 'production') {
    dns.setServers(['8.8.8.8', '8.8.4.4']);
}

// Cache the connection (and the in-flight promise) across serverless
// invocations so warm Vercel Functions reuse one MongoDB connection
// instead of opening a new one per request.
let connectionPromise = null;

// Rules the database no longer keeps: one payment per order, before bills could
// be split, one stock movement per dish, before tables ordered in rounds, and
// one table of each number, before there were branches.
// Mongoose adds the new indexes but never removes an old one.
const OLD_INDEXES = [['payments', 'order_1'], ['stockmovements', 'order_1_product_1_type_1'], ['diningtables', 'key_1']];
const dropOldIndexes = async (connection) => {
    for (const [collection, index] of OLD_INDEXES) {
        try {
            await connection.collection(collection).dropIndex(index);
        } catch (error) {
            if (!['IndexNotFound', 'NamespaceNotFound'].includes(error.codeName)) console.error(`Old index ${index} not removed: ${error.message}`);
        }
    }
};

const connectDB = async () => {
    if (mongoose.connection.readyState === 1) {
        return mongoose.connection;
    }
    if (connectionPromise) {
        return connectionPromise;
    }
    const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!uri) {
        throw new Error('MONGO_URI (or MONGODB_URI) environment variable is not set');
    }
    connectionPromise = mongoose.connect(uri, {
        serverSelectionTimeoutMS: process.env.VERCEL ? 10000 : 30000,
        socketTimeoutMS: 45000,
        connectTimeoutMS: process.env.VERCEL ? 10000 : 30000,
        family: 4,
        maxPoolSize: process.env.VERCEL ? 5 : 10,
    }).then(async (conn) => {
        await dropOldIndexes(conn.connection);
        console.log(`MongoDB Connected: ${conn.connection.host}`);
        return conn.connection;
    }).catch((error) => {
        connectionPromise = null;
        console.error(`MongoDB Connection Error: ${error.message}`);
        throw error;
    });
    return connectionPromise;
};

module.exports = connectDB;
module.exports.dropOldIndexes = dropOldIndexes;
