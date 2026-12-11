const mongoose = require('mongoose');

const ledgerEntrySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: {
    type: String, 
    enum: ['deposit', 'recharge_bonus', 'task_reward', 'referral_bonus', 'daily_bonus', 'withdrawal', 'withdrawal_refund', 'fee', 'fee_refund', 'investment_purchase', 'investment_return', 'task_plan_purchase', 'store_order_purchase', 'store_order_refund', 'vip_commission', 'vip_commission_reversal', 'agent_fee', 'agent_fee_reversal'],
    required: true 
  },
  amount: { type: Number, required: true },
  reference: { type: mongoose.Schema.Types.Mixed },
  transactionKey: { type: String, unique: true, sparse: true },
}, { timestamps: true });

ledgerEntrySchema.index({ type: 1, createdAt: 1 });

module.exports = mongoose.model('LedgerEntry', ledgerEntrySchema);
