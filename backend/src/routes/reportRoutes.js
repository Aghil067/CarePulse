const express = require('express');
const PDFDocument = require('pdfkit');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const { auth } = require('../middleware/auth');
const { findConsultation } = require('./consultationRoutes');
const { gateway } = require('./aiRoutes');

const router = express.Router();

router.post('/generate', auth, gateway(async (req, res) => {
  const id = typeof req.body.consultationId === 'string' ? req.body.consultationId : '';
  const record = await findConsultation(id, req.user.id);
  if (!record) return res.status(404).json({ message: 'Consultation not found.' });

  const document = new PDFDocument({ margin: 48, title: 'CarePulse Intake Summary' });
  const windowsFont = process.env.WINDIR ? join(process.env.WINDIR, 'Fonts', 'Nirmala.ttf') : null;
  const font = process.env.CAREPULSE_PDF_FONT || windowsFont;
  if (font && existsSync(font)) document.font(font);
  const chunks = [];
  const pdf = new Promise((resolve, reject) => {
    document.on('data', chunk => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
  });
  document.fontSize(23).fillColor('#0e5b63').text('CarePulse');
  document.fontSize(16).fillColor('#0f172a').text(record.title);
  document.moveDown(0.5).fontSize(10).text(new Date(record.createdAt).toISOString());
  const fields = [
    ['Processing engine', record.aiResponse?.engine],
    ['Transcript source', record.transcriptSource],
    ['Typed notes', record.symptomsText],
    ['Reviewed transcript', record.speechTranscript],
    ['Processing summary', record.aiResponse?.findingsSummary],
    ['Scan status', record.imageAnalysis?.scanStatus],
    ['Image fingerprint', record.imageAnalysis?.sha256],
    ['Checkpoint', record.imageAnalysis?.model?.checkpoint],
    ['Review notes', record.reviewNotes?.map(note => note.text).join('\n')],
  ];
  for (const [label, value] of fields) {
    if (!value) continue;
    document.moveDown().fontSize(12).fillColor('#0e5b63').text(label);
    document.fontSize(10).fillColor('#0f172a').text(value);
  }
  document.moveDown().fontSize(9).text(record.aiResponse?.disclaimer || '');
  document.end();
  res.attachment('carepulse-intake.pdf').type('application/pdf').send(await pdf);
}));

module.exports = router;
