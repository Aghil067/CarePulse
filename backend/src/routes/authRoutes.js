const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { getIsConnected } = require('../config/db');
const fileStore = require('../utils/fileStore');
const { auth, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

function publicUser(user) {
  return { id: String(user._id), name: user.name, email: user.email, role: user.role, languagePreference: user.languagePreference };
}

function session(user) {
  const safe = publicUser(user);
  const token = jwt.sign(safe, JWT_SECRET, { algorithm: 'HS256', expiresIn: '7d' });
  return { user: safe, token };
}

function byEmail(email) {
  return getIsConnected() ? User.findOne({ email }) : fileStore.findOne('users', { email });
}

router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    if (typeof name !== 'string' || !name.trim() || name.length > 120 ||
        typeof email !== 'string' || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email.trim()) ||
        typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
      return res.status(422).json({ message: 'Enter a name, a valid email, and a password at least 8 characters and at most 72 bytes.' });
    }
    const address = email.trim().toLowerCase();
    const data = { name: name.trim(), email: address, password: await bcrypt.hash(password, 10), role: 'patient', languagePreference: 'en' };
    let user;
    if (getIsConnected()) {
      user = await User.create(data);
    } else {
      if (byEmail(address)) return res.status(409).json({ message: 'This email is already registered.' });
      user = fileStore.insertOne('users', data);
    }
    res.status(201).json(session(user));
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'This email is already registered.' });
    next(error);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = typeof email === 'string' ? await byEmail(email.trim().toLowerCase()) : null;
    if (!user || typeof password !== 'string' || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }
    res.json(session(user));
  } catch (error) {
    next(error);
  }
});

router.get('/me', auth, async (req, res, next) => {
  try {
    const user = getIsConnected() ? await User.findById(req.user.id) : fileStore.findOne('users', { _id: req.user.id });
    if (!user) return res.status(401).json({ message: 'Account not found.' });
    res.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
