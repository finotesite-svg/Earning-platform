const mongoose = require("mongoose");

const scheduledJobRunSchema = new mongoose.Schema(
  {
    jobName: { type: String, required: true, index: true },
    runKey: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ["Running", "Completed", "Failed"],
      required: true,
    },
    claimToken: { type: String },
    attemptCount: { type: Number, default: 1, min: 1 },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date },
    processedCount: { type: Number, default: 0 },
    completedCount: { type: Number, default: 0 },
    error: { type: String, maxlength: 1000 },
    lastFailure: {
      occurredAt: { type: Date },
      message: { type: String, maxlength: 1000 },
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("ScheduledJobRun", scheduledJobRunSchema);
