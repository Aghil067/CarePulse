const mongoose = require('mongoose');

const consultationSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  provenanceVersion: Number,
  title: String,
  symptomsText: String,
  speechTranscript: String,
  transcriptSource: String,
  patientProfileSnapshot: mongoose.Schema.Types.Mixed,
  imageAnalysis: mongoose.Schema.Types.Mixed,
  aiResponse: mongoose.Schema.Types.Mixed,
  explanation: mongoose.Schema.Types.Mixed,
  reviewNotes: [{ text: String, createdAt: String }],
  status: String,
}, { timestamps: true });

module.exports = mongoose.models.Consultation || mongoose.model('Consultation', consultationSchema);
