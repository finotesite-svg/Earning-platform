const mongoose = require("mongoose");

const productReviewSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: "StoreProduct", required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: "ProductOrder", required: true },
  rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
  comment: { type: String, required: true, trim: true, maxlength: 1000 },
  status: { type: String, enum: ["Pending", "Published", "Rejected"], default: "Pending", index: true },
  moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  moderatedAt: { type: Date },
}, { timestamps: true });

productReviewSchema.index({ productId: 1, orderId: 1 }, { unique: true });
productReviewSchema.index({ productId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model("ProductReview", productReviewSchema);
