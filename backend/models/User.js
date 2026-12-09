const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  balance: { type: Number, default: 0.0 },
  ledgerOpeningBalance: { type: Number, default: 0.0 },
  role: { type: String, enum: ['user', 'admin', 'support_agent', 'finance_operator'], default: 'user' },
  isVerified: { type: Boolean, default: false },
  verificationCode: { type: String },
  verificationExpiry: { type: Date },
  resetPasswordToken: { type: String },
  resetPasswordExpiry: { type: Date },
  isActive: { type: Boolean, default: true },
  referralCode: { type: String, unique: true, sparse: true },
  referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  supportAgentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  telegramId: { type: String, unique: true, sparse: true, select: false },
  telegramUsername: { type: String, trim: true, maxlength: 64 },
  telegramConnectedAt: { type: Date },
  telegramLinkTokenHash: { type: String, select: false },
  telegramLinkExpiresAt: { type: Date, select: false },
  collectionAccount: {
    method: { type: String, enum: ['telebirr', 'bank'] },
    accountNumber: { type: String, trim: true, maxlength: 64 },
    accountName: { type: String, trim: true, maxlength: 120 },
    status: { type: String, enum: ['Pending', 'Approved', 'Rejected'] },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    reviewNote: { type: String, trim: true, maxlength: 300 },
  },
  registrationIpHash: { type: String, select: false },
  registrationUserAgentHash: { type: String, select: false },
  paymentAccounts: [{
    method: { type: String, enum: ['telebirr', 'bank'], required: true },
    accountNumber: { type: String, required: true, trim: true },
    accountName: { type: String, trim: true, maxlength: 120 },
    status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 200 }
  }],
  lastDailyClaimAt: { type: Date },
  dailyStreak: { type: Number, default: 0 }
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
