const mongoose = require("mongoose");

const agentSettlementSchema = new mongoose.Schema({
  agentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  depositRequestIds: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: "DepositRequest",
    required: true,
  }],
  amount: { type: Number, required: true, min: 0.01 },
  amountMinor: { type: Number, min: 1 },
  transferReference: { type: String, required: true, trim: true, maxlength: 120 },
  normalizedTransferReference: { type: String, required: true, unique: true },
  transferEvidence: { type: String, maxlength: 1500000 },
  transferEvidenceUrl: { type: String, trim: true, maxlength: 2048 },
  transferEvidenceStorageKey: { type: String, trim: true, maxlength: 512 },
  transferEvidenceContentType: { type: String, trim: true, maxlength: 100 },
  status: { type: String, enum: ["Submitted", "Verified", "Rejected"], default: "Submitted", index: true },
  submittedAt: { type: Date, default: Date.now },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  reviewedAt: { type: Date },
  verificationNote: { type: String, trim: true, maxlength: 500 },
  officialAccountEvidenceChecked: { type: Boolean, default: false },
}, { timestamps: true });

agentSettlementSchema.index({ agentId: 1, createdAt: -1 });

module.exports = mongoose.model("AgentSettlement", agentSettlementSchema);
