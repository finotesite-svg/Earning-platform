const mongoose = require('mongoose');
const defaultSiteContent = require('../config/defaultSiteContent');

const systemSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  minWithdrawal: { type: Number, default: 200 },
  dailyWithdrawalLimit: { type: Number, default: 0, min: 0 },
  monthlyWithdrawalLimit: { type: Number, default: 0, min: 0 },
  withdrawalRequiresVerification: { type: Boolean, default: false },
  unverifiedDailyWithdrawLimitMinor: { type: Number, min: 0, default: 0 },
  withdrawalCoolingHours: { type: Number, min: 0, max: 8760, default: 24 },
  telegramLinkExpiryMinutes: { type: Number, min: 1, max: 60, default: 10 },
  dailyBonus: { type: Number, default: 50 },
  platformFee: { type: Number, default: 5 },
  taskPlanDayTimezone: { type: String, trim: true, default: 'Africa/Addis_Ababa', maxlength: 64 },
  agentAssignmentMode: { type: String, enum: ['user_picks', 'auto_assign'], default: 'user_picks' },
  reservationDurationMinutes: { type: Number, min: 1, max: 1440, default: 30 },
  agentSuspensionWarningThreshold: { type: Number, min: 1, max: 1000 },
  agentMaxCustomersPerAgent: { type: Number, min: 1 },
  agentRandomAuditPercentage: { type: Number, min: 0, max: 100, default: 0 },
  agentFeeType: { type: String, enum: ['fixed', 'percent'], default: 'fixed' },
  agentFeeValueMinor: { type: Number, min: 0, default: 0 },
  agentFeeRateBasisPoints: { type: Number, min: 0, max: 10000, default: 0 },
  supportFirstReplyMinutes: { type: Number, min: 1, max: 10080, default: 60 },
  supportResolveHours: { type: Number, min: 1, max: 8760, default: 24 },
  supportTicketCategories: [{
    name: { type: String, required: true, trim: true, maxlength: 80 },
    isActive: { type: Boolean, default: true },
  }],
  supportCannedReplies: [{
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 4000 },
  }],
  agentTrustLimits: {
    new: {
      maxUnsettledAmountMinor: { type: Number, min: 1 },
      settleWithinHours: { type: Number, min: 1 },
    },
    standard: {
      maxUnsettledAmountMinor: { type: Number, min: 1 },
      settleWithinHours: { type: Number, min: 1 },
    },
    trusted: {
      maxUnsettledAmountMinor: { type: Number, min: 1 },
      settleWithinHours: { type: Number, min: 1 },
    },
  },
  rechargeCommissionTiers: [{
    amount: { type: Number, required: true, min: 0.01 },
    bonusRate: { type: Number, required: true, min: 0, max: 100 },
    isActive: { type: Boolean, default: true },
  }],
  vipSettings: {
    enabled: { type: Boolean, default: false },
    minimumSpend: { type: Number, default: 0, min: 0 },
    taskUpliftPercent: { type: Number, default: 0, min: 0, max: 100 },
    storeOrderCommissionPercent: { type: Number, default: 0, min: 0, max: 100 },
    investmentReturnUpliftPercent: { type: Number, default: 0, min: 0, max: 100 },
  },
  rechargeAccounts: [{
    method: { type: String, enum: ['telebirr', 'bank'], required: true },
    accountNumber: { type: String, required: true, trim: true },
    accountName: { type: String, trim: true, default: '' },
    logo: { type: String, trim: true, default: '' }
  }],
  siteContent: {
    heroEyebrow: { type: String, trim: true, maxlength: 80, default: defaultSiteContent.heroEyebrow },
    heroTitle: { type: String, trim: true, maxlength: 100, default: defaultSiteContent.heroTitle },
    heroHighlight: { type: String, trim: true, maxlength: 100, default: defaultSiteContent.heroHighlight },
    heroDescription: { type: String, trim: true, maxlength: 500, default: defaultSiteContent.heroDescription },
    heroButtonLabel: { type: String, trim: true, maxlength: 60, default: defaultSiteContent.heroButtonLabel },
    heroImageUrl: { type: String, trim: true, maxlength: 1500000, default: defaultSiteContent.heroImageUrl },
    marketplaceEyebrow: { type: String, trim: true, maxlength: 80, default: defaultSiteContent.marketplaceEyebrow },
    marketplaceTitle: { type: String, trim: true, maxlength: 100, default: defaultSiteContent.marketplaceTitle },
    marketplaceDescription: { type: String, trim: true, maxlength: 500, default: defaultSiteContent.marketplaceDescription },
  },
  announcements: [{
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    isActive: { type: Boolean, default: true },
  }],
}, { timestamps: true });

module.exports = mongoose.model('SystemSetting', systemSettingSchema);
