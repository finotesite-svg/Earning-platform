const express = require("express");
const router = express.Router();
const WithdrawalRequest = require("../models/WithdrawalRequest");
const User = require("../models/User");
const SystemSetting = require("../models/SystemSetting");
const LedgerEntry = require("../models/LedgerEntry");
const PaymentEvent = require("../models/PaymentEvent");
const Notification = require("../models/Notification");
const authMiddleware = require("../middleware/authMiddleware");
const { withdrawalLimiter } = require("../middleware/rateLimitMiddleware");
const withMongoTransaction = require("../utils/withMongoTransaction");
const validateBody = require("../middleware/validateBody");
const { financialSchemas } = require("../validation/requestSchemas");
const {
  getEffectiveDailyWithdrawalLimit,
  isWithdrawalCooling,
  sendTelegramMessage,
  shouldBlockUnverifiedWithdrawal,
} = require("../services/telegramBot");

function getAddisDateStarts(now) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Addis_Ababa",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    day: new Date(`${values.year}-${values.month}-${values.day}T00:00:00+03:00`),
    month: new Date(`${values.year}-${values.month}-01T00:00:00+03:00`),
  };
}

// Request withdrawal
router.post(
  "/request",
  withdrawalLimiter,
  authMiddleware,
  validateBody(financialSchemas.withdrawal),
  async (req, res) => {
  try {
    const { amount, paymentMethod, accountNumber } = req.body;
    const parsedAmount = Number(amount);
    const numericAmount = Number(parsedAmount.toFixed(2));
    if (
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      Math.abs(parsedAmount - numericAmount) > 0.000001
    ) {
      return res.status(400).json({ message: "Enter a valid withdrawal amount." });
    }
    if (!["telebirr", "bank"].includes(paymentMethod) || !accountNumber?.trim()) {
      return res.status(400).json({
        message: "A valid payment method and account number are required.",
      });
    }
    const userId = req.user.userId;
    const idempotencyKey = req.get("Idempotency-Key");
    if (!idempotencyKey || idempotencyKey.length > 128) {
      return res.status(400).json({ message: "A valid Idempotency-Key header is required." });
    }

    const { withdrawal, balance, replayed, telegramId } = await withMongoTransaction(async (session) => {
      const previous = await WithdrawalRequest.findOne({ userId, idempotencyKey }).session(session);
      if (previous) {
        const currentUser = await User.findById(userId).select("balance +telegramId").session(session);
        return {
          withdrawal: previous,
          balance: currentUser?.balance ?? 0,
          replayed: true,
          telegramId: currentUser?.telegramId,
        };
      }
      const currentUser = await User.findById(userId)
        .select("telegramVerifiedAt withdrawalCoolingUntil +telegramId")
        .session(session);
      if (!currentUser) {
        const error = new Error("User not found.");
        error.statusCode = 404;
        throw error;
      }
      const telegramVerified = Boolean(currentUser.telegramVerifiedAt);
      const settings = await SystemSetting.findOne({ key: "platform" }).session(session);
      if (shouldBlockUnverifiedWithdrawal(settings, currentUser)) {
        const error = new Error("Verify your account with Telegram before requesting a withdrawal. Open the Telegram verification screen in your account.");
        error.statusCode = 403;
        throw error;
      }
      if (isWithdrawalCooling(currentUser.withdrawalCoolingUntil)) {
        const error = new Error(
          `Withdrawals are temporarily on hold until ${currentUser.withdrawalCoolingUntil.toISOString()}.`,
        );
        error.statusCode = 403;
        throw error;
      }
      const approvedAccount = await User.findOne({
        _id: userId,
        paymentAccounts: {
          $elemMatch: {
            method: paymentMethod,
            accountNumber: accountNumber.trim(),
            status: "Approved",
          },
        },
      }).session(session);
      const account = approvedAccount?.paymentAccounts.find(
        (item) =>
          item.method === paymentMethod &&
          item.accountNumber === accountNumber.trim() &&
          item.status === "Approved",
      );
      if (!account) {
        const error = new Error("Select an approved payment account from your profile.");
        error.statusCode = 400;
        throw error;
      }

      if (numericAmount < (settings?.minWithdrawal ?? 0)) {
        const error = new Error(`Minimum withdrawal is ${settings.minWithdrawal} ETB.`);
        error.statusCode = 400;
        throw error;
      }
      const dateStarts = getAddisDateStarts(new Date());
      const recentRequests = await WithdrawalRequest.find({
        userId,
        status: { $ne: "Rejected" },
        createdAt: { $gte: dateStarts.month },
      }).select("amount createdAt").session(session);
      const dailyTotal = recentRequests
        .filter((request) => request.createdAt >= dateStarts.day)
        .reduce((sum, request) => sum + request.amount, 0);
      const monthlyTotal = recentRequests.reduce((sum, request) => sum + request.amount, 0);
      const dailyLimit = getEffectiveDailyWithdrawalLimit(
        settings?.dailyWithdrawalLimit ?? 0,
        settings?.unverifiedDailyWithdrawLimitMinor ?? 0,
        telegramVerified,
      );
      if (
        dailyLimit > 0 &&
        dailyTotal + numericAmount > dailyLimit
      ) {
        const error = new Error(
          `Daily withdrawal limit is ${dailyLimit} ETB.`,
        );
        error.statusCode = 400;
        throw error;
      }
      if (
        settings?.monthlyWithdrawalLimit > 0 &&
        monthlyTotal + numericAmount > settings.monthlyWithdrawalLimit
      ) {
        const error = new Error(
          `Monthly withdrawal limit is ${settings.monthlyWithdrawalLimit} ETB.`,
        );
        error.statusCode = 400;
        throw error;
      }
      const feeAmount = Number(
        ((numericAmount * (settings?.platformFee ?? 0)) / 100).toFixed(2),
      );
      const totalDeduction = numericAmount + feeAmount;
      const user = await User.findOneAndUpdate(
        { _id: userId, balance: { $gte: totalDeduction } },
        { $inc: { balance: -totalDeduction } },
        { new: true, session },
      );
      if (!user) {
        const userExists = await User.exists({ _id: userId }).session(session);
        const error = new Error(userExists ? "Insufficient balance." : "User not found.");
        error.statusCode = userExists ? 400 : 404;
        throw error;
      }
      const riskFlags = [];
      if (numericAmount >= Math.max(5000, (settings?.minWithdrawal ?? 0) * 10)) {
        riskFlags.push("high_amount");
      }
      if (numericAmount >= (user.balance + totalDeduction) * 0.8) {
        riskFlags.push("high_balance_share");
      }
      if (recentRequests.filter((request) => request.createdAt >= dateStarts.day).length >= 2) {
        riskFlags.push("rapid_withdrawals");
      }

      const [withdrawal] = await WithdrawalRequest.create([{
        userId,
        amount: numericAmount,
        feeAmount: feeAmount,
        paymentMethod,
        accountNumber: accountNumber.trim(),
        accountName: account.accountName,
        idempotencyKey,
        riskFlags,
        status: "Pending",
      }], { session });
      await LedgerEntry.create([{
        userId,
        type: "withdrawal",
        amount: numericAmount,
        transactionKey: `withdrawal:${withdrawal._id}`,
        reference: { withdrawalRequestId: withdrawal._id },
      }, {
        userId,
        type: "fee",
        amount: feeAmount,
        transactionKey: `withdrawal-fee:${withdrawal._id}`,
        reference: { withdrawalRequestId: withdrawal._id },
      }], { session });
      await PaymentEvent.create([{
        userId,
        withdrawalRequestId: withdrawal._id,
        event: "initiated",
        amount: numericAmount,
        metadata: { paymentMethod, accountNumber: accountNumber.trim() },
      }], { session });
      await Notification.create([{
        userId,
        title: "Withdrawal requested",
        message: `Your withdrawal request for ${numericAmount.toFixed(2)} ETB was submitted.`,
      }], { session });
      return {
        withdrawal,
        balance: user.balance,
        replayed: false,
        telegramId: currentUser.telegramId,
      };
    });

    if (!replayed && telegramId) {
      try {
        await sendTelegramMessage(
          telegramId,
          `Your withdrawal request for ${numericAmount.toFixed(2)} ETB was submitted.`,
        );
      } catch (notificationError) {
        console.error("Withdrawal Telegram notification failed:", notificationError.name || "Error");
      }
    }
    res.status(replayed ? 200 : 201).json({
      message: replayed ? "Existing withdrawal request returned." : "Withdrawal request submitted successfully.",
      withdrawal,
      balance,
    });
  } catch (error) {
    console.error("Withdrawal request error:", error);
    if (error.code === 11000) {
      const idempotencyKey = req.get("Idempotency-Key");
      const withdrawal = await WithdrawalRequest.findOne({
        userId: req.user.userId,
        idempotencyKey,
      });
      if (withdrawal) {
        const user = await User.findById(req.user.userId).select("balance");
        return res.status(200).json({
          message: "Existing withdrawal request returned.",
          withdrawal,
          balance: user?.balance ?? 0,
        });
      }
    }
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to submit the withdrawal request.",
    });
  }
  },
);

// Get user's withdrawal history
router.get("/my-requests", authMiddleware, async (req, res) => {
  try {
    const requests = await WithdrawalRequest.find({ userId: req.user.userId })
      .sort({ createdAt: -1 })
      .select("amount feeAmount paymentMethod accountNumber paymentReference status createdAt");
    res.json(requests);
  } catch (error) {
    console.error("Withdrawal history error:", error);
    res.status(500).json({ message: "Unable to load withdrawal history." });
  }
});

module.exports = router;
