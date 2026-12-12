const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const router = express.Router();
const User = require("../models/User");
const Referral = require("../models/Referral");
const Notification = require("../models/Notification");
const SystemSetting = require("../models/SystemSetting");
const LedgerEntry = require("../models/LedgerEntry");
const DepositRequest = require("../models/DepositRequest");
const PaymentReservation = require("../models/PaymentReservation");
const AuditLog = require("../models/AuditLog");
const Product = require("../models/Product");
const VipMembership = require("../models/VipMembership");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const withMongoTransaction = require("../utils/withMongoTransaction");
const {
  listAgentPaymentOptions,
  releaseReservation,
  reserveAgentPayment,
  toMinorUnits,
} = require("../services/agentCapacity");
const { getVipSettings, getVipSpend } = require("../services/vipMembership");
const AuthSession = require("../models/AuthSession");
const { clearAuthCookies } = require("../utils/authCookies");
const { isStrongPassword, passwordPolicyMessage } = require("../utils/passwordPolicy");
const validateBody = require("../middleware/validateBody");
const { financialSchemas } = require("../validation/requestSchemas");
const defaultRechargeTiers = require("../config/defaultRechargeTiers");
const defaultSiteContent = require("../config/defaultSiteContent");
const { isTaskPlanPurchasesEnabled } = require("../config/investmentCyclePolicy");
const {
  getCoolingUntil,
  sendTelegramMessage,
} = require("../services/telegramBot");
const {
  deleteEvidence,
  registerReceiptFingerprint,
  storeEvidence,
} = require("../services/receiptEvidence");

router.use(authMiddleware);

router.get("/site-content", async (_req, res) => {
  try {
    const settings = await SystemSetting.findOne({ key: "platform" })
      .select("siteContent announcements")
      .lean();
    const announcements = (settings?.announcements || [])
      .filter((announcement) => announcement.isActive)
      .map(({ _id, title, message }) => ({ _id, title, message }));
    res.json({
      siteContent: { ...defaultSiteContent, ...settings?.siteContent },
      announcements,
    });
  } catch (error) {
    console.error("Site content load error:", error);
    res.status(500).json({ message: "Unable to load site content." });
  }
});

const activeRechargeTiers = (settings) => {
  const tiers = Array.isArray(settings?.rechargeCommissionTiers)
    ? settings.rechargeCommissionTiers
    : defaultRechargeTiers;
  return tiers.filter((tier) => tier.isActive !== false);
};
const normalizePaymentReference = (reference) => reference.trim().toUpperCase();

async function recordPayoutAccountChange(user, change) {
  const message = `A payout account was ${change}. Withdrawals are temporarily on hold.`;
  await Promise.all([
    AuditLog.create({
      actorId: user._id,
      action: "payout_account_changed",
      targetType: "User",
      targetId: user._id,
      details: { change, withdrawalCoolingUntil: user.withdrawalCoolingUntil },
    }),
    Notification.create({
      userId: user._id,
      title: "Payout account changed",
      message,
    }),
  ]);
  if (!user.telegramId) return;
  try {
    await sendTelegramMessage(user.telegramId, message);
  } catch (error) {
    console.error("Payout account Telegram notification failed:", error.name || "Error");
  }
}

function getWealthDateRange(period, now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (period === "all_time") return { start: null, end: now };
  if (period === "today") return { start: new Date(today), end: now };
  if (period === "yesterday") {
    return { start: new Date(today - 86400000), end: new Date(today) };
  }
  if (period === "this_week") {
    const weekday = new Date(today).getUTCDay();
    return { start: new Date(today - ((weekday + 6) % 7) * 86400000), end: now };
  }
  if (period === "this_month") {
    return {
      start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
      end: now,
    };
  }
  return null;
}

router.get("/me", async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select(
      "name phone balance role referralCode dailyStreak lastDailyClaimAt",
    );
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json({ user });
  } catch (error) {
    res.status(500).json({ message: "Unable to load profile." });
  }
});

router.patch("/me", async (req, res) => {
  try {
    const { name, phone } = req.body;
    if (!name?.trim() || !phone?.trim()) {
      return res.status(400).json({ message: "Name and phone are required." });
    }

    const duplicate = await User.findOne({
      phone: phone.trim(),
      _id: { $ne: req.user.userId },
    });
    if (duplicate) {
      return res.status(409).json({ message: "Phone number is already in use." });
    }

    const currentUser = await User.findById(req.user.userId).select("phone");
    if (!currentUser) return res.status(404).json({ message: "User not found." });
    const phoneChanged = currentUser.phone !== phone.trim();
    const update = {
      $set: { name: name.trim(), phone: phone.trim() },
    };
    if (phoneChanged) {
      update.$set.isVerified = false;
      update.$unset = {
        telegramVerifiedAt: 1,
        telegramVerificationChallengeExpiresAt: 1,
      };
    }
    const user = await User.findByIdAndUpdate(
      req.user.userId,
      update,
      { new: true, runValidators: true },
    ).select("name phone balance role referralCode telegramVerifiedAt");
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json({ user });
  } catch (error) {
    res.status(500).json({ message: "Unable to update profile." });
  }
});

