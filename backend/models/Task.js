const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String, required: true },
  instructions: { type: String, required: true },
  link: { type: String, default: '' },
  imageUrl: { type: String, default: '' },
  reward: { type: Number, required: true },
  category: { type: String, trim: true, default: 'general', maxlength: 60 },
  difficulty: { type: String, enum: ['Easy', 'Medium', 'Hard'], default: 'Medium' },
  checklist: { type: [String], default: [] },
  capacity: { type: Number, default: null, min: 1 },
  completedCount: { type: Number, default: 0, min: 0 },
  reservedCount: { type: Number, default: 0, min: 0 },
  startsAt: { type: Date },
  deadline: { type: Date },
  expiresAt: { type: Date, index: true },
  isActive: { type: Boolean, default: true },
  eligibilityRules: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

module.exports = mongoose.model('Task', taskSchema);
