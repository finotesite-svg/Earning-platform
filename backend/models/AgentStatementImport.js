const mongoose = require("mongoose");

const agentStatementImportSchema = new mongoose.Schema(
  {
    fileName: { type: String, required: true, trim: true, maxlength: 120 },
    importedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    rowCount: { type: Number, required: true, min: 0 },
    matchedCount: { type: Number, required: true, min: 0 },
    unmatchedCount: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);

module.exports = mongoose.model("AgentStatementImport", agentStatementImportSchema);
