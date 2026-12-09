const mongoose = require("mongoose");

const membershipHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      required: true,
    },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String, trim: true, maxlength: 1000, default: "" },
    spendSnapshot: { type: Number, min: 0, default: 0 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const vipMembershipSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      required: true,
      default: "Pending",
      index: true,
    },
    appliedAt: { type: Date, required: true, default: Date.now },
    appliedSpend: { type: Number, min: 0, default: 0 },
    approvedSpend: { type: Number, min: 0 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    reviewNote: { type: String, trim: true, maxlength: 1000, default: "" },
    history: { type: [membershipHistorySchema], default: [] },
  },
  { timestamps: true },
);

module.exports = mongoose.model("VipMembership", vipMembershipSchema);