router.patch("/me/password", async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !isStrongPassword(newPassword)) {
      return res.status(400).json({
        message: `Current password and a valid new password are required. ${passwordPolicyMessage}`,
      });
    }
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: "User not found." });
    if (!(await bcrypt.compare(currentPassword, user.password))) {
      return res.status(400).json({ message: "Current password is incorrect." });
    }
    user.password = await bcrypt.hash(newPassword, await bcrypt.genSalt(12));
    await user.save();
    await AuthSession.updateMany(
      { userId: req.user.userId, _id: { $ne: req.user.sessionId }, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    res.json({ message: "Password updated successfully." });
  } catch (error) {
    res.status(500).json({ message: "Unable to update password." });
  }
});

router.get("/me/sessions", async (req, res) => {
  try {
    const sessions = await AuthSession.find({
      userId: req.user.userId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .select("deviceLabel createdAt lastSeenAt expiresAt")
      .sort({ lastSeenAt: -1 })
      .lean();
    res.json(sessions.map((session) => ({
      ...session,
      isCurrent: String(session._id) === String(req.user.sessionId),
    })));
  } catch (error) {
    res.status(500).json({ message: "Unable to load active sessions." });
  }
});

router.delete("/me/sessions/:id", async (req, res) => {
  try {
    const session = await AuthSession.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.userId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { new: true },
    );
    if (!session) return res.status(404).json({ message: "Session not found." });
    const isCurrent = String(session._id) === String(req.user.sessionId);
    if (isCurrent) clearAuthCookies(res);
    res.json({ message: "Session revoked.", currentSession: isCurrent });
  } catch (error) {
    res.status(500).json({ message: "Unable to revoke session." });
  }
});

router.get("/me/payment-accounts", async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select("paymentAccounts");
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json(user.paymentAccounts || []);
  } catch (error) {
    res.status(500).json({ message: "Unable to load payment accounts." });
  }
});

router.get("/recharge-tiers", async (req, res) => {
  try {
    const settings = await SystemSetting.findOne({ key: "platform" }).select(
      "rechargeCommissionTiers",
    );
    res.json(activeRechargeTiers(settings));
  } catch (error) {
    res.status(500).json({ message: "Unable to load recharge options." });
  }
});

router.get("/agent-payment-options", authorizeRoles("user"), async (req, res) => {
  try {
    const amountMinor = Number(req.query.amountMinor);
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const paymentMethod = req.query.paymentMethod;
    res.json(await listAgentPaymentOptions(amountMinor, page, limit, paymentMethod));
  } catch (error) {
    console.error("Agent payment options error:", error);
    res.status(500).json({ message: "Unable to load collection-agent options." });
  }
});

router.post(
  "/agent-payment-reservations",
  authorizeRoles("user"),
  validateBody(financialSchemas.agentPaymentReservation),
  async (req, res) => {
    try {
      const { amountMinor, paymentMethod, agentId } = req.body;
      if (agentId && !mongoose.isValidObjectId(agentId)) {
        return res.status(400).json({ message: "Invalid collection agent." });
      }
      const result = await reserveAgentPayment({
        userId: req.user.userId,
        amountMinor,
        paymentMethod,
        requestedAgentId: agentId,
      });
      res.status(201).json({
        message: "Payment destination reserved. The reservation expires automatically.",
        reservation: result.reservation,
        agent: result.agent,
      });
    } catch (error) {
      console.error("Agent payment reservation error:", error);
      if (error.code === 11000) {
        return res.status(409).json({
          message: "Unable to reserve the selected agent. Refresh and try again.",
        });
      }
      res.status(error.statusCode || 500).json({
        message: error.statusCode
          ? error.message
          : "Unable to reserve a collection agent.",
      });
    }
  },
);

router.delete("/agent-payment-reservations/:id", authorizeRoles("user"), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid payment reservation." });
    }
    await releaseReservation({
      userId: req.user.userId,
      reservationId: req.params.id,
    });
    res.json({ message: "Payment reservation cancelled and capacity released." });
  } catch (error) {
    console.error("Agent payment reservation cancellation error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode
        ? error.message
        : "Unable to cancel the payment reservation.",
    });
  }
});

