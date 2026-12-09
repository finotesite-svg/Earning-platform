const User = require("../models/User");
const Referral = require("../models/Referral");
const LedgerEntry = require("../models/LedgerEntry");
const Notification = require("../models/Notification");
const VipMembership = require("../models/VipMembership");
const { getVipSettings } = require("./vipMembership");

const LEVELS = [
  { key: "teamA", label: "A" },
  { key: "teamB", label: "B" },
  { key: "teamC", label: "C" },
  { key: "teamD", label: "D" },
];

const roundMoney = (value) => Math.round(value * 100) / 100;
const floorMoney = (value) => Math.floor((value + Number.EPSILON) * 100) / 100;

async function creditInvestmentReferralCommissions({
  purchaser,
  investment,
  purchaseAmount,
  platformSettings,
  session,
}) {
  const referralSettings = platformSettings?.investmentReferralSettings || {};
  const configuredDepth = Number(referralSettings.maxDepth);
  const maxDepth = Number.isInteger(configuredDepth)
    ? Math.max(0, Math.min(configuredDepth, LEVELS.length))
    : LEVELS.length;
  const vipSettings = getVipSettings(platformSettings);
  let child = purchaser;

  for (let index = 0; index < maxDepth; index += 1) {
    if (!child.referredBy) break;

    const level = LEVELS[index];
    const referral = await Referral.findOne({
      referredUserId: child._id,
      referrerId: child.referredBy,
    }).session(session);
    if (!referral || referral.status !== "Active") break;

    const referrer = await User.findById(child.referredBy).session(session);
    if (!referrer || referrer.role !== "user") break;

    const ratePercent = Number(referralSettings[level.key] || 0);
    if (referrer.isActive && ratePercent > 0) {
      const baseAmount = floorMoney((purchaseAmount * ratePercent) / 100);
      const membership = vipSettings.enabled
        ? await VipMembership.findOne({
          userId: referrer._id,
          status: "Approved",
        }).session(session)
        : null;
      const vipUpliftPercent = membership ? vipSettings.referralUpliftPercent : 0;
      const vipUpliftAmount = floorMoney((baseAmount * vipUpliftPercent) / 100);
      const commissionAmount = roundMoney(baseAmount + vipUpliftAmount);
      const transactionKey =
        `investment-referral-commission:${investment._id}:team-${level.label}`;
      const existingEntry = await LedgerEntry.findOne({ transactionKey }).session(session);

      if (!existingEntry && commissionAmount > 0) {
        referrer.balance = roundMoney(Number(referrer.balance || 0) + commissionAmount);
        await referrer.save({ session });
        await LedgerEntry.create([{
          userId: referrer._id,
          type: "referral_bonus",
          amount: commissionAmount,
          transactionKey,
          reference: {
            source: "investment_purchase",
            investmentId: investment._id,
            productId: investment.productId,
            productName: investment.productName,
            purchaserId: purchaser._id,
            level: level.label,
            ratePercent,
            baseAmount,
            vipUpliftAmount,
            vipUpliftPercent,
          },
        }], { session });
        await Notification.create([{
          userId: referrer._id,
          title: `Team ${level.label} investment commission`,
          message: `${commissionAmount.toFixed(2)} ETB was credited after a referred member purchased ${investment.productName}.`,
        }], { session });
      }
    }

    child = referrer;
  }

}

module.exports = {
  creditInvestmentReferralCommissions,
};
