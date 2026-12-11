const mongoose = require("mongoose");

const agentStatementLineSchema = new mongoose.Schema(
  {
    importId: { type: mongoose.Schema.Types.ObjectId, ref: "AgentStatementImport", required: true, index: true },
    rowNumber: { type: Number, required: true, min: 2 },
    reference: { type: String, required: true, trim: true, maxlength: 120 },
    normalizedReference: { type: String, required: true, trim: true, uppercase: true },
    amountMinor: { type: Number, required: true, min: 1 },
    transactionDate: { type: Date, required: true },
    status: { type: String, enum: ["matched", "unmatched"], required: true },
    matchReason: { type: String, trim: true, maxlength: 200 },
    depositRequestId: { type: mongoose.Schema.Types.ObjectId, ref: "DepositRequest" },
  },
  { timestamps: true },
);

agentStatementLineSchema.index({ importId: 1, rowNumber: 1 }, { unique: true });

module.exports = mongoose.model("AgentStatementLine", agentStatementLineSchema);