router.get("/withdrawal-policy", async (_req, res) => {
  try {
    const [settings, user] = await Promise.all([
      SystemSetting.findOne({ key: "platform" }).select(
        "minWithdrawal dailyWithdrawalLimit monthlyWithdrawalLimit platformFee withdrawalRequiresVerification unverifiedDailyWithdrawLimitMinor",
      ),
      User.findById(_req.user.userId).select("telegramVerifiedAt withdrawalCoolingUntil"),
    ]);
    const coolingUntil = user?.withdrawalCoolingUntil;
    res.json({
      minWithdrawal: settings?.minWithdrawal ?? 200,
      dailyLimit: settings?.dailyWithdrawalLimit ?? 0,
      monthlyLimit: settings?.monthlyWithdrawalLimit ?? 0,
      platformFeePercent: settings?.platformFee ?? 5,
      requiresVerification: Boolean(settings?.withdrawalRequiresVerification),
      isVerified: Boolean(user?.telegramVerifiedAt),
      unverifiedDailyLimitMinor: settings?.unverifiedDailyWithdrawLimitMinor ?? 0,
      withdrawalCoolingUntil: coolingUntil && coolingUntil > new Date()
        ? coolingUntil
        : null,
    });
  } catch (error) {
    console.error("Withdrawal policy load error:", error);
    res.status(500).json({ message: "Unable to load withdrawal limits." });
  }
});

