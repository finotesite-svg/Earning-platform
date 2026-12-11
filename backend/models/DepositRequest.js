const mongoose = require("mongoose");
const crypto = require("node:crypto");

const depositRequestSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    orderId: {
      type: String,
      default: () => `DEP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    },
    amount: { type: Number, required: true, min: 0.01 },
    amountMinor: { type: Number, min: 1 },
    investmentProductId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
    },
    investmentProductName: { type: String, trim: true, maxlength: 120 },
    userBonus: { type: Number, default: 0, min: 0 },
    referralCommission: { type: Number, default: 0, min: 0 },
    bonusRate: { type: Number, default: 0, min: 0, max: 100 },
    referralRate: { type: Number, default: 0, min: 0, max: 100 },
    paymentMethod: { type: String, enum: ["telebirr", "bank"], required: true },
    reference: { type: String, required: true, trim: true, maxlength: 120 },
    originalReference: { type: String, required: true, trim: true, maxlength: 120 },
    normalizedReference: { type: String, required: true, trim: true, uppercase: true },
    paymentEvidence: { type: String, maxlength: 1500000 },
    paymentEvidenceUrl: { type: String, trim: true, maxlength: 2048 },
    paymentEvidenceStorageKey: { type: String, trim: true, maxlength: 512 },
    paymentEvidenceContentType: { type: String, trim: true, maxlength: 100 },
    collectionAgentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    paymentReservationId: { type: mongoose.Schema.Types.ObjectId, ref: "PaymentReservation", index: true },
    dueAt: { type: Date, index: true },
    overdueFlaggedAt: { type: Date, index: true },
    adminCollectionReviewRequired: { type: Boolean, default: false, index: true },
    adminCollectionReviewAt: { type: Date },
    adminCollectionReviewReason: { type: String, trim: true, maxlength: 500 },
    collectionStatus: {
      type: String,
      enum: ["NotRequired", "Awaiting Collection", "Collected", "Submitted for Settlement", "Settled"],
      default: "NotRequired",
    },
    collectionReference: { type: String, trim: true, maxlength: 120 },
    normalizedCollectionReference: { type: String, trim: true, uppercase: true },
    collectionEvidence: { type: String, maxlength: 1500000 },
    collectionEvidenceUrl: { type: String, trim: true, maxlength: 2048 },
    collectionEvidenceStorageKey: { type: String, trim: true, maxlength: 512 },
    collectionEvidenceContentType: { type: String, trim: true, maxlength: 100 },
    collectionReceivedAt: { type: Date },
    settlementId: { type: mongoose.Schema.Types.ObjectId, ref: "AgentSettlement", index: true },
    statementMatchStatus: { type: String, enum: ["matched", "unmatched"] },
    statementImportId: { type: mongoose.Schema.Types.ObjectId, ref: "AgentStatementImport" },
    statementMatchedAt: { type: Date },
    secondReviewRequired: { type: Boolean, default: false, index: true },
    secondReviewBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    secondReviewAt: { type: Date },
    secondReviewNote: { type: String, trim: true, maxlength: 500 },
    agentFeeMinor: { type: Number, min: 0 },
    agentFeeCreditedAt: { type: Date },
    agentFeeReversedAt: { type: Date },
    agentFeeReversalReason: { type: String, trim: true, maxlength: 500 },
    evidenceChecked: { type: Boolean, default: false },
    verificationNote: { type: String, trim: true, maxlength: 500 },
    verificationMethod: { type: String, enum: ["manual", "provider"] },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    verifiedAt: { type: Date },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
  },
  { timestamps: true },
);

depositRequestSchema.index({ normalizedReference: 1 }, { unique: true, sparse: true });
depositRequestSchema.index({ orderId: 1 }, { unique: true, sparse: true });
depositRequestSchema.index(
  { normalizedCollectionReference: 1 },
  { unique: true, sparse: true },
);

module.exports = mongoose.model("DepositRequest", depositRequestSchema);
