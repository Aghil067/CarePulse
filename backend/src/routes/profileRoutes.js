const express = require('express');
const PatientProfile = require('../models/PatientProfile');
const { getIsConnected } = require('../config/db');
const fileStore = require('../utils/fileStore');
const { auth } = require('../middleware/auth');

const router = express.Router();
router.use(auth);

router.get('/', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const profile = getIsConnected()
      ? await PatientProfile.findOne({ userId }).lean()
      : fileStore.findOne('patientProfiles', { userId });
    res.json(profile?.verifiedAt ? profile : { fullName: req.user.name || profile?.fullName || '' });
  } catch (error) {
    next(error);
  }
});

router.put('/', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { fullName, age, gender, heightCm, weightKg, bloodGroup } = req.body;
    if (typeof fullName !== 'string' || !fullName.trim() || fullName.length > 120) {
      return res.status(422).json({ message: 'Enter your name.' });
    }
    const data = { fullName: fullName.trim(), gender: gender || null, bloodGroup: bloodGroup || null };
    if (data.gender && !['male', 'female', 'other', 'prefer_not_to_say'].includes(data.gender)) {
      return res.status(422).json({ message: 'Choose a valid gender option.' });
    }
    for (const [key, value, upper] of [['age', age, 130], ['heightCm', heightCm, 300], ['weightKg', weightKg, 700]]) {
      const numeric = value === '' || value == null ? null : Number(value);
      if (numeric !== null && (!Number.isFinite(numeric) || numeric < 0 || numeric > upper)) {
        return res.status(422).json({ message: 'Check the numeric profile fields.' });
      }
      data[key] = numeric;
    }
    for (const key of ['existingConditions', 'allergies', 'medications', 'medicalHistory']) {
      const entries = req.body[key] ?? [];
      if (!Array.isArray(entries) || entries.length > 50 || entries.some(item => typeof item !== 'string' || item.length > 250)) {
        return res.status(422).json({ message: 'Check the entries in your medical history.' });
      }
      data[key] = entries.map(item => item.trim()).filter(Boolean);
    }
    data.verifiedAt = new Date().toISOString();
    const profile = getIsConnected()
      ? await PatientProfile.findOneAndUpdate({ userId }, { $set: data }, { new: true, upsert: true, runValidators: true }).lean()
      : fileStore.updateOne('patientProfiles', { userId }, data) || fileStore.insertOne('patientProfiles', { userId, ...data });
    res.json({ profile });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