router.post("/deposits", validateBody(financialSchemas.deposit), async (req, res) => {
  let evidenceAsset;
  let evidenceCommitted = false;
  try {
    const {
      amount,
      paymentMethod,
      reference,
      paymentEvidence,
      investmentProductId,
      reservationId,
    } = req.body;
    const numericAmount = Number(amount);
    const hasTaskPlanProductId =
      investmentProductId !== undefined &&
      investmentProductId !== null &&
      investmentProductId !== "";
    if (
      hasTaskPlanProductId &&
      (typeof investmentProductId !== "string" ||
        !mongoose.Types.ObjectId.isValid(investmentProductId))
    ) {
      return res.status(400).json({ message: "Invalid task plan." });
    }
    if (hasTaskPlanProductId && !isTaskPlanPurchasesEnabled()) {
      return res.status(503).json({
        message: "Task plan purchases are paused.",
      });
    }
    if (
      !Number.isFinite(numericAmount) ||
      numericAmount <= 0 ||
      !["telebirr", "bank"].includes(paymentMethod) ||
      !reference?.trim() ||
      !paymentEvidence
    ) {
      return res.status(400).json({
        message: "Enter a valid amount, payment method, and payment reference.",
      });
    }
    if (!reservationId) {
      return res.status(400).json({
        message: "Agent collection is required. Reserve an available agent before submitting payment evidence.",
      });
    }
    if (!mongoose.isValidObjectId(reservationId)) {
      return res.status(400).json({ message: "Invalid payment reservation." });
    }
    if (reference.trim().length > 120) {
      return res.status(400).json({ message: "Payment reference is too long." });
    }
    if (
      typeof paymentEvidence !== "string" ||
      paymentEvidence.length > 1400000 ||
      !/^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,[a-z0-9+/]+=*$/i.test(paymentEvidence)
    ) {
      return res.status(400).json({
        message: "Upload a valid image or PDF payment receipt smaller than 1 MB.",
      });
    }
    const settings = await SystemSetting.findOne({ key: "platform" }).select(
      "rechargeCommissionTiers",
    );
    const tier = activeRechargeTiers(settings).find(
      (item) => Number(item.amount) === numericAmount,
    );
    let taskPlanProduct = null;
    if (hasTaskPlanProductId) {
      taskPlanProduct = await Product.findOne({
        _id: investmentProductId,
        isActive: true,
        taskPlanEnabled: true,
      }).select("_id name price taskPlanPriceMinor");
      if (!taskPlanProduct) {
        return res.status(404).json({ message: "Task plan not found." });
      }
      if (Number(taskPlanProduct.taskPlanPriceMinor) / 100 !== numericAmount) {
        return res.status(400).json({
          message: "Recharge amount must match the current task plan price.",
        });
      }
    }
    if (!tier && !taskPlanProduct) {
      return res.status(400).json({
        message: "Choose one of the configured recharge amounts.",
      });
    }

    const originalReference = reference.trim();
    const normalizedReference = normalizePaymentReference(originalReference);
    const amountMinor = toMinorUnits(numericAmount);
    if (!amountMinor || Math.abs(numericAmount - amountMinor / 100) > 0.0000001) {
      return res.status(400).json({ message: "Enter an amount with at most two decimal places." });
    }
    evidenceAsset = await storeEvidence(paymentEvidence, "customer-payment");
    const depositFields = {
      userId: req.user.userId,
      amount: numericAmount,
      amountMinor,
      userBonus: Number((numericAmount * (tier?.bonusRate || 0) / 100).toFixed(2)),
      bonusRate: tier?.bonusRate || 0,
      investmentProductId: taskPlanProduct?._id,
      investmentProductName: taskPlanProduct?.name,
      paymentMethod,
      paymentEvidenceUrl: evidenceAsset.url,
      paymentEvidenceStorageKey: evidenceAsset.key,
      paymentEvidenceContentType: evidenceAsset.contentType,
      reference: originalReference,
      originalReference,
      normalizedReference,
    };
    const deposit = await withMongoTransaction(async (session) => {
      const reservation = await PaymentReservation.findOneAndUpdate(
        {
          _id: reservationId,
          userId: req.user.userId,
          status: "Reserved",
          expiresAt: { $gt: new Date() },
          amountMinor,
          "collectionAccount.method": paymentMethod,
        },
        { $set: { status: "PaymentSubmitted" } },
        { new: true, session },
      );
      if (!reservation) {
        const error = new Error("Payment reservation expired or no longer matches this payment. Reserve an agent again.");
        error.statusCode = 409;
        throw error;
      }
      const agent = await User.findOne({
        _id: reservation.agentId,
        role: "support_agent",
        isActive: true,
        "agentProfile.status": "active",
        "collectionAccount.status": "Approved",
      }).select("_id").session(session);
      if (!agent) {
        const error = new Error("This collection agent is no longer available. Reserve another agent and try again.");
        error.statusCode = 409;
        throw error;
      }
      const [created] = await DepositRequest.create([{
        ...depositFields,
        collectionAgentId: reservation.agentId,
        paymentReservationId: reservation._id,
        collectionStatus: "Awaiting Collection",
      }], { session });
      await registerReceiptFingerprint({
        hash: evidenceAsset.hash,
        recordType: "customer_payment",
        recordId: created._id,
        agentId: reservation.agentId,
        session,
      });
      reservation.depositRequestId = created._id;
      await reservation.save({ session });
      await AuditLog.create([{
        actorId: req.user.userId,
        action: "agent_deposit_payment_submitted",
        targetType: "DepositRequest",
        targetId: created._id,
        details: {
          reservationId: reservation._id,
          agentId: reservation.agentId,
          amountMinor,
        },
      }], { session });
      return created;
    });
    evidenceCommitted = true;
    res.status(201).json({
      message: "Deposit submitted for admin approval.",
      deposit: {
        _id: deposit._id,
        orderId: deposit.orderId,
        amount: deposit.amount,
        amountMinor: deposit.amountMinor,
        status: deposit.status,
        collectionStatus: deposit.collectionStatus,
        createdAt: deposit.createdAt,
      },
    });
  } catch (error) {
    if (evidenceAsset && !evidenceCommitted) {
      try {
        await deleteEvidence(evidenceAsset.key);
      } catch (cleanupError) {
        console.error("Customer receipt cleanup failed:", cleanupError.name);
      }
    }
    if (error.code === 11000) {
      return res.status(409).json({
        message: "This payment reference or receipt image has already been submitted.",
      });
    }
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    console.error("Deposit submission error:", error.name);
    res.status(500).json({ message: "Unable to submit deposit." });
  }
});

router.get("/deposits", async (req, res) => {
  try {
    const deposits = await DepositRequest.find({ userId: req.user.userId })
      .select("-paymentEvidence -paymentEvidenceStorageKey -paymentEvidenceUrl -collectionEvidence -collectionEvidenceStorageKey -collectionEvidenceUrl")
      .sort({ createdAt: -1 })
      .limit(100);
    res.json(deposits);
  } catch (error) {
    res.status(500).json({ message: "Unable to load recharge history." });
  }
});

