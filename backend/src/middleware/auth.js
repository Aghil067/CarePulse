const jwt = require('jsonwebtoken');
const { randomBytes } = require('node:crypto');

const JWT_SECRET = process.env.JWT_SECRET || randomBytes(48).toString('hex');

function auth(req, res, next) {
  const match = req.get('Authorization')?.match(/^Bearer (\S+)$/i);
  if (!match) return res.status(401).json({ message: 'Sign in to continue.' });
  try {
    req.user = jwt.verify(match[1], JWT_SECRET, { algorithms: ['HS256'] });
    next();
  } catch {
    res.status(401).json({ message: 'Your session has expired. Sign in again.' });
  }
}

module.exports = { auth, JWT_SECRET };
