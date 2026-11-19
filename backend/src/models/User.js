const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['patient', 'doctor', 'admin'], default: 'patient' },
  languagePreference: { type: String, enum: ['en', 'ta', 'hi'], default: 'en' }
}, { timestamps: true });

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