router.post("/me/payment-accounts", async (req, res) => {
  try {
    const { method, accountNumber, accountName } = req.body;
    const trimmedAccount = accountNumber?.trim();
    const trimmedAccountName = accountName?.trim();
    if (!["telebirr", "bank"].includes(method) || !trimmedAccount || !trimmedAccountName) {
      return res.status(400).json({
        message: "Choose Telebirr or CBE and provide the account number and owner name.",
      });
    }
    if (trimmedAccount.length > 64) {
      return res.status(400).json({ message: "Account number is too long." });
    }
    if (trimmedAccountName.length > 120) {
      return res.status(400).json({ message: "Account owner name is too long." });
    }

    const user = await User.findById(req.user.userId).select("+telegramId");
    if (!user) return res.status(404).json({ message: "User not found." });
    if (
      user.paymentAccounts.some(
        (account) =>
          account.method === method && account.accountNumber === trimmedAccount,
      )
    ) {
      return res.status(409).json({ message: "This payment account is already saved." });
    }
    if (user.paymentAccounts.length >= 5) {
      return res.status(400).json({ message: "You can save up to five payment accounts." });
    }

    user.paymentAccounts.push({
      method,
      accountNumber: trimmedAccount,
      accountName: trimmedAccountName,
      status: "Pending",
    });
    const settings = await SystemSetting.findOne({ key: "platform" })
      .select("withdrawalCoolingHours");
    const changedAt = new Date();
    user.withdrawalCoolingUntil = getCoolingUntil(
      changedAt,
      settings?.withdrawalCoolingHours ?? 24,
      user.withdrawalCoolingUntil,
    );
    await user.save();
    await recordPayoutAccountChange(user, "added");
    res.status(201).json({
      message: "Payment account submitted for admin approval.",
      paymentAccounts: user.paymentAccounts,
    });
  } catch (error) {
    console.error("Payout account creation error:", error.name || "Error");
    res.status(500).json({ message: "Unable to save payment account." });
  }
});

router.patch("/me/payment-accounts/:id", async (req, res) => {
  try {
    const { method, accountNumber, accountName } = req.body;
    const trimmedAccount = accountNumber?.trim();
    const trimmedAccountName = accountName?.trim();
    if (!["telebirr", "bank"].includes(method) || !trimmedAccount || !trimmedAccountName) {
      return res.status(400).json({
        message: "Choose Telebirr or CBE and provide the account number and owner name.",
      });
    }
    if (trimmedAccount.length > 64) {
      return res.status(400).json({ message: "Account number is too long." });
    }
    if (trimmedAccountName.length > 120) {
      return res.status(400).json({ message: "Account owner name is too long." });
    }

    const user = await User.findById(req.user.userId).select("+telegramId");
    if (!user) return res.status(404).json({ message: "User not found." });
    const account = user.paymentAccounts.id(req.params.id);
    if (!account) return res.status(404).json({ message: "Payment account not found." });
    if (
      user.paymentAccounts.some(
        (item) =>
          String(item._id) !== String(account._id) &&
          item.method === method &&
          item.accountNumber === trimmedAccount,
      )
    ) {
      return res.status(409).json({ message: "This payment account is already saved." });
    }

    account.method = method;
    account.accountNumber = trimmedAccount;
    account.accountName = trimmedAccountName;
    account.status = "Pending";
    account.reviewedBy = undefined;
    account.reviewedAt = undefined;
    account.rejectionReason = undefined;
    const settings = await SystemSetting.findOne({ key: "platform" })
      .select("withdrawalCoolingHours");
    const changedAt = new Date();
    user.withdrawalCoolingUntil = getCoolingUntil(
      changedAt,
      settings?.withdrawalCoolingHours ?? 24,
      user.withdrawalCoolingUntil,
    );
    await user.save();
    await recordPayoutAccountChange(user, "updated");
    res.json({
      message: "Payment account updated and submitted for admin approval.",
      paymentAccounts: user.paymentAccounts,
    });
  } catch (error) {
    console.error("Payout account update error:", error.name || "Error");
    res.status(500).json({ message: "Unable to update payment account." });
  }
});

router.delete("/me/payment-accounts/:id", async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select("+telegramId");
    if (!user) return res.status(404).json({ message: "User not found." });
    const account = user.paymentAccounts.id(req.params.id);
    if (!account) return res.status(404).json({ message: "Payment account not found." });
    account.deleteOne();
    const settings = await SystemSetting.findOne({ key: "platform" })
      .select("withdrawalCoolingHours");
    const changedAt = new Date();
    user.withdrawalCoolingUntil = getCoolingUntil(
      changedAt,
      settings?.withdrawalCoolingHours ?? 24,
      user.withdrawalCoolingUntil,
    );
    await user.save();
    await recordPayoutAccountChange(user, "removed");
    res.json({ message: "Payment account removed.", paymentAccounts: user.paymentAccounts });
  } catch (error) {
    console.error("Payout account removal error:", error.name || "Error");
    res.status(500).json({ message: "Unable to remove payment account." });
  }
});

