const mongoose = require("mongoose");
const crypto = require("node:crypto");

const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "StoreProduct", required: true },
    sku: { type: String, required: true },
    name: { type: String, required: true },
    image: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    unitPriceMinor: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    lineTotalMinor: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    deliveryInfo: { type: String, trim: true, maxlength: 1000, default: "" },
    terms: { type: String, trim: true, maxlength: 2000, default: "" },
  },
  { _id: false },
);

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    note: { type: String, trim: true, maxlength: 1000 },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    actorRole: { type: String, enum: ["user", "admin"], required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const productOrderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      default: () => `ORD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    idempotencyKey: { type: String, trim: true, maxlength: 128 },
    buyer: {
      name: { type: String, required: true, trim: true, maxlength: 120 },
      phone: { type: String, required: true, trim: true, maxlength: 32 },
    },
    items: { type: [orderItemSchema], required: true, validate: (items) => items.length > 0 },
    subtotalMinor: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    feesMinor: { type: Number, required: true, min: 0, default: 0, validate: Number.isSafeInteger },
    totalMinor: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    paymentMethod: { type: String, enum: ["telebirr", "bank", "wallet"], required: true },
    paymentRecipient: {
      accountName: { type: String, trim: true, default: "" },
      accountNumber: { type: String, trim: true, default: "" },
    },
    paymentStatus: {
      type: String,
      enum: ["Pending", "Verification", "Verified", "Rejected", "Refunded"],
      default: "Pending",
      index: true,
    },
    paymentReference: { type: String, trim: true, maxlength: 120 },
    paymentReferenceNormalized: { type: String, trim: true, maxlength: 120 },
    paymentEvidence: { type: String, maxlength: 1500000 },
    paymentEvidenceName: { type: String, trim: true, maxlength: 160 },
    paymentVerificationNote: { type: String, trim: true, maxlength: 1000 },
    paymentVerifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    paymentVerifiedAt: { type: Date },
    vipCommissionAmountMinor: { type: Number, min: 0, default: 0, validate: Number.isSafeInteger },
    vipCommissionReversedAt: { type: Date },
    fulfillmentMethod: { type: String, enum: ["delivery", "collection"], required: true },
    deliveryAddress: { type: String, trim: true, maxlength: 1000, default: "" },
    fulfillmentNote: { type: String, trim: true, maxlength: 1000, default: "" },
    status: {
      type: String,
      enum: [
        "Pending",
        "Payment Pending",
        "Payment Verification",
        "Confirmed",
        "Processing",
        "Ready for Delivery",
        "Completed",
        "Cancelled",
        "Refunded",
      ],
      default: "Payment Pending",
      index: true,
    },
    statusHistory: { type: [statusHistorySchema], default: [] },
    refund: {
      method: { type: String, enum: ["wallet", "external"] },
      reference: { type: String, trim: true, maxlength: 120 },
      note: { type: String, trim: true, maxlength: 1000 },
      amountMinor: { type: Number, min: 0, validate: Number.isSafeInteger },
      restocked: { type: Boolean, default: false },
      processedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      processedAt: { type: Date },
    },
  },
  { timestamps: true },
);

productOrderSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  },
);
productOrderSchema.index({ createdAt: -1, status: 1 });
productOrderSchema.index(
  { paymentReferenceNormalized: 1 },
  { unique: true, partialFilterExpression: { paymentReferenceNormalized: { $type: "string" } } },
);

module.exports = mongoose.model("ProductOrder", productOrderSchema);
