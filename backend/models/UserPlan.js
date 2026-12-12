const mongoose = require('mongoose');

const userPlanSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true, trim: true },
  productImage: { type: String, default: '' },
  idempotencyKey: { type: String, trim: true },
  priceMinor: { type: Number, required: true, min: 1 },
  durationDays: { type: Number, required: true, min: 1 },
  dailyTaskCapMinor: { type: Number, required: true, min: 1 },
  totalCapMinor: { type: Number, required: true, min: 1 },
  totalCapIsDerived: { type: Boolean, default: true },
  maxTasksPerDay: { type: Number, default: null, min: 1 },
  rewardMultiplier: { type: Number, required: true, min: 0.01 },
  referralBonusType: { type: String, enum: ['none', 'percent', 'fixed'], required: true },
  referralBonusRateBps: { type: Number, default: 0, min: 0, max: 10000 },
  referralBonusFixedMinor: { type: Number, default: 0, min: 0 },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  todayDate: { type: String },
  todayEarnedMinor: { type: Number, default: 0, min: 0 },
  todayTaskCount: { type: Number, default: 0, min: 0 },
  totalEarnedMinor: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['Active', 'Completed'], default: 'Active', index: true },
  completedAt: { type: Date },
}, { timestamps: true });

userPlanSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  },
);
userPlanSchema.index(
  { userId: 1, status: 1 },
  {
    name: 'one_active_plan_per_user',
    unique: true,
    partialFilterExpression: { status: 'Active' },
  },
);

module.exports = mongoose.model('UserPlan', userPlanSchema);