router.get("/referrals", async (req, res) => {
  try {
    const [referrals, rewards] = await Promise.all([
      Referral.find({ referrerId: req.user.userId })
        .populate("referredUserId", "name telegramVerifiedAt")
        .sort({ createdAt: -1 }),
      LedgerEntry.find({ userId: req.user.userId, type: "referral_bonus" })
        .sort({ createdAt: -1 })
        .limit(100)
        .select("amount createdAt reference"),
    ]);
    res.json({
      referrals: referrals.map((referral) => referral.toObject()),
      rewards,
    });
  } catch (error) {
    console.error("Referral dashboard error:", error);
    res.status(500).json({ message: "Unable to load referrals." });
  }
});

router.post("/daily-claim", async (req, res) => {
  try {
    const settings = await SystemSetting.findOne({ key: "platform" });
    const reward = Number(settings?.dailyBonus ?? 50);
    if (!Number.isFinite(reward) || reward < 0) {
      return res.status(500).json({ message: "The daily bonus is not configured correctly." });
    }
    const now = new Date();
    const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const user = await withMongoTransaction(async (session) => {
      const claimedUser = await User.findOneAndUpdate(
        {
          _id: req.user.userId,
          $or: [
            { lastDailyClaimAt: { $exists: false } },
            { lastDailyClaimAt: null },
            { lastDailyClaimAt: { $lte: cutoff } },
          ],
        },
        [{
          $set: {
            lastDailyClaimAt: now,
            balance: { $add: [{ $ifNull: ["$balance", 0] }, reward] },
            dailyStreak: { $add: [{ $ifNull: ["$dailyStreak", 0] }, 1] },
          },
        }],
        { returnDocument: "after", updatePipeline: true, session },
      ).select("balance dailyStreak lastDailyClaimAt");

      if (!claimedUser) {
        const error = new Error("Daily bonus has already been claimed. Please try again later.");
        error.statusCode = 429;
        throw error;
      }
      await LedgerEntry.create([{
        userId: req.user.userId,
        type: "daily_bonus",
        amount: reward,
        transactionKey: `daily-bonus:${req.user.userId}:${now.toISOString()}`,
        reference: { claimedAt: now },
      }], { session });
      await Notification.create([{
        userId: req.user.userId,
        title: "Daily bonus credited",
        message: `${reward.toFixed(2)} ETB was added to your balance.`,
      }], { session });
      return claimedUser;
    });
    res.json({
      message: "Daily bonus claimed.",
      reward,
      user: {
        balance: user.balance,
        dailyStreak: user.dailyStreak,
        lastDailyClaimAt: user.lastDailyClaimAt,
      },
    });
  } catch (error) {
    console.error("Daily bonus claim error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to claim daily bonus.",
    });
  }
});

router.get("/daily-rewards/history", async (req, res) => {
  try {
    const month = typeof req.query.month === "string" ? req.query.month : "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return res.status(400).json({ message: "Month must use YYYY-MM format." });
    }
    const [year, monthNumber] = month.split("-").map(Number);
    const monthStart = new Date(Date.UTC(year, monthNumber - 1, 1) - 3 * 60 * 60 * 1000);
    const nextMonthStart = new Date(Date.UTC(year, monthNumber, 1) - 3 * 60 * 60 * 1000);
    const days = await LedgerEntry.aggregate([
      {
        $match: {
          userId: new mongoose.Types.ObjectId(req.user.userId),
          type: "daily_bonus",
          createdAt: { $gte: monthStart, $lt: nextMonthStart },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: {
              date: "$createdAt",
              format: "%Y-%m-%d",
              timezone: "Africa/Addis_Ababa",
            },
          },
          amount: { $sum: "$amount" },
          claims: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);
    res.json({
      month,
      days,
      totalAmount: days.reduce((sum, day) => sum + day.amount, 0),
      totalClaims: days.reduce((sum, day) => sum + day.claims, 0),
    });
  } catch (error) {
    console.error("Daily reward history error:", error);
    res.status(500).json({ message: "Unable to load daily reward history." });
  }
});

router.get("/me/transactions", async (req, res) => {
  try {
    const query = { userId: req.user.userId };
    const { type, page = 1, limit = 50 } = req.query;
    
    // Finding #6: Add pagination with default limit of 50
    const pageNum = parseInt(page);
    const limitNum = Math.min(parseInt(limit), 100); // Cap at 100 per page
    const skip = (pageNum - 1) * limitNum;
    
    // Finding #5: Add fee_refund to valid types
    if (
      type &&
      [
        "deposit",
        "task_reward",
        "referral_bonus",
        "daily_bonus",
        "withdrawal",
        "withdrawal_refund",
        "fee",
        "fee_refund",
        "vip_commission",
        "vip_commission_reversal",
      ].includes(type)
    ) {
      query.type = type;
    }
    
    const [transactions, total] = await Promise.all([
      LedgerEntry.find(query).sort({ createdAt: -1 }).skip(skip).limit(limitNum),
      LedgerEntry.countDocuments(query)
    ]);
    
    res.json({ 
      transactions, 
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      }
    });

  } catch (error) {
    res.status(500).json({ message: "Unable to load transactions." });
  }
});

