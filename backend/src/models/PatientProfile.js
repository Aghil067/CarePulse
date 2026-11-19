const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  fullName: { type: String, required: true },
  age: Number,
  gender: String,
  heightCm: Number,
  weightKg: Number,
  bloodGroup: String,
  existingConditions: [String],
  allergies: [String],
  medications: [String],
  medicalHistory: [String],
  verifiedAt: String,
}, { timestamps: true });

module.exports = mongoose.models.PatientProfile || mongoose.model('PatientProfile', schema);
