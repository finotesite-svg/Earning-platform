const mongoose = require("mongoose");

const specificationSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, required: true, maxlength: 80 },
    value: { type: String, trim: true, required: true, maxlength: 500 },
  },
  { _id: false },
);

const storeProductSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, required: true, trim: true, maxlength: 4000 },
    images: {
      type: [{ type: String, trim: true, maxlength: 1500000 }],
      required: true,
      validate: {
        validator: (images) => images.length > 0 && images.length <= 5,
        message: "A product must have between one and five images.",
      },
    },
    mainImageIndex: { type: Number, default: 0, min: 0, max: 4 },
    priceMinor: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    specifications: { type: [specificationSchema], default: [] },
    stock: {
      type: Number,
      default: null,
      min: 0,
      validate: (stock) => stock == null || Number.isSafeInteger(stock),
    },
    reservedStock: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    sku: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    deliveryInfo: { type: String, trim: true, default: "", maxlength: 1000 },
    terms: { type: String, trim: true, default: "", maxlength: 2000 },
    status: {
      type: String,
      enum: ["Draft", "Published", "Inactive", "Archived"],
      default: "Draft",
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

storeProductSchema.index({ sku: 1 }, { unique: true });
storeProductSchema.index({ status: 1, category: 1, createdAt: -1 });

module.exports = mongoose.model("StoreProduct", storeProductSchema);