router.get("/wealth-summary", async (req, res) => {
  try {
    const period = typeof req.query.period === "string" ? req.query.period : "this_month";
    const range = getWealthDateRange(period);
    if (!range) {
      return res.status(400).json({ message: "Choose today, yesterday, this_week, this_month, or all_time." });
    }
    const userId = new mongoose.Types.ObjectId(req.user.userId);
    const dateMatch = range.start
      ? { createdAt: { $gte: range.start, $lte: range.end } }
      : {};
    const [
      user,
      pendingDeposits,
      pendingRewards,
      pendingWithdrawals,
      ledgerTotals,
      vipCommissionTotals,
      baseEarningTotals,
    ] =
      await Promise.all([
        User.findById(userId).select("balance"),
        DepositRequest.aggregate([
          { $match: { userId, status: "Pending", ...dateMatch } },
          { $group: { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } } },
        ]),
        TaskSubmission.aggregate([
          { $match: { userId, status: "Pending", ...dateMatch } },
          {
            $lookup: {
              from: "tasks",
              localField: "taskId",
              foreignField: "_id",
              as: "task",
            },
          },
          { $unwind: "$task" },
          {
            $group: {
              _id: null,
              amount: { $sum: "$task.reward" },
              count: { $sum: 1 },
            },
          },
        ]),
        WithdrawalRequest.aggregate([
          { $match: { userId, status: { $in: ["Pending", "Processing"] }, ...dateMatch } },
          { $group: { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } } },
        ]),
        LedgerEntry.aggregate([
          {
            $match: {
              userId,
              type: {
                $in: [
                  "task_reward",
                  "daily_bonus",
                  "referral_bonus",
                  "recharge_bonus",
                  "investment_return",
                  "vip_commission",
                  "vip_commission_reversal",
                  "withdrawal",
                  "withdrawal_refund",
                ],
              },
              ...dateMatch,
            },
          },
          { $group: { _id: "$type", amount: { $sum: "$amount" }, count: { $sum: 1 } } },
        ]),
        LedgerEntry.aggregate([
          {
            $match: {
              userId,
              ...dateMatch,
              $or: [
                { type: { $in: ["vip_commission", "vip_commission_reversal"] } },
                {
                  type: { $in: ["task_reward", "referral_bonus", "investment_return"] },
                  "reference.vipUpliftAmount": { $exists: true },
                },
              ],
            },
          },
          {
            $group: {
              _id: null,
              amount: {
                $sum: {
                  $cond: [
                    { $in: ["$type", ["vip_commission", "vip_commission_reversal"]] },
                    "$amount",
                    { $ifNull: ["$reference.vipUpliftAmount", 0] },
                  ],
                },
              },
            },
          },
        ]),
        LedgerEntry.aggregate([
          {
            $match: {
              userId,
              type: { $in: ["task_reward", "referral_bonus", "investment_return"] },
              ...dateMatch,
            },
          },
          {
            $group: {
              _id: "$type",
              amount: {
                $sum: {
                  $subtract: [
                    "$amount",
                    { $ifNull: ["$reference.vipUpliftAmount", 0] },
                  ],
                },
              },
            },
          },
        ]),
      ]);
    const amountFor = (type) =>
      Number(ledgerTotals.find((entry) => entry._id === type)?.amount || 0);
    const baseAmountFor = (type) =>
      Number(baseEarningTotals.find((entry) => entry._id === type)?.amount || 0);
    const earningsTypes = [
      "task_reward",
      "daily_bonus",
      "referral_bonus",
      "recharge_bonus",
      "investment_return",
      "vip_commission",
      "vip_commission_reversal",
    ];
    res.json({
      period,
      range: {
        start: range.start,
        end: range.end,
      },
      availableBalance: Number(user?.balance || 0),
      pendingDeposits: pendingDeposits[0] || { amount: 0, count: 0 },
      pendingRewards: pendingRewards[0] || { amount: 0, count: 0 },
      taskEarnings: baseAmountFor("task_reward"),
      dailyRewards: amountFor("daily_bonus"),
      referralRewards: baseAmountFor("referral_bonus"),
      investmentCycleCredits: baseAmountFor("investment_return"),
      rechargeBonuses: amountFor("recharge_bonus"),
      vipCommissions: Number(vipCommissionTotals[0]?.amount || 0),
      totalWithdrawals: Math.max(
        amountFor("withdrawal") - amountFor("withdrawal_refund"),
        0,
      ),
      pendingWithdrawals: pendingWithdrawals[0] || { amount: 0, count: 0 },
      historicalEarnings: earningsTypes.reduce((sum, type) => sum + amountFor(type), 0),
      depositedCapitalExcluded: true,
    });
  } catch (error) {
    console.error("Wealth summary error:", error);
    res.status(500).json({ message: "Unable to load wealth summary." });
  }
});

