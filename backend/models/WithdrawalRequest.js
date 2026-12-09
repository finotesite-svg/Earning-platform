const mongoose = require('mongoose');

const withdrawalRequestSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amount: { type: Number, required: true },
  feeAmount: { type: Number, default: 0 },
  paymentMethod: { type: String, enum: ['telebirr', 'bank'], required: true },
  accountNumber: { type: String, required: true },
  accountName: { type: String, trim: true },
  idempotencyKey: { type: String, trim: true },
  status: { type: String, enum: ['Pending', 'Processing', 'Awaiting Verification', 'Completed', 'Rejected'], default: 'Pending' },
  payoutOperatorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  payoutSubmittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  payoutSubmittedAt: { type: Date },
  payoutVerificationNote: { type: String, trim: true, maxlength: 500 },
  payoutEvidenceChecked: { type: Boolean, default: false },
  payoutVerifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  payoutVerifiedAt: { type: Date },
  paymentReference: { type: String, trim: true },
  payoutEvidence: { type: String, maxlength: 1500000 },
  riskFlags: [{ type: String, trim: true }],
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date }
}, { timestamps: true });

withdrawalRequestSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  },
);

module.exports = mongoose.model('WithdrawalRequest', withdrawalRequestSchema);
