const mongoose = require('mongoose');
const defaultSiteContent = require('../config/defaultSiteContent');

const systemSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  minWithdrawal: { type: Number, default: 200 },
  dailyWithdrawalLimit: { type: Number, default: 0, min: 0 },
  monthlyWithdrawalLimit: { type: Number, default: 0, min: 0 },
  dailyBonus: { type: Number, default: 50 },
  platformFee: { type: Number, default: 5 },
  rechargeCommissionTiers: [{
    amount: { type: Number, required: true, min: 0.01 },
    bonusRate: { type: Number, required: true, min: 0, max: 100 },
    isActive: { type: Boolean, default: true },
  }],
  investmentReferralSettings: {
    maxDepth: { type: Number, default: 4, min: 0, max: 4 },
    teamA: { type: Number, default: 0, min: 0, max: 100 },
    teamB: { type: Number, default: 0, min: 0, max: 100 },
    teamC: { type: Number, default: 0, min: 0, max: 100 },
    teamD: { type: Number, default: 0, min: 0, max: 100 },
  },
  vipSettings: {
    enabled: { type: Boolean, default: false },
    minimumSpend: { type: Number, default: 0, min: 0 },
    referralUpliftPercent: { type: Number, default: 0, min: 0, max: 100 },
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