router.get("/vip", async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.userId);
    const [platformSettings, membership, spend] = await Promise.all([
      SystemSetting.findOne({ key: "platform" }).select("vipSettings"),
      VipMembership.findOne({ userId }).lean(),
      getVipSpend(userId),
    ]);
    const vipSettings = getVipSettings(platformSettings);
    const enabled = vipSettings.enabled && vipSettings.minimumSpend > 0;
    res.json({
      enabled,
      minimumSpend: vipSettings.minimumSpend,
      ...spend,
      remainingSpend: Math.max(vipSettings.minimumSpend - spend.totalSpend, 0),
      progressPercent: enabled
        ? Math.min((spend.totalSpend / vipSettings.minimumSpend) * 100, 100)
        : 0,
      commissionRates: {
        taskUpliftPercent: vipSettings.taskUpliftPercent,
        storeOrderCommissionPercent: vipSettings.storeOrderCommissionPercent,
        investmentReturnUpliftPercent: vipSettings.investmentReturnUpliftPercent,
      },
      membership,
    });
  } catch (error) {
    console.error("VIP status error:", error);
    res.status(500).json({ message: "Unable to load VIP membership status." });
  }
});

router.post("/vip/apply", async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.userId);
    const result = await withMongoTransaction(async (session) => {
      const platformSettings = await SystemSetting.findOne({ key: "platform" })
        .select("vipSettings")
        .session(session);
      const vipSettings = getVipSettings(platformSettings);
      if (!vipSettings.enabled || vipSettings.minimumSpend <= 0) {
        const error = new Error("VIP applications are not currently available.");
        error.statusCode = 409;
        throw error;
      }

      const spend = await getVipSpend(userId, session);
      if (spend.totalSpend < vipSettings.minimumSpend) {
        const error = new Error("You have not reached the required qualifying purchase amount.");
        error.statusCode = 409;
        throw error;
      }

      let membership = await VipMembership.findOne({ userId }).session(session);
      if (membership?.status === "Approved" || membership?.status === "Pending") {
        return { membership, alreadyApplied: true };
      }
      if (membership) {
        membership.status = "Pending";
        membership.appliedAt = new Date();
        membership.appliedSpend = spend.totalSpend;
        membership.reviewedBy = undefined;
        membership.reviewedAt = undefined;
        membership.reviewNote = "";
        membership.history.push({
          status: "Pending",
          actorId: userId,
          spendSnapshot: spend.totalSpend,
        });
        await membership.save({ session });
      } else {
        [membership] = await VipMembership.create([{
          userId,
          status: "Pending",
          appliedSpend: spend.totalSpend,
          history: [{
            status: "Pending",
            actorId: userId,
            spendSnapshot: spend.totalSpend,
          }],
        }], { session });
      }
      await Notification.create([{
        userId,
        title: "VIP application submitted",
        message: "Your VIP membership application is waiting for administrator review.",
      }], { session });
      return { membership, alreadyApplied: false };
    });
    res.status(result.alreadyApplied ? 200 : 201).json({
      message: result.alreadyApplied
        ? "Your VIP membership application is already being reviewed or has been approved."
        : "Your VIP membership application was submitted for administrator review.",
      membership: result.membership,
    });
  } catch (error) {
    if (error.code === 11000) {
      const membership = await VipMembership.findOne({ userId: req.user.userId });
      if (membership && ["Pending", "Approved"].includes(membership.status)) {
        return res.status(200).json({
          message: "Your VIP membership application is already being reviewed or has been approved.",
          membership,
        });
      }
    }
    console.error("VIP application error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to submit VIP application.",
    });
  }
});

module.exports = router;
