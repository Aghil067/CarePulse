require('dotenv').config();
const express = require('express');
const path = require('node:path');
const { connectDB } = require('./config/db');

const app = express();
const port = process.env.PORT || 5000;

app.use(express.json({ limit: '100kb' }));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/users/profile', require('./routes/profileRoutes'));
app.use('/api/consultations', require('./routes/consultationRoutes'));
app.use('/api/ai', require('./routes/aiRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));

app.get('/api/health', (req, res) => {
  res.json({ status: 'online', service: 'CarePulse API', store: process.env.MONGODB_URI ? 'MongoDB' : 'Local JSON' });
});

if (process.env.CAREPULSE_FRONTEND_DIR) {
  const frontend = path.resolve(process.env.CAREPULSE_FRONTEND_DIR);
  app.get('/healthz', async (req, res) => {
    try {
      const url = new URL('/health', process.env.PYTHON_AI_SERVICE_URL || 'http://127.0.0.1:8000');
      const processing = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!processing.ok) return res.sendStatus(503);
      res.sendStatus(200);
    } catch {
      res.sendStatus(503);
    }
  });
  app.use('/api', (req, res) => res.status(404).json({ message: 'API route not found.' }));
  app.use(express.static(frontend));
  app.get('*', (req, res) => res.sendFile(path.join(frontend, 'index.html')));
}

app.use((error, req, res, next) => {
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'The file exceeds 15 MB.' });
  if (error.status === 400 || error.status === 413) return res.status(error.status).json({ message: 'Invalid request body.' });
  console.error('[API]', error.name, error.code || '');
  res.status(500).json({ message: 'The request could not be completed.' });
});

connectDB().then(() => {
  const host = process.env.CAREPULSE_HOST || '127.0.0.1';
  app.listen(port, host, () => console.log(`[API] http://${host}:${port}`));
}).catch(error => {
  console.error('[Database] Startup failed:', error.name);
  process.exitCode = 1;
});
