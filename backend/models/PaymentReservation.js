const mongoose = require("mongoose");

const paymentReservationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    agentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    amountMinor: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ["Reserved", "PaymentSubmitted", "Collected", "Expired", "Cancelled"],
      default: "Reserved",
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
    collectionAccount: {
      method: { type: String, enum: ["telebirr", "bank"], required: true },
      accountNumber: { type: String, required: true, trim: true, maxlength: 64 },
      accountName: { type: String, required: true, trim: true, maxlength: 120 },
    },
    depositRequestId: { type: mongoose.Schema.Types.ObjectId, ref: "DepositRequest" },
    releasedAt: { type: Date },
    releaseReason: { type: String, trim: true, maxlength: 80 },
  },
  { timestamps: true },
);

paymentReservationSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { status: "Reserved" } },
);
paymentReservationSchema.index({ status: 1, expiresAt: 1 });
paymentReservationSchema.index({ agentId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model("PaymentReservation", paymentReservationSchema);
