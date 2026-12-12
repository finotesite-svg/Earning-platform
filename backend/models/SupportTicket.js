const mongoose = require('mongoose');

const supportTicketSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assignedAgentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductOrder' },
  subject: { type: String, required: true, trim: true, maxlength: 160 },
  message: { type: String, required: true, trim: true, maxlength: 4000 },
  status: { type: String, enum: ['Pending', 'In Progress', 'Resolved'], default: 'Pending' },
  category: { type: String, trim: true, maxlength: 80, default: 'General' },
  firstReplyAt: { type: Date },
  resolvedAt: { type: Date },
  firstReplyDueAt: { type: Date, index: true },
  resolveDueAt: { type: Date, index: true },
  overdueFlag: { type: Boolean, default: false, index: true },
  overdueAt: { type: Date },
  escalatedAt: { type: Date },
  escalatedToUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  adminReply: { type: String, trim: true, maxlength: 4000 },
  repliedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  messages: [{
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    senderRole: { type: String, enum: ['user', 'admin', 'support_agent'], required: true },
    message: { type: String, required: true, trim: true, maxlength: 4000 },
    createdAt: { type: Date, default: Date.now },
  }],
}, { timestamps: true });

module.exports = mongoose.model('SupportTicket', supportTicketSchema);
