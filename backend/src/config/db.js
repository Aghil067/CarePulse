const mongoose = require('mongoose');

async function connectDB() {
  if (!process.env.MONGODB_URI) {
    console.log('[Database] Using the local persistent record store.');
    return;
  }
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  console.log('[Database] MongoDB connected.');
}

const getIsConnected = () => Boolean(process.env.MONGODB_URI);

module.exports = { connectDB, getIsConnected };
