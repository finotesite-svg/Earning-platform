const mongoose = require('mongoose');

const investmentSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  productImage: { type: String },
  investmentAmount: { type: Number, required: true, min: 0 },
  idempotencyKey: { type: String, trim: true },
  dailyReturn: { type: Number, required: true, min: 0 },
  cycleDays: { type: Number, required: true, min: 1 },
  totalRevenue: { type: Number, required: true, min: 0 },
  daysCompleted: { type: Number, default: 0, min: 0 },
  totalEarned: { type: Number, default: 0, min: 0 },
  vipEarned: { type: Number, default: 0, min: 0 },
  status: { 
    type: String, 
    enum: ['Active', 'Completed', 'Cancelled'], 
    default: 'Active',
    index: true
  },
  purchasedAt: { type: Date, default: Date.now, index: true },
  lastReturnAt: { type: Date },
  completesAt: { type: Date },
  completedAt: { type: Date },
}, { timestamps: true });

// Index for cron job queries
investmentSchema.index({ status: 1, daysCompleted: 1, lastReturnAt: 1 });
investmentSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  },
);

module.exports = mongoose.model('Investment', investmentSchema);
