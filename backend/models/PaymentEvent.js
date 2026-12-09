const mongoose = require('mongoose');

const paymentEventSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  withdrawalRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'WithdrawalRequest' },
  event: { 
    type: String, 
    enum: ['initiated', 'processing', 'payout_submitted', 'completed', 'rejected', 'refunded'],
    required: true 
  },
  amount: { type: Number, required: true },
  metadata: { type: mongoose.Schema.Types.Mixed },
  processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

paymentEventSchema.index({ event: 1, createdAt: 1 });

module.exports = mongoose.model('PaymentEvent', paymentEventSchema);

