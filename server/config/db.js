const mongoose = require('mongoose');
const dns = require('dns');

// Local ISP/router DNS often fails to resolve MongoDB Atlas SRV/TXT records.
// On Vercel the platform resolver works, so only override DNS locally.
if (!process.env.VERCEL) {
    dns.setServers(['8.8.8.8', '8.8.4.4']);
}

// Cache the connection (and the in-flight promise) across serverless
// invocations so warm Vercel Functions reuse one MongoDB connection
// instead of opening a new one per request.
let connectionPromise = null;

// One payment per order was a rule of the database before bills could be split.
// Mongoose adds the new index but never removes an old one.
const allowSplitPayments = async (connection) => {
    try {
        await connection.collection('payments').dropIndex('order_1');
    } catch (error) {
        if (!['IndexNotFound', 'NamespaceNotFound'].includes(error.codeName)) console.error(`Old payment index not removed: ${error.message}`);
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
        await allowSplitPayments(conn.connection);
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
module.exports.allowSplitPayments = allowSplitPayments;
