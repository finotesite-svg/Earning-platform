const mongoose = require("mongoose");

const receiptFingerprintSchema = new mongoose.Schema(
  {
    hash: { type: String, required: true, unique: true, immutable: true },
    recordType: {
      type: String,
      enum: ["customer_payment", "agent_collection", "agent_settlement"],
      required: true,
    },
    recordId: { type: mongoose.Schema.Types.ObjectId, required: true },
    agentId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

module.exports = mongoose.model("ReceiptFingerprint", receiptFingerprintSchema);
