const mongoose = require('mongoose');

const referralSchema = new mongoose.Schema({
  referrerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  referredUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  reward: { type: Number, default: 0 },
  approvedTaskCount: { type: Number, default: 0, min: 0 },
  qualifyingRewardPaid: { type: Boolean, default: false },
  qualifiedAt: { type: Date },
  status: { type: String, enum: ['Active', 'Flagged'], default: 'Active' },
  fraudFlags: [{ type: String }],
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date },
  reviewNote: { type: String, trim: true, maxlength: 500 },
}, { timestamps: true });

module.exports = mongoose.model('Referral', referralSchema);
