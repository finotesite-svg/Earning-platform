const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, required: true },
  image: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  dailyReturn: { type: Number, default: 0, min: 0 },
  cycleDays: { type: Number, default: 1, min: 1 },
  totalRevenue: { type: Number, default: 0, min: 0 },
  taskPlanEnabled: { type: Boolean, default: false },
  taskPlanPriceMinor: { type: Number, min: 1 },
  dailyTaskCapMinor: { type: Number, min: 1 },
  totalCapMinor: { type: Number, min: 1 },
  totalCapIsDerived: { type: Boolean, default: true },
  durationDays: { type: Number, min: 1 },
  maxTasksPerDay: { type: Number, min: 1, default: null },
  rewardMultiplier: { type: Number, min: 0.01, default: 1 },
  referralBonusType: { type: String, enum: ['none', 'percent', 'fixed'], default: 'none' },
  referralBonusRateBps: { type: Number, min: 0, max: 10000, default: 0 },
  referralBonusFixedMinor: { type: Number, min: 0, default: 0 },
  minimumRechargeBalance: { type: Number, default: 0, min: 0 },
  category: { type: String, default: 'general' },
  businessActivity: { type: String, trim: true, default: '', maxlength: 1000 },
  businessEvidenceUrl: { type: String, trim: true, default: '', maxlength: 2800000 },
  termsUrl: { type: String, trim: true, default: '', maxlength: 2800000 },
  termsReviewedAt: { type: Date },
  termsReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  stock: { type: Number, default: null }, // null = unlimited
  isActive: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

// Virtual field for calculating if product is in stock
productSchema.virtual('inStock').get(function() {
  return this.stock === null || this.stock > 0;
});

module.exports = mongoose.model('Product', productSchema);
