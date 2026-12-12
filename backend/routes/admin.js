const express = require("express");
const mongoose = require("mongoose");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const router = express.Router();
const Task = require("../models/Task");
const TaskSubmission = require("../models/TaskSubmission");
const WithdrawalRequest = require("../models/WithdrawalRequest");
const User = require("../models/User");
const AuthSession = require("../models/AuthSession");
const Notification = require("../models/Notification");
const SystemSetting = require("../models/SystemSetting");
const UserPlan = require("../models/UserPlan");
const SupportTicket = require("../models/SupportTicket");
const AuditLog = require("../models/AuditLog");
const LedgerEntry = require("../models/LedgerEntry");
const PaymentEvent = require("../models/PaymentEvent");
const DepositRequest = require("../models/DepositRequest");
const AgentSettlement = require("../models/AgentSettlement");
const AgentStatementImport = require("../models/AgentStatementImport");
const AgentStatementLine = require("../models/AgentStatementLine");
const PaymentReservation = require("../models/PaymentReservation");
const Referral = require("../models/Referral");
const { reconcileWallets } = require("../services/walletReconciliation");
const {
  deleteEvidence,
  readEvidence,
  streamEvidence,
} = require("../services/receiptEvidence");
const {
  cancelUnpaidReservations,
  flagSubmittedDepositsForAdmin,
  reassignCustomers,
} = require("../services/agentLifecycle");
const ScheduledJobRun = require("../models/ScheduledJobRun");
const Investment = require("../models/Investment");
const ProductOrder = require("../models/ProductOrder");
const ProductReview = require("../models/ProductReview");
const VipMembership = require("../models/VipMembership");
const { triggerManualReturn } = require("../cron/processInvestmentReturns");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const withMongoTransaction = require("../utils/withMongoTransaction");
const { getVipSettings, getVipSpend } = require("../services/vipMembership");
const defaultRechargeTiers = require("../config/defaultRechargeTiers");
const { isInvestmentReturnsEnabled } = require("../config/investmentCyclePolicy");
const defaultSiteContent = require("../config/defaultSiteContent");
const validateBody = require("../middleware/validateBody");
const { adminUserSchemas, financialSchemas } = require("../validation/requestSchemas");
const {
  calculateAllowedTaskRewardMinor,
  getDayKey,
  toMinorUnits,
} = require("../utils/taskPlanPolicy");
const { parseAgentStatementCsv } = require("../services/agentStatementCsv");
const { calculateAgentFeeMinor, resolveAgentFee } = require("../services/agentFees");
const { calculateAgentRiskScore } = require("../services/agentRisk");
const { reconcileAgentCounters } = require("../services/agentReconciliation");
const { hashCredential } = require("../services/telegramBot");
const { isStrongPassword, passwordPolicyMessage } = require("../utils/passwordPolicy");

router.use(authMiddleware, authorizeRoles("admin"));

const isValidLogo = (logo) =>
  !logo ||
  (typeof logo === "string" &&
    logo.length <= 700000 &&
    /^data:image\/(?:jpeg|png|gif|webp);base64,[a-z0-9+/]+=*$/i.test(logo));

const normalizeTaskChecklist = (checklist) =>
  Array.isArray(checklist)
    ? checklist.map((item) => String(item).trim()).filter(Boolean)
    : [];
const isValidTaskUrl = (value) => {
  if (!value) return true;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};
const isValidHttpsUrl = (value) => {
  if (!value) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};
const isValidHeroImage = (value) => {
  if (!value || isValidHttpsUrl(value)) return true;
  if (typeof value !== "string" || value.length > 1500000) return false;
  const match = /^data:image\/(jpeg|png|webp);base64,([a-z0-9+/]+=*)$/i.exec(value);
  if (!match) return false;
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > 1024 * 1024) return false;
  const mime = match[1].toLowerCase();
  if (mime === "png") {
    return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (mime === "jpeg") {
    return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  }
  return bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP";
};

router.get("/overview", async (req, res) => {
  try {
    const [
      totalUsers,
      activeUsers,
      activeTasks,
      completedTasks,
      pendingWithdrawals,
      pendingWithdrawalCount,
      pendingSubmissionCount,
      pendingDepositCount,
      pendingStoreOrderCount,
      openSupportTicketCount,
      taskRewardsPaid,
      verifiedStoreSales,
      recentSubmissions,
      recentWithdrawals,
      recentDeposits,
      recentStoreOrders,
      recentSupportTickets,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ isActive: true }),
      Task.countDocuments({ isActive: true }),
      TaskSubmission.countDocuments({ status: "Approved" }),
      WithdrawalRequest.aggregate([
        { $match: { status: "Pending" } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      WithdrawalRequest.countDocuments({ status: "Pending" }),
      TaskSubmission.countDocuments({ status: { $in: ["Pending", "Appealed"] } }),
      DepositRequest.countDocuments({ status: "Pending" }),
      ProductOrder.countDocuments({
        paymentStatus: "Verified",
        status: { $in: ["Confirmed", "Processing", "Ready for Delivery"] },
      }),
      SupportTicket.countDocuments({ status: { $in: ["Pending", "In Progress"] } }),
      LedgerEntry.aggregate([
        { $match: { type: "task_reward" } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      ProductOrder.aggregate([
        {
          $match: {
            paymentStatus: "Verified",
            status: { $nin: ["Cancelled", "Refunded"] },
          },
        },
        { $group: { _id: null, totalMinor: { $sum: "$subtotalMinor" } } },
      ]),
      TaskSubmission.find({ status: { $in: ["Pending", "Appealed"] } })
        .populate("userId", "name")
        .populate("taskId", "title")
        .sort({ createdAt: -1 })
        .limit(5)
        .select("userId taskId status createdAt"),
      WithdrawalRequest.find({ status: "Pending" })
        .populate("userId", "name")
        .sort({ createdAt: -1 })
        .limit(5)
        .select("userId amount createdAt"),
      DepositRequest.find({ status: "Pending" })
        .populate("userId", "name")
        .sort({ createdAt: -1 })
        .limit(5)
        .select("userId amount orderId createdAt"),
      ProductOrder.find({
        paymentStatus: "Verified",
        status: { $in: ["Confirmed", "Processing", "Ready for Delivery"] },
      })
        .populate("userId", "name")
        .sort({ createdAt: -1 })
        .limit(5)
        .select("userId orderId status totalMinor createdAt"),
      SupportTicket.find({ status: { $in: ["Pending", "In Progress"] } })
        .populate("userId", "name")
        .populate("orderId", "orderId")
        .sort({ createdAt: -1 })
        .limit(5)
        .select("userId orderId subject status createdAt"),
    ]);
    res.json({
      totalUsers,
      activeUsers,
      activeTasks,
      completedTasks,
      pendingPayouts: pendingWithdrawals[0]?.total || 0,
      pendingWithdrawalCount,
      pendingSubmissionCount,
      pendingDepositCount,
      pendingStoreOrderCount,
      openSupportTicketCount,
      taskRewardsPaid: taskRewardsPaid[0]?.total || 0,
      verifiedStoreSales: (verifiedStoreSales[0]?.totalMinor || 0) / 100,
      recentSubmissions,
      recentWithdrawals,
      recentDeposits,
      recentStoreOrders,
      recentSupportTickets,
    });
  } catch (error) {
    console.error("Admin overview error:", error);
    res.status(500).json({ message: "Unable to load admin overview." });
  }
});

router.get("/users", async (req, res) => {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(
      Math.max(Number.parseInt(req.query.limit, 10) || 10, 1),
      50,
    );
    const search = typeof req.query.search === "string"
      ? req.query.search.trim().slice(0, 100)
      : "";
    const status = ["active", "blocked", "archived"].includes(req.query.status)
      ? req.query.status
      : "all";
    const role = ["user", "admin", "support_agent", "finance_operator"].includes(req.query.role)
      ? req.query.role
      : "all";
    const filter = {};
    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { name: { $regex: escapedSearch, $options: "i" } },
        { phone: { $regex: escapedSearch, $options: "i" } },
      ];
    }
    if (status === "active") {
      filter.isActive = true;
      filter.deletedAt = { $exists: false };
    } else if (status === "blocked") {
      filter.isActive = false;
      filter.deletedAt = { $exists: false };
    } else if (status === "archived") {
      filter.deletedAt = { $exists: true };
    }
    if (role !== "all") filter.role = role;

    const [users, total, totalUsers, activeUsers, blockedUsers, adminUsers, archivedUsers] =
      await Promise.all([
        User.find(filter)
          .select("name phone role isActive deletedAt isVerified telegramVerifiedAt balance supportAgentId createdAt")
          .populate("supportAgentId", "name phone")
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        User.countDocuments(filter),
        User.countDocuments(),
        User.countDocuments({ isActive: true }),
        User.countDocuments({ isActive: false, deletedAt: { $exists: false } }),
        User.countDocuments({ role: "admin" }),
        User.countDocuments({ deletedAt: { $exists: true } }),
    ]);
    const supportAgents = await User.find({
      role: "support_agent",
      isActive: true,
      deletedAt: { $exists: false },
      "agentProfile.status": "active",
    })
      .select("name phone")
      .sort({ name: 1 })
      .lean();
    res.json({
      users,
      supportAgents,
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(Math.ceil(total / limit), 1),
      },
      summary: { totalUsers, activeUsers, blockedUsers, adminUsers, archivedUsers },
    });
  } catch (error) {
    res.status(500).json({ message: "Unable to load users." });
  }
});

router.post("/users", validateBody(adminUserSchemas.create), async (req, res) => {
  try {
    const { name, phone, password } = req.body;
    if (!isStrongPassword(password)) {
      return res.status(400).json({ message: passwordPolicyMessage });
    }
    const user = await User.create({
      name,
      phone,
      password: await bcrypt.hash(password, 12),
      role: "user",
      referralCode: `EP${crypto.randomBytes(6).toString("hex").toUpperCase()}`,
    });
    await AuditLog.create({
      adminId: req.user.userId,
      action: "user_create",
      targetType: "User",
      targetId: user._id,
      details: { name: user.name, phone: user.phone },
    });
    res.status(201).json({
      message: "User created successfully.",
      user: {
        _id: user._id,
        name: user.name,
        phone: user.phone,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "A user with that phone number or referral code already exists." });
    }
    console.error("Admin user creation error:", error);
    res.status(500).json({ message: "Unable to create user." });
  }
});

router.patch("/users/:id", validateBody(adminUserSchemas.update), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }
    const target = await User.findById(req.params.id).select("deletedAt phone");
    if (!target) return res.status(404).json({ message: "User not found." });
    if (target.deletedAt) {
      return res.status(409).json({ message: "Restore the archived user before editing the profile." });
    }
    const updates = {};
    if (req.body.name !== undefined) updates.name = req.body.name;
    const phoneChanged = req.body.phone !== undefined && req.body.phone !== target.phone;
    if (req.body.phone !== undefined) updates.phone = req.body.phone;
    if (phoneChanged) updates.isVerified = false;
    const update = { $set: updates };
    if (phoneChanged) update.$unset = { telegramVerifiedAt: 1 };
    const user = await User.findByIdAndUpdate(
      req.params.id,
      update,
      { new: true, runValidators: true },
    ).select("name phone role isActive deletedAt isVerified telegramVerifiedAt balance supportAgentId createdAt");
    if (!user) return res.status(404).json({ message: "User not found." });
    await AuditLog.create({
      adminId: req.user.userId,
      action: "user_profile_update",
      targetType: "User",
      targetId: user._id,
      details: { ...updates, verificationReset: phoneChanged },
    });
    res.json({ message: "User profile updated.", user });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "A user with that phone number already exists." });
    }
    console.error("Admin user profile update error:", error);
    res.status(500).json({ message: "Unable to update user profile." });
  }
});

router.delete("/users/:id/permanent", validateBody(adminUserSchemas.hardDelete), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }
    if (req.params.id === String(req.user.userId)) {
      return res.status(400).json({ message: "You cannot delete your own account." });
    }
    const deletion = await withMongoTransaction(async (session) => {
      const target = await User.findById(req.params.id).session(session);
      if (!target) {
        const error = new Error("User not found.");
        error.statusCode = 404;
        throw error;
      }
      if (target.role !== "user") {
        const error = new Error("Only customer accounts can be permanently deleted. Staff accounts must be managed through their role-specific controls.");
        error.statusCode = 409;
        throw error;
      }

      const [pendingDeposits, pendingWithdrawals, activeReservations, activeInvestments, activePlans, activeOrders] =
        await Promise.all([
          DepositRequest.countDocuments({ userId: target._id, status: "Pending" }).session(session),
          WithdrawalRequest.countDocuments({
            userId: target._id,
            status: { $in: ["Pending", "Processing", "Awaiting Verification"] },
          }).session(session),
          PaymentReservation.countDocuments({
            userId: target._id,
            status: { $in: ["Reserved", "PaymentSubmitted"] },
          }).session(session),
          Investment.countDocuments({ userId: target._id, status: "Active" }).session(session),
          UserPlan.countDocuments({ userId: target._id, status: "Active" }).session(session),
          ProductOrder.countDocuments({
            userId: target._id,
            status: { $nin: ["Completed", "Cancelled", "Refunded"] },
          }).session(session),
        ]);
      if (pendingDeposits || pendingWithdrawals || activeReservations || activeInvestments || activePlans || activeOrders) {
        const error = new Error("Resolve pending payments, active investments or plans, and open store orders before permanently deleting this account.");
        error.statusCode = 409;
        error.blockers = {
          pendingDeposits,
          pendingWithdrawals,
          activeReservations,
          activeInvestments,
          activePlans,
          activeOrders,
        };
        throw error;
      }

      const [deposits, orders, submissions, userPlans] = await Promise.all([
        DepositRequest.find({ userId: target._id })
          .select("_id paymentEvidenceStorageKey collectionEvidenceStorageKey")
          .session(session)
          .lean(),
        ProductOrder.find({ userId: target._id }).select("_id").session(session).lean(),
        TaskSubmission.find({ userId: target._id }).select("taskId status").session(session).lean(),
        UserPlan.find({ userId: target._id }).distinct("_id").session(session),
      ]);
      const evidenceKeys = deposits.flatMap((deposit) => [
        deposit.paymentEvidenceStorageKey,
        deposit.collectionEvidenceStorageKey,
      ]).filter(Boolean);
      const depositIds = deposits.map((deposit) => deposit._id);
      const orderIds = orders.map((order) => order._id);
      const activeReservationsByTask = new Map();
      for (const submission of submissions) {
        if (["In Progress", "Pending", "Appealed"].includes(submission.status)) {
          const taskId = String(submission.taskId);
          activeReservationsByTask.set(taskId, (activeReservationsByTask.get(taskId) || 0) + 1);
        }
      }
      for (const [taskId, count] of activeReservationsByTask) {
        const update = await Task.updateOne(
          { _id: taskId, reservedCount: { $gte: count } },
          { $inc: { reservedCount: -count } },
          { session },
        );
        if (update.modifiedCount !== 1 && await Task.exists({ _id: taskId }).session(session)) {
          const error = new Error("Task reservation counters do not match this account's active submissions; reconcile them before deleting.");
          error.statusCode = 409;
          throw error;
        }
      }
      if (depositIds.length) {
        await AgentSettlement.updateMany(
          { depositRequestIds: { $in: depositIds } },
          { $pull: { depositRequestIds: { $in: depositIds } } },
          { session },
        );
        await AgentStatementLine.updateMany(
          { depositRequestId: { $in: depositIds } },
          {
            $set: {
              status: "unmatched",
              matchReason: "Matched customer deposit was permanently deleted.",
            },
            $unset: { depositRequestId: 1 },
          },
          { session },
        );
      }
      if (orderIds.length) {
        await SupportTicket.updateMany(
          { orderId: { $in: orderIds } },
          { $unset: { orderId: 1 } },
          { session },
        );
      }
      await User.updateMany(
        { referredBy: target._id },
        { $unset: { referredBy: 1 } },
        { session },
      );
      await LedgerEntry.updateMany(
        {
          userId: { $ne: target._id },
          $or: [
            { "reference.purchaserId": target._id },
            { "reference.userPlanId": { $in: userPlans } },
          ],
        },
        { $unset: { "reference.purchaserId": 1, "reference.userPlanId": 1 } },
        { session },
      );

      const deletedCounts = {};
      const ownedRecords = [
        ["authSessions", AuthSession],
        ["deposits", DepositRequest],
        ["withdrawals", WithdrawalRequest],
        ["reservations", PaymentReservation],
        ["taskSubmissions", TaskSubmission],
        ["taskPlans", UserPlan],
        ["investments", Investment],
        ["storeOrders", ProductOrder],
        ["storeReviews", ProductReview],
        ["paymentEvents", PaymentEvent],
        ["notifications", Notification],
        ["supportTickets", SupportTicket],
        ["vipMemberships", VipMembership],
      ];
      for (const [key, Model] of ownedRecords) {
        const result = await Model.deleteMany({ userId: target._id }, { session });
        deletedCounts[key] = result.deletedCount || 0;
      }
      const referralResult = await Referral.deleteMany({
        $or: [{ referrerId: target._id }, { referredUserId: target._id }],
      }, { session });
      deletedCounts.referrals = referralResult.deletedCount || 0;
      const ledgerResult = await LedgerEntry.deleteMany({ userId: target._id }, { session });
      deletedCounts.ledgerEntries = ledgerResult.deletedCount || 0;
      const reviewResult = orderIds.length
        ? await ProductReview.deleteMany({ orderId: { $in: orderIds } }, { session })
        : { deletedCount: 0 };
      deletedCounts.storeReviews += reviewResult.deletedCount || 0;
      await AuditLog.deleteMany({
        $or: [
          { adminId: target._id },
          { actorId: target._id },
          { targetId: target._id },
        ],
      }, { session });
      await target.deleteOne({ session });
      await AuditLog.create([{
        adminId: req.user.userId,
        actorId: req.user.userId,
        action: "user_permanent_delete",
        targetType: "User",
        targetId: target._id,
        details: { reason: req.body.reason, deletedCounts },
      }], { session });
      return { evidenceKeys, deletedCounts };
    });
    for (const key of new Set(deletion.evidenceKeys)) {
      try {
        await deleteEvidence(key);
      } catch (error) {
        console.error("Permanent user deletion evidence cleanup failed:", error.name);
        return res.status(500).json({
          message: "The account and database records were deleted, but stored receipt evidence cleanup failed. Contact an administrator.",
        });
      }
    }
    res.json({
      message: "User and linked account records permanently deleted.",
      deletedCounts: deletion.deletedCounts,
    });
  } catch (error) {
    console.error("Admin permanent user deletion error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to permanently delete user.",
      ...(error.blockers ? { blockers: error.blockers } : {}),
    });
  }
});

router.patch("/users/:id/restore", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }
    const target = await User.findById(req.params.id).select("role deletedAt");
    if (!target) return res.status(404).json({ message: "User not found." });
    if (!target.deletedAt) return res.status(409).json({ message: "User is not archived." });
    if (target.role === "support_agent") {
      return res.status(409).json({
        message: "Restore support agents through Agent Management so capacity and collection checks are applied.",
      });
    }
    const user = await User.findOneAndUpdate(
      { _id: target._id, deletedAt: { $exists: true } },
      { $set: { isActive: true }, $unset: { deletedAt: 1 } },
      { new: true, runValidators: true },
    ).select("name phone role isActive deletedAt isVerified telegramVerifiedAt balance supportAgentId createdAt");
    await AuditLog.create({
      adminId: req.user.userId,
      action: "user_restore",
      targetType: "User",
      targetId: user._id,
      details: {},
    });
    res.json({ message: "User restored.", user });
  } catch (error) {
    console.error("Admin user restore error:", error);
    res.status(500).json({ message: "Unable to restore user." });
  }
});

router.get("/users/:id/details", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }
    const userId = req.params.id;
    const [
      user,
      ledgerEntries,
      taskHistory,
      storeOrders,
      investments,
      adminActivity,
      riskReviews,
    ] = await Promise.all([
        User.findById(userId)
            .select("name phone role isActive deletedAt isVerified telegramVerifiedAt withdrawalCoolingUntil balance ledgerOpeningBalance referralCode referredBy supportAgentId telegramUsername telegramConnectedAt paymentAccounts createdAt updatedAt dailyStreak lastDailyClaimAt")
          .populate("referredBy", "name phone")
          .lean(),
        LedgerEntry.find({ userId })
          .select("type amount reference createdAt")
          .sort({ createdAt: -1 })
          .limit(20)
          .lean(),
        TaskSubmission.find({ userId })
          .select("status rewardSnapshot taskSnapshot.title taskId startedAt createdAt reviewedAt rejectionReason")
          .populate("taskId", "title")
          .sort({ createdAt: -1 })
          .limit(10)
          .lean(),
        ProductOrder.find({ userId })
          .select("orderId status paymentStatus totalMinor fulfillmentMethod items.name items.quantity createdAt")
          .sort({ createdAt: -1 })
          .limit(10)
          .lean(),
        Investment.find({ userId })
          .select("productName investmentAmount dailyReturn cycleDays totalEarned status purchasedAt")
          .sort({ purchasedAt: -1 })
          .limit(10)
          .lean(),
        AuditLog.find({ targetType: "User", targetId: userId })
          .select("adminId actorId action details createdAt")
          .populate("adminId", "name phone")
          .populate("actorId", "name phone role")
          .sort({ createdAt: -1 })
          .limit(10)
          .lean(),
        WithdrawalRequest.find({ userId, "riskFlags.0": { $exists: true } })
          .select("amount feeAmount status paymentMethod riskFlags reviewedAt createdAt")
          .sort({ createdAt: -1 })
          .limit(10)
          .lean(),
      ]);
    if (!user) return res.status(404).json({ message: "User not found." });

    res.json({
      user,
      ledgerEntries,
      taskHistory: taskHistory.map((submission) => ({
        ...submission,
        taskTitle: submission.taskSnapshot?.title || submission.taskId?.title || "Task",
      })),
      storeOrders,
      investments,
      adminActivity,
      riskReviews,
    });
  } catch (error) {
    console.error("Admin user details error:", error);
    res.status(500).json({ message: "Unable to load user details." });
  }
});

router.post("/users/:id/recovery-code", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (reason.length < 10 || reason.length > 500) {
      return res.status(400).json({
        message: "Provide a written recovery reason between 10 and 500 characters.",
      });
    }

    const recoveryCode = String(crypto.randomInt(100000, 1000000));
    const now = new Date();
    const user = await withMongoTransaction(async (session) => {
      const recoveredUser = await User.findByIdAndUpdate(
        req.params.id,
        {
          $set: {
            resetPasswordToken: hashCredential(recoveryCode),
            resetPasswordExpiry: new Date(now.getTime() + 10 * 60 * 1000),
            resetPasswordAttempts: 0,
            resetPasswordLockedUntil: null,
            resetPasswordRequestedAt: now,
            resetPasswordRequestWindowStartedAt: now,
            resetPasswordRequestCount: 1,
            resetPasswordAdminRecovery: true,
          },
        },
        { new: true, session },
      ).select("_id");
      if (!recoveredUser) {
        const error = new Error("User not found.");
        error.statusCode = 404;
        throw error;
      }

      await AuditLog.create([{
        adminId: req.user.userId,
        actorId: req.user.userId,
        action: "admin_recovery_code_issued",
        targetType: "User",
        targetId: recoveredUser._id,
        details: { reason },
      }], { session });
      await Notification.create([{
        userId: recoveredUser._id,
        title: "Account recovery started",
        message: "An administrator issued a one-time password recovery code. Contact support to receive it.",
      }], { session });
      return recoveredUser;
    });

    res.json({
      message: "Recovery code issued. Share it with the user out of band; it is shown only once.",
      recoveryCode,
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
      userId: user._id,
    });
  } catch (error) {
    console.error("Admin password recovery error:", error.name || "Error");
    res.status(error.statusCode || 500).json({
      message: error.statusCode === 404 ? error.message : "Unable to issue a recovery code.",
    });
  }
});

router.get("/agents/reconciliation", async (req, res) => {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 200);
    const report = await reconcileAgentCounters({ page, limit });
    res.json(report);
  } catch (error) {
    console.error("Agent counter reconciliation error:", error);
    res.status(500).json({ message: "Unable to reconcile agent counters." });
  }
});

router.get("/agents", async (_req, res) => {
  try {
    const [supportAgents, financeOperators, platformSettings] = await Promise.all([
      User.find({ role: "support_agent" })
        .select("name phone telegramUsername collectionAccount isActive agentProfile")
        .sort({ name: 1 })
        .lean(),
      User.find({ role: "finance_operator", isActive: true })
        .select("name phone")
        .sort({ name: 1 })
        .lean(),
      SystemSetting.findOne({ key: "platform" })
        .select("agentTrustLimits agentSuspensionWarningThreshold agentMaxCustomersPerAgent")
        .lean(),
    ]);
    const enrichedAgents = await Promise.all(supportAgents.map(async (agent) => {
      const [overdueCount, settlements, rejectedSettlements, mismatches] = await Promise.all([
        DepositRequest.countDocuments({
          collectionAgentId: agent._id,
          status: "Pending",
          collectionStatus: { $in: ["Collected", "Submitted for Settlement"] },
          dueAt: { $lte: new Date() },
        }),
        AgentSettlement.countDocuments({ agentId: agent._id }),
        AgentSettlement.countDocuments({ agentId: agent._id, status: "Rejected" }),
        DepositRequest.countDocuments({
          collectionAgentId: agent._id,
          status: "Pending",
          statementMatchStatus: "unmatched",
        }),
      ]);
      return {
        ...agent,
        agentProfile: {
          ...agent.agentProfile,
          riskScore: calculateAgentRiskScore({
            overdueCount,
            rejectedSettlements,
            totalSettlements: settlements,
            mismatchedCollections: mismatches,
          }),
          overdueCount,
        },
      };
    }));
    res.json({
      supportAgents: enrichedAgents,
      financeOperators,
      agentTrustLimits: platformSettings?.agentTrustLimits || {},
      agentSuspensionWarningThreshold: platformSettings?.agentSuspensionWarningThreshold || null,
      agentMaxCustomersPerAgent: platformSettings?.agentMaxCustomersPerAgent || null,
    });
  } catch (error) {
    console.error("Agent directory error:", error);
    res.status(500).json({ message: "Unable to load platform agents." });
  }
});

router.get("/agent-customers", async (_req, res) => {
  try {
    const customers = await User.find({ role: "user" })
      .select("name phone supportAgentId")
      .populate("supportAgentId", "name phone")
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    res.json(customers);
  } catch (error) {
    console.error("Agent customer list error:", error);
    res.status(500).json({ message: "Unable to load customer assignments." });
  }
});

router.patch("/agents/:id/profile", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid support agent." });
    }
    const {
      status,
      trustLevel,
      maxUnsettledAmountMinor,
      settleWithinHours,
      agentFeeOverrideEnabled,
      agentFeeType,
      agentFeeValueMinor,
      agentFeeRateBasisPoints,
      isActive,
      reason,
    } = req.body;
    if (status !== undefined && !["active", "limited", "suspended"].includes(status) ||
      trustLevel !== undefined && !["new", "standard", "trusted"].includes(trustLevel) ||
      agentFeeOverrideEnabled !== undefined && typeof agentFeeOverrideEnabled !== "boolean" ||
      agentFeeType !== undefined && !["fixed", "percent"].includes(agentFeeType) ||
      agentFeeValueMinor !== undefined &&
        (!Number.isSafeInteger(Number(agentFeeValueMinor)) || Number(agentFeeValueMinor) < 0) ||
      agentFeeRateBasisPoints !== undefined &&
        (!Number.isSafeInteger(Number(agentFeeRateBasisPoints)) ||
          Number(agentFeeRateBasisPoints) < 0 || Number(agentFeeRateBasisPoints) > 10000) ||
      isActive !== undefined && typeof isActive !== "boolean" ||
      reason !== undefined && (typeof reason !== "string" || reason.trim().length > 500)) {
      return res.status(400).json({ message: "Choose a valid agent status and trust level." });
    }
    const cleanReason = typeof reason === "string" ? reason.trim() : "";
    const updatedAgent = await withMongoTransaction(async (session) => {
      const agent = await User.findOne({
        _id: req.params.id,
        role: "support_agent",
      }).select("name phone isActive deletedAt collectionAccount agentProfile").session(session);
      if (!agent) {
        const error = new Error("Support agent not found.");
        error.statusCode = 404;
        throw error;
      }
      const settings = await SystemSetting.findOne({ key: "platform" })
        .select("agentTrustLimits agentSuspensionWarningThreshold agentMaxCustomersPerAgent")
        .session(session);
      const oldStatus = agent.agentProfile.status;
      const nextStatus = status || oldStatus;
      const nextIsActive = isActive === undefined
        ? nextStatus === "active" ? true : agent.isActive
        : isActive;
      const isReactivation =
        (oldStatus === "suspended" || !agent.isActive) &&
        nextStatus === "active" &&
        nextIsActive;
      const isSuspension =
        nextStatus === "suspended" && oldStatus !== "suspended" ||
        (!nextIsActive && agent.isActive);
      if ((isReactivation || isSuspension) && !cleanReason) {
        const error = new Error("Provide a reason for suspending or reactivating the agent.");
        error.statusCode = 400;
        throw error;
      }

      const nextTrustLevel = trustLevel || agent.agentProfile.trustLevel;
      const feeOverrideEnabled = agentFeeOverrideEnabled ??
        agent.agentProfile.agentFeeOverrideEnabled ?? false;
      const feeType = agentFeeType || agent.agentProfile.agentFeeType || "fixed";
      const feeValueMinor = agentFeeValueMinor === undefined
        ? agent.agentProfile.agentFeeValueMinor || 0
        : Number(agentFeeValueMinor);
      const feeRateBasisPoints = agentFeeRateBasisPoints === undefined
        ? agent.agentProfile.agentFeeRateBasisPoints || 0
        : Number(agentFeeRateBasisPoints);
      if (feeOverrideEnabled && (
        feeType === "fixed" && !Number.isSafeInteger(feeValueMinor) ||
        feeType === "percent" && !Number.isSafeInteger(feeRateBasisPoints)
      )) {
        const error = new Error("Configure a valid fixed fee or percentage override.");
        error.statusCode = 400;
        throw error;
      }
      const defaults = settings?.agentTrustLimits?.[nextTrustLevel];
      const limitMinor = maxUnsettledAmountMinor === undefined
        ? agent.agentProfile.maxUnsettledAmountMinor || defaults?.maxUnsettledAmountMinor
        : Number(maxUnsettledAmountMinor);
      const deadlineHours = settleWithinHours === undefined
        ? agent.agentProfile.settleWithinHours || defaults?.settleWithinHours
        : Number(settleWithinHours);
      if (!Number.isSafeInteger(limitMinor) || limitMinor <= 0 ||
        !Number.isSafeInteger(deadlineHours) || deadlineHours <= 0 || deadlineHours > 720) {
        const error = new Error("Set a positive whole-minor-unit holding limit and settlement deadline.");
        error.statusCode = 400;
        throw error;
      }
      if (limitMinor < agent.agentProfile.pendingAmountMinor + agent.agentProfile.unsettledAmountMinor) {
        const error = new Error("The holding limit cannot be lower than the agent's reserved and unsettled total.");
        error.statusCode = 409;
        throw error;
      }
      if (nextStatus === "active") {
        if (agent.collectionAccount?.status !== "Approved") {
          const error = new Error("Approve the agent's collection account before enabling collections.");
          error.statusCode = 409;
          throw error;
        }
        if (!Number.isSafeInteger(settings?.agentMaxCustomersPerAgent) ||
          settings.agentMaxCustomersPerAgent < 1) {
          const error = new Error("Configure the maximum assigned customers per agent before activating agents.");
          error.statusCode = 409;
          throw error;
        }
        if (!Number.isSafeInteger(settings?.agentSuspensionWarningThreshold) ||
          settings.agentSuspensionWarningThreshold < 1) {
          const error = new Error("Configure the overdue warning threshold before activating agents.");
          error.statusCode = 409;
          throw error;
        }
        const overdue = await DepositRequest.exists({
          collectionAgentId: agent._id,
          status: "Pending",
          collectionStatus: { $in: ["Collected", "Submitted for Settlement"] },
          dueAt: { $lte: new Date() },
        }).session(session);
        if (overdue) {
          const error = new Error("Resolve overdue collections before activating this agent.");
          error.statusCode = 409;
          throw error;
        }
      }
      if (!nextIsActive) {
        const openCollections = await DepositRequest.exists({
          collectionAgentId: agent._id,
          status: "Pending",
        }).session(session);
        const submittedReservations = await PaymentReservation.exists({
          agentId: agent._id,
          status: "PaymentSubmitted",
        }).session(session);
        if (openCollections || submittedReservations) {
          const error = new Error("Resolve pending collections and submitted payments before disabling the agent account.");
          error.statusCode = 409;
          throw error;
        }
      }

      agent.isActive = nextIsActive;
      agent.agentProfile.status = nextStatus;
      agent.agentProfile.trustLevel = nextTrustLevel;
      agent.agentProfile.maxUnsettledAmountMinor = limitMinor;
      agent.agentProfile.settleWithinHours = deadlineHours;
      agent.agentProfile.agentFeeOverrideEnabled = feeOverrideEnabled;
      agent.agentProfile.agentFeeType = feeType;
      agent.agentProfile.agentFeeValueMinor = feeValueMinor;
      agent.agentProfile.agentFeeRateBasisPoints = feeRateBasisPoints;
      agent.agentProfile.pendingAmountMinor = agent.agentProfile.pendingAmountMinor || 0;
      agent.agentProfile.unsettledAmountMinor = agent.agentProfile.unsettledAmountMinor || 0;
      if (isReactivation) {
        agent.agentProfile.overdueWarningCount = 0;
        agent.agentProfile.reactivatedAt = new Date();
        agent.agentProfile.reactivationReason = cleanReason;
        agent.agentProfile.suspendedAt = undefined;
        agent.agentProfile.suspensionReason = undefined;
        agent.deletedAt = undefined;
      } else if (isSuspension) {
        agent.agentProfile.suspendedAt = new Date();
        agent.agentProfile.suspensionReason = cleanReason;
      }
      await agent.save({ session });

      const unavailable = !agent.isActive || agent.agentProfile.status !== "active";
      if (unavailable) {
        await flagSubmittedDepositsForAdmin(
          agent._id,
          session,
          req.user.userId,
          cleanReason || "Agent is unavailable",
        );
        await cancelUnpaidReservations(agent._id, session, req.user.userId, cleanReason || "Agent is unavailable");
        await reassignCustomers(agent._id, session, req.user.userId, cleanReason || "Agent is unavailable");
      }
      await AuditLog.create([{
        adminId: req.user.userId,
        actorId: req.user.userId,
        action: "agent_profile_limit_change",
        targetType: "User",
        targetId: agent._id,
        details: {
          status: nextStatus,
          isActive: nextIsActive,
          trustLevel: nextTrustLevel,
          maxUnsettledAmountMinor: limitMinor,
          settleWithinHours: deadlineHours,
          agentFeeOverrideEnabled: feeOverrideEnabled,
          agentFeeType: feeType,
          agentFeeValueMinor: feeValueMinor,
          agentFeeRateBasisPoints: feeRateBasisPoints,
          reason: cleanReason || undefined,
        },
      }], { session });
      if (isSuspension) {
        await AuditLog.create([{
          adminId: req.user.userId,
          actorId: req.user.userId,
          action: "agent_suspension",
          targetType: "User",
          targetId: agent._id,
          details: { reason: cleanReason },
        }], { session });
      }
      if (isReactivation) {
        await AuditLog.create([{
          adminId: req.user.userId,
          actorId: req.user.userId,
          action: "agent_reactivation",
          targetType: "User",
          targetId: agent._id,
          details: { reason: cleanReason },
        }], { session });
      }
      if (isSuspension || isReactivation) {
        const admins = await User.find({ role: "admin", isActive: true })
          .select("_id")
          .session(session)
          .lean();
        const title = isSuspension ? "Support agent suspended" : "Support agent reactivated";
        const message = isSuspension
          ? `${agent.name}'s support-agent account was suspended. Reason: ${cleanReason}`
          : `${agent.name}'s support-agent account was reactivated.`;
        await Notification.create([
          ...admins.map((admin) => ({ userId: admin._id, title, message })),
          { userId: agent._id, title, message: isSuspension
            ? `Your support-agent account was suspended. Reason: ${cleanReason}`
            : "Your support-agent account was reactivated." },
        ], { session });
      }
      return User.findById(agent._id)
        .select("name phone isActive deletedAt collectionAccount agentProfile")
        .session(session);
    });
    res.json({ message: "Agent capacity profile updated.", agent: updatedAgent });
  } catch (error) {
    console.error("Agent capacity profile update error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to update the agent capacity profile.",
    });
  }
});

router.patch("/users/:id/support-agent", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid customer ID." });
    }
    const supportAgentId = req.body.supportAgentId || null;
    if (supportAgentId && !mongoose.isValidObjectId(supportAgentId)) {
      return res.status(400).json({ message: "Invalid support agent." });
    }
    if (supportAgentId) {
      const agent = await User.findOne({
        _id: supportAgentId,
        role: "support_agent",
        isActive: true,
        "agentProfile.status": "active",
      }).select("_id");
      if (!agent) return res.status(400).json({ message: "Choose an active support agent." });
    }
    const [pendingAgentCollections, openReservations] = await Promise.all([
      DepositRequest.countDocuments({
        userId: req.params.id,
        collectionAgentId: { $exists: true },
        status: "Pending",
      }),
      PaymentReservation.countDocuments({
        userId: req.params.id,
        status: { $in: ["Reserved", "PaymentSubmitted"] },
      }),
    ]);
    if (pendingAgentCollections || openReservations) {
      return res.status(409).json({
        message: "Resolve pending agent-collected deposits before changing this customer's support agent.",
      });
    }
    const customer = await User.findOneAndUpdate(
      { _id: req.params.id, role: "user", deletedAt: { $exists: false } },
      { $set: { supportAgentId } },
      { new: true },
    ).select("name phone supportAgentId");
    if (!customer) return res.status(404).json({ message: "Customer not found." });

    await SupportTicket.updateMany(
      { userId: customer._id, status: { $ne: "Resolved" } },
      { $set: { assignedAgentId: supportAgentId } },
    );
    await AuditLog.create({
      adminId: req.user.userId,
      action: "customer_support_agent_assignment",
      targetType: "User",
      targetId: customer._id,
      details: { supportAgentId },
    });
    await customer.populate("supportAgentId", "name phone");
    res.json({ message: "Support agent assignment updated.", customer });
  } catch (error) {
    console.error("Support agent assignment error:", error);
    res.status(500).json({ message: "Unable to update the support agent assignment." });
  }
});

router.patch("/agents/:id/collection-account", async (req, res) => {
  try {
    const { status, reviewNote } = req.body;
    const note = typeof reviewNote === "string" ? reviewNote.trim() : "";
    if (!["Approved", "Rejected"].includes(status) || !note || note.length > 300) {
      return res.status(400).json({ message: "Choose Approved or Rejected and enter a review note of up to 300 characters." });
    }
    const agent = await User.findOne({
      _id: req.params.id,
      role: "support_agent",
      "collectionAccount.status": "Pending",
    }).select("name phone role collectionAccount");
    if (!agent) return res.status(404).json({ message: "Pending support-agent collection account not found." });
    agent.collectionAccount.status = status;
    agent.collectionAccount.reviewedBy = req.user.userId;
    agent.collectionAccount.reviewedAt = new Date();
    agent.collectionAccount.reviewNote = note;
    await agent.save();
    await AuditLog.create({
      adminId: req.user.userId,
      action: "agent_collection_account_review",
      targetType: "User",
      targetId: agent._id,
      details: { status, method: agent.collectionAccount.method, reviewNote: note },
    });
    await Notification.create({
      userId: agent._id,
      title: `Collection account ${status.toLowerCase()}`,
      message: `Your collection account was ${status.toLowerCase()}: ${note}`,
    });
    res.json({ message: `Collection account ${status.toLowerCase()}.`, agent });
  } catch (error) {
    console.error("Collection account review error:", error);
    res.status(500).json({ message: "Unable to review the collection account." });
  }
});

router.get("/payment-accounts", async (req, res) => {
  try {
    const users = await User.find({ "paymentAccounts.0": { $exists: true } })
      .select("name phone paymentAccounts")
      .sort({ createdAt: -1 })
      .lean();
    const accounts = users.flatMap((user) =>
      user.paymentAccounts.map((account) => ({
        _id: account._id,
        userId: user._id,
        userName: user.name,
        userPhone: user.phone,
        method: account.method,
        accountNumber: account.accountNumber,
        accountName: account.accountName || "",
        status: account.status || "Pending",
        createdAt: account.createdAt,
        reviewedAt: account.reviewedAt,
      })),
    );
    res.json(accounts);
  } catch (error) {
    res.status(500).json({ message: "Unable to load payment accounts." });
  }
});

router.patch("/payment-accounts/:userId/:accountId", async (req, res) => {
  try {
    const { status, rejectionReason } = req.body;
    if (!["Approved", "Rejected"].includes(status)) {
      return res.status(400).json({ message: "Status must be Approved or Rejected." });
    }
    const user = await User.findOneAndUpdate(
      {
        _id: req.params.userId,
        "paymentAccounts._id": req.params.accountId,
      },
      {
        $set: {
          "paymentAccounts.$.status": status,
          "paymentAccounts.$.reviewedBy": req.user.userId,
          "paymentAccounts.$.reviewedAt": new Date(),
          "paymentAccounts.$.rejectionReason":
            status === "Rejected" ? rejectionReason?.trim() || "Account was not approved." : undefined,
        },
      },
      { new: true },
    ).select("name paymentAccounts");
    if (!user) return res.status(404).json({ message: "Payment account not found." });

    const account = user.paymentAccounts.id(req.params.accountId);
    await Notification.create({
      userId: user._id,
      title: `Payment account ${status.toLowerCase()}`,
      message:
        status === "Approved"
          ? `${account.method === "telebirr" ? "Telebirr" : "CBE"} account ${account.accountNumber} is approved for withdrawals.`
          : `${account.method === "telebirr" ? "Telebirr" : "CBE"} account ${account.accountNumber} was rejected. You can remove it and submit another account.`,
    });
    await AuditLog.create({
      adminId: req.user.userId,
      action: "payment_account_review",
      targetType: "User",
      targetId: user._id,
      details: { accountId: account._id, status },
    });
    res.json({ message: `Payment account ${status.toLowerCase()}.`, account });
  } catch (error) {
    res.status(500).json({ message: "Unable to review payment account." });
  }
});

router.patch("/users/:id/status", async (req, res) => {
  try {
    const { isActive } = req.body;
    if (typeof isActive !== "boolean") {
      return res.status(400).json({ message: "isActive must be a boolean." });
    }
    if (req.params.id === String(req.user.userId)) {
      return res
        .status(400)
        .json({ message: "You cannot disable your own account." });
    }
    const targetUser = await User.findById(req.params.id).select("role isActive deletedAt");
    if (!targetUser) return res.status(404).json({ message: "User not found." });
    if (targetUser.deletedAt) {
      return res.status(409).json({ message: "Restore the archived user before changing account status." });
    }
    if (targetUser.role === "support_agent") {
      return res.status(409).json({
        message: "Manage support-agent activation in Agent Management and provide a reason.",
      });
    }
    if (
      targetUser.role === "admin" &&
      targetUser.isActive &&
      !isActive &&
      (await User.countDocuments({ role: "admin", isActive: true })) === 1
    ) {
      return res.status(400).json({ message: "At least one active admin is required." });
    }
    if (targetUser.isActive && !isActive) {
      if (targetUser.role === "finance_operator") {
        const openPayouts = await WithdrawalRequest.countDocuments({
          payoutOperatorId: targetUser._id,
          status: { $in: ["Processing", "Awaiting Verification"] },
        });
        if (openPayouts) {
          return res.status(409).json({
            message: "Reassign or finish this operator's pending payouts before disabling the account.",
          });
        }
      }
    }
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive } },
      { new: true },
    ).select("name phone role isActive isVerified balance createdAt");
    if (!user) return res.status(404).json({ message: "User not found." });
    await AuditLog.create({
      adminId: req.user.userId,
      action: "user_status_change",
      targetType: "User",
      targetId: user._id,
      details: { isActive },
    });
    res.json({ user });
  } catch (error) {
    res.status(500).json({ message: "Unable to update user status." });
  }
});

router.patch("/users/:id/role", async (req, res) => {
  try {
    const { role } = req.body;
    const allowedRoles = ["user", "admin", "support_agent", "finance_operator"];
    if (!allowedRoles.includes(role)) {
      return res.status(400).json({ message: "Choose user, admin, support_agent, or finance_operator." });
    }
    if (req.params.id === String(req.user.userId)) {
      return res.status(403).json({ message: "You cannot change your own role." });
    }

    const targetUser = await User.findById(req.params.id).select("role isActive deletedAt");
    if (!targetUser) return res.status(404).json({ message: "User not found." });
    if (targetUser.deletedAt) {
      return res.status(409).json({ message: "Restore the archived user before changing its role." });
    }
    if (
      targetUser.role === "admin" &&
      role !== "admin" &&
      targetUser.isActive &&
      (await User.countDocuments({ role: "admin", isActive: true })) === 1
    ) {
      return res.status(409).json({
        message: "This is the only active administrator. Promote another active account to Admin before changing this role.",
      });
    }
    if (targetUser.role !== role && targetUser.role === "support_agent") {
      const openCollections = await DepositRequest.countDocuments({
        collectionAgentId: targetUser._id,
        status: "Pending",
      });
      if (openCollections) {
        return res.status(409).json({
          message: "Reassign or finish this agent's pending collections before changing the role.",
        });
      }
      await User.updateMany(
        { supportAgentId: targetUser._id },
        { $unset: { supportAgentId: 1 } },
      );
      await SupportTicket.updateMany(
        { assignedAgentId: targetUser._id },
        { $unset: { assignedAgentId: 1 } },
      );
    }
    if (targetUser.role !== role && targetUser.role === "finance_operator") {
      const openPayouts = await WithdrawalRequest.countDocuments({
        payoutOperatorId: targetUser._id,
        status: { $in: ["Processing", "Awaiting Verification"] },
      });
      if (openPayouts) {
        return res.status(409).json({
          message: "Reassign or finish this operator's pending payouts before changing the role.",
        });
      }
    }

    const roleUpdate = { role };
    if (role === "support_agent" && targetUser.role !== "support_agent") {
      roleUpdate["agentProfile.status"] = "limited";
      roleUpdate["agentProfile.trustLevel"] = "new";
      roleUpdate["agentProfile.maxUnsettledAmountMinor"] = 0;
      roleUpdate["agentProfile.settleWithinHours"] = 0;
      roleUpdate["agentProfile.pendingAmountMinor"] = 0;
      roleUpdate["agentProfile.unsettledAmountMinor"] = 0;
    }
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: roleUpdate },
      { new: true, runValidators: true },
    ).select("name phone role isActive isVerified balance createdAt");

    await AuditLog.create({
      adminId: req.user.userId,
      action: "user_role_change",
      targetType: "User",
      targetId: user._id,
      details: { role },
    });
    res.json({ user });
  } catch (error) {
    res.status(500).json({ message: "Unable to update user role." });
  }
});

router.get("/tasks", async (_req, res) => {
  try {
    const tasks = await Task.find().sort({ createdAt: -1 }).lean();
    const rewardsByTask = tasks.length
      ? await LedgerEntry.aggregate([
          {
            $match: {
              type: "task_reward",
              "reference.taskId": { $in: tasks.map((task) => task._id) },
            },
          },
          {
            $group: {
              _id: "$reference.taskId",
              totalRewardsPaid: { $sum: "$amount" },
              paidSubmissionCount: { $sum: 1 },
            },
          },
        ])
      : [];
    const rewardsMap = new Map(rewardsByTask.map((item) => [String(item._id), item]));
    res.json(tasks.map((task) => ({
      ...task,
      totalRewardsPaid: Number(rewardsMap.get(String(task._id))?.totalRewardsPaid || 0),
      paidSubmissionCount: Number(rewardsMap.get(String(task._id))?.paidSubmissionCount || 0),
    })));
  } catch (error) {
    console.error("Admin task list error:", error);
    res.status(500).json({ message: "Unable to load tasks." });
  }
});

router.post("/tasks", async (req, res) => {
  try {
    const {
      title,
      description,
      instructions,
      reward,
      startsAt,
      deadline,
      link,
      imageUrl,
      category = "general",
      difficulty = "Medium",
      checklist = [],
      capacity = null,
    } = req.body;
    const numericReward = Number(reward);
    const numericCapacity = capacity === null || capacity === ""
      ? null
      : Number(capacity);
    const startDate = startsAt ? new Date(startsAt) : null;
    const deadlineDate = deadline ? new Date(deadline) : null;
    const normalizedChecklist = normalizeTaskChecklist(checklist);
    if (
      !title?.trim() ||
      title.trim().length > 160 ||
      !Number.isFinite(numericReward) ||
      numericReward <= 0 ||
      typeof category !== "string" ||
      category.trim().length > 60 ||
      !["Easy", "Medium", "Hard"].includes(difficulty) ||
      !Array.isArray(checklist) ||
      normalizedChecklist.length > 20 ||
      !Number.isInteger(numericCapacity) && numericCapacity !== null ||
      numericCapacity !== null && numericCapacity < 1 ||
      startsAt && !Number.isFinite(startDate.getTime()) ||
      deadline && !Number.isFinite(deadlineDate.getTime()) ||
      startDate && deadlineDate && startDate >= deadlineDate
    ) {
      return res
        .status(400)
        .json({ message: "Task details, category, checklist, capacity, or deadline are invalid." });
    }
    if (!isValidTaskUrl(link)) {
      return res.status(400).json({ message: "Task links must use HTTP or HTTPS." });
    }
    if (
      imageUrl &&
      (!/^https?:\/\/\S+$/i.test(imageUrl) &&
        (imageUrl.length > 2800000 ||
          !/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(imageUrl)))
    ) {
      return res.status(400).json({ message: "Task image must be a valid image URL or file." });
    }
    const task = await Task.create({
      title: title.trim(),
      description: (description || "").trim(),
      instructions: (instructions || description || "").trim(),
      reward: numericReward,
      startsAt: startDate || undefined,
      deadline: deadline || undefined,
      link: link?.trim() || "",
      imageUrl: imageUrl?.trim() || "",
      category: category.trim().toLowerCase(),
      difficulty,
      checklist: normalizedChecklist,
      capacity: numericCapacity,
    });
    await AuditLog.create({
      adminId: req.user.userId,
      action: "task_create",
      targetType: "Task",
      targetId: task._id,
      details: { title: task.title, reward: task.reward, category: task.category },
    });
    res.status(201).json({ message: "Task created successfully.", task });
  } catch (error) {
    res.status(500).json({ message: "Unable to create task." });
  }
});

router.put("/tasks/:id", async (req, res) => {
  try {
    const {
      title,
      description,
      instructions,
      reward,
      startsAt,
      deadline,
      link,
      imageUrl,
      eligibilityRules,
      category,
      difficulty,
      checklist,
      capacity,
      isActive,
    } = req.body;
    const numericReward = reward !== undefined ? Number(reward) : undefined;
    const startDate = startsAt ? new Date(startsAt) : startsAt === null || startsAt === "" ? null : undefined;
    const deadlineDate = deadline ? new Date(deadline) : deadline === null || deadline === "" ? null : undefined;
    const numericCapacity = capacity === undefined || capacity === null || capacity === ""
      ? capacity === undefined ? undefined : null
      : Number(capacity);
    const normalizedChecklist = checklist === undefined
      ? undefined
      : normalizeTaskChecklist(checklist);
    if (
      (title !== undefined && !title?.trim()) ||
      title !== undefined && title.trim().length > 160 ||
      (numericReward !== undefined &&
        (!Number.isFinite(numericReward) || numericReward <= 0)) ||
      category !== undefined &&
        (typeof category !== "string" || !category.trim() || category.trim().length > 60) ||
      difficulty !== undefined && !["Easy", "Medium", "Hard"].includes(difficulty) ||
      checklist !== undefined &&
        (!Array.isArray(checklist) || normalizedChecklist.length > 20) ||
      numericCapacity !== undefined &&
        (numericCapacity !== null && (!Number.isInteger(numericCapacity) || numericCapacity < 1)) ||
      deadline !== undefined && deadline && !Number.isFinite(new Date(deadline).getTime()) ||
      startsAt !== undefined && startsAt && !Number.isFinite(startDate.getTime()) ||
      isActive !== undefined && typeof isActive !== "boolean"
    ) {
      return res.status(400).json({
        message: "Task update contains invalid details.",
      });
    }
    let currentTask;
    if (
      numericCapacity !== undefined && numericCapacity !== null ||
      startsAt !== undefined ||
      deadline !== undefined
    ) {
      currentTask = await Task.findById(req.params.id)
        .select("completedCount reservedCount startsAt deadline");
      if (!currentTask) return res.status(404).json({ message: "Task not found." });
    }
    if (numericCapacity !== undefined && numericCapacity !== null) {
      if (numericCapacity < Number(currentTask.completedCount || 0) + Number(currentTask.reservedCount || 0)) {
        return res.status(409).json({
          message: "Capacity cannot be lower than completed tasks plus active reservations.",
        });
      }
    }
    if (startsAt !== undefined || deadline !== undefined) {
      const nextStart = startsAt === undefined
        ? currentTask.startsAt
        : startDate;
      const nextDeadline = deadline === undefined
        ? currentTask.deadline
        : deadlineDate;
      if (nextStart && nextDeadline && nextStart >= nextDeadline) {
        return res.status(400).json({ message: "Task start time must be earlier than its deadline." });
      }
    }
    if (link !== undefined && !isValidTaskUrl(link)) {
      return res.status(400).json({ message: "Task links must use HTTP or HTTPS." });
    }
    if (
      imageUrl &&
      (!/^https?:\/\/\S+$/i.test(imageUrl) &&
        (imageUrl.length > 2800000 ||
          !/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(imageUrl)))
    ) {
      return res.status(400).json({ message: "Task image must be a valid image URL or file." });
    }
    const updateFields = {};
    if (title !== undefined) updateFields.title = title.trim();
    if (description !== undefined) updateFields.description = description.trim();
    if (instructions !== undefined) updateFields.instructions = instructions.trim();
    if (numericReward !== undefined) updateFields.reward = numericReward;
    if (startsAt !== undefined) updateFields.startsAt = startDate;
    if (deadline !== undefined) updateFields.deadline = deadline || null;
    if (link !== undefined) updateFields.link = link?.trim() || "";
    if (imageUrl !== undefined) updateFields.imageUrl = imageUrl?.trim() || "";
    if (eligibilityRules !== undefined) updateFields.eligibilityRules = eligibilityRules;
    if (category !== undefined) updateFields.category = category.trim().toLowerCase();
    if (difficulty !== undefined) updateFields.difficulty = difficulty;
    if (normalizedChecklist !== undefined) updateFields.checklist = normalizedChecklist;
    if (numericCapacity !== undefined) updateFields.capacity = numericCapacity;
    if (isActive !== undefined) updateFields.isActive = isActive;
    const updateFilter = { _id: req.params.id };
    if (numericCapacity !== undefined && numericCapacity !== null) {
      updateFilter.$expr = {
        $lte: [
          {
            $add: [
              { $ifNull: ["$completedCount", 0] },
              { $ifNull: ["$reservedCount", 0] },
            ],
          },
          numericCapacity,
        ],
      };
    }
    const task = await Task.findOneAndUpdate(
      updateFilter,
      { $set: updateFields },
      { new: true, runValidators: true },
    );
    if (!task) {
      const exists = await Task.exists({ _id: req.params.id });
      return exists
        ? res.status(409).json({ message: "Capacity cannot be lower than completed tasks plus active reservations." })
        : res.status(404).json({ message: "Task not found." });
    }
    await AuditLog.create({
      adminId: req.user.userId,
      action: "task_update",
      targetType: "Task",
      targetId: task._id,
      details: updateFields,
    });
    res.json({ message: "Task updated successfully.", task });
  } catch (error) {
    res.status(500).json({ message: "Unable to update task." });
  }
});

router.delete("/tasks/:id", async (req, res) => {
  try {
    const task = await Task.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive: false } },
      { new: true },
    );
    if (!task) return res.status(404).json({ message: "Task not found." });
    await AuditLog.create({
      adminId: req.user.userId,
      action: "task_delete",
      targetType: "Task",
      targetId: task._id,
      details: { title: task.title },
    });
    res.json({ message: "Task deactivated successfully.", task });
  } catch (error) {
    res.status(500).json({ message: "Unable to delete task." });
  }
});

router.get("/submissions", async (req, res) => {
  try {
    const submissions = await TaskSubmission.find()
      .populate("userId", "name phone")
      .populate("taskId", "title reward category")
      .sort({ createdAt: -1 });
    res.json(submissions);
  } catch (error) {
    res.status(500).json({ message: "Unable to load submissions." });
  }
});

router.put("/submissions/:id", async (req, res) => {
  try {
    const { status, rejectionReason = "", reviewNote = "" } = req.body;
    if (!["Approved", "Rejected"].includes(status)) {
      return res
        .status(400)
        .json({ message: "Status must be Approved or Rejected." });
    }
    const reason = status === "Rejected"
      ? String(rejectionReason || reviewNote).trim()
      : String(reviewNote).trim();
    if (status === "Rejected" && (reason.length < 5 || reason.length > 1000)) {
      return res.status(400).json({
        message: "Provide a rejection explanation between 5 and 1000 characters.",
      });
    }
    const submission = await withMongoTransaction(async (session) => {
      const reviewed = await TaskSubmission.findOneAndUpdate(
        { _id: req.params.id, status: { $in: ["Pending", "Appealed"] } },
        {
          $set: {
            status,
            rejectionReason: status === "Rejected" ? reason : "",
            reviewedBy: req.user.userId,
            reviewedAt: new Date(),
          },
          $unset: { activeTaskKey: 1 },
          $push: {
            reviewHistory: {
              status,
              reason,
              reviewerId: req.user.userId,
              createdAt: new Date(),
            },
          },
        },
        { new: true, session },
      );
      if (!reviewed) {
        const exists = await TaskSubmission.exists({ _id: req.params.id }).session(session);
        const error = new Error(
          exists ? "Submission has already been reviewed." : "Submission not found.",
        );
        error.statusCode = exists ? 409 : 404;
        throw error;
      }

      const task = await Task.findById(reviewed.taskId).session(session);
      let earningMessage = "";
      if (status === "Approved") {
        if (!task) {
          const error = new Error("The task no longer exists; the submission was not approved.");
          error.statusCode = 409;
          throw error;
        }
        if (task.capacity !== null && task.completedCount >= task.capacity) {
          const error = new Error("Task capacity has been filled; this submission cannot be approved.");
          error.statusCode = 409;
          throw error;
        }
        const reservedCount = Number(task.reservedCount || 0);
        await Task.updateOne(
          { _id: task._id },
          { $inc: { completedCount: 1, reservedCount: reservedCount > 0 ? -1 : 0 } },
          { session },
        );
        const user = await User.findById(reviewed.userId).session(session);
        if (!user) {
          const error = new Error("Submission owner no longer exists.");
          error.statusCode = 404;
          throw error;
        }
        const platformSettings = await SystemSetting.findOne({ key: "platform" }).session(session);
        const vipSettings = getVipSettings(platformSettings);
        const vipMembership = await VipMembership.findOne({
          userId: user._id,
          status: "Approved",
        }).session(session);
        const baseRewardAmount = Number.isFinite(reviewed.rewardSnapshot)
          ? reviewed.rewardSnapshot
          : task.reward;
        const now = new Date();
        const dayTimezone = platformSettings?.taskPlanDayTimezone || "Africa/Addis_Ababa";
        const todayDate = getDayKey(now, dayTimezone);
        const plan = reviewed.userPlanId
          ? await UserPlan.findOne({
            _id: reviewed.userPlanId,
            userId: reviewed.userId,
          }).session(session)
          : null;
        let creditedRewardMinor = 0;
        let planEarningReason = "missing_plan";
        let taskUpliftAmount = 0;
        const getPlanReason = (currentPlan) => {
          if (!currentPlan) return "missing_plan";
          if (Number(currentPlan.totalEarnedMinor || 0) >= Number(currentPlan.totalCapMinor || 0)) {
            return "total_cap_reached";
          }
          if (
            currentPlan.status !== "Active" ||
            currentPlan.startDate > now ||
            currentPlan.endDate < now
          ) {
            return "plan_ended";
          }
          const currentTodayTaskCount = currentPlan.todayDate === todayDate
            ? Number(currentPlan.todayTaskCount || 0)
            : 0;
          const currentTodayEarnedMinor = currentPlan.todayDate === todayDate
            ? Number(currentPlan.todayEarnedMinor || 0)
            : 0;
          if (
            currentPlan.maxTasksPerDay &&
            currentTodayTaskCount >= currentPlan.maxTasksPerDay
          ) {
            return "max_tasks_reached";
          }
          if (currentTodayEarnedMinor >= currentPlan.dailyTaskCapMinor) {
            return "daily_cap_reached";
          }
          return null;
        };

        if (plan) {
          planEarningReason = getPlanReason(plan);
          if (
            planEarningReason === "plan_ended" ||
            planEarningReason === "total_cap_reached"
          ) {
            if (plan.status === "Active") {
              await UserPlan.updateOne(
                { _id: plan._id, status: "Active" },
                { $set: { status: "Completed", completedAt: now } },
                { session },
              );
            }
          } else if (!planEarningReason) {
            const scaledReward = baseRewardAmount * Number(plan.rewardMultiplier || 1);
            taskUpliftAmount = vipMembership && vipSettings.enabled
              ? Math.round(scaledReward * vipSettings.taskUpliftPercent) / 100
              : 0;
            const requestedRewardMinor = toMinorUnits(scaledReward + taskUpliftAmount);
            if (requestedRewardMinor === null || requestedRewardMinor < 0) {
              throw new Error("Task reward could not be represented in minor currency units.");
            }

            const dayEarnedExpr = {
              $cond: [
                { $eq: ["$todayDate", todayDate] },
                { $ifNull: ["$todayEarnedMinor", 0] },
                0,
              ],
            };
            const dayTaskCountExpr = {
              $cond: [
                { $eq: ["$todayDate", todayDate] },
                { $ifNull: ["$todayTaskCount", 0] },
                0,
              ],
            };
            const totalEarnedExpr = { $ifNull: ["$totalEarnedMinor", 0] };
            const allowedRewardExpr = {
              $max: [
                0,
                {
                  $min: [
                    requestedRewardMinor,
                    { $subtract: ["$dailyTaskCapMinor", dayEarnedExpr] },
                    { $subtract: ["$totalCapMinor", totalEarnedExpr] },
                  ],
                },
              ],
            };
            const nextTotalEarnedExpr = {
              $add: [totalEarnedExpr, allowedRewardExpr],
            };
            const capConditions = [
              { $lt: [totalEarnedExpr, "$totalCapMinor"] },
              { $gt: [allowedRewardExpr, 0] },
            ];
            if (plan.maxTasksPerDay) {
              capConditions.push({
                $lt: [dayTaskCountExpr, plan.maxTasksPerDay],
              });
            }
            const updatedPlan = await UserPlan.findOneAndUpdate(
              {
                _id: plan._id,
                userId: reviewed.userId,
                status: "Active",
                startDate: { $lte: now },
                endDate: { $gte: now },
                $expr: { $and: capConditions },
              },
              [{
                $set: {
                  todayDate,
                  todayEarnedMinor: { $add: [dayEarnedExpr, allowedRewardExpr] },
                  todayTaskCount: { $add: [dayTaskCountExpr, 1] },
                  totalEarnedMinor: nextTotalEarnedExpr,
                  status: {
                    $cond: [
                      { $gte: [nextTotalEarnedExpr, "$totalCapMinor"] },
                      "Completed",
                      "Active",
                    ],
                  },
                  completedAt: {
                    $cond: [
                      { $gte: [nextTotalEarnedExpr, "$totalCapMinor"] },
                      now,
                      "$completedAt",
                    ],
                  },
                },
              }],
              { new: true, session, updatePipeline: true },
            );
            if (updatedPlan) {
              const todayEarnedMinor = plan.todayDate === todayDate
                ? Number(plan.todayEarnedMinor || 0)
                : 0;
              const todayTaskCount = plan.todayDate === todayDate
                ? Number(plan.todayTaskCount || 0)
                : 0;
              creditedRewardMinor = calculateAllowedTaskRewardMinor({
                requestedRewardMinor,
                dailyTaskCapMinor: plan.dailyTaskCapMinor,
                totalCapMinor: plan.totalCapMinor,
                todayEarnedMinor,
                totalEarnedMinor: plan.totalEarnedMinor,
                todayTaskCount,
                maxTasksPerDay: plan.maxTasksPerDay,
              });
              planEarningReason = creditedRewardMinor > 0 ? "paid" : "daily_cap_reached";
            } else {
              const currentPlan = await UserPlan.findById(plan._id).session(session);
              planEarningReason = getPlanReason(currentPlan) ||
                (requestedRewardMinor === 0 ? "zero_reward" : "daily_cap_reached");
              if (
                currentPlan &&
                (planEarningReason === "plan_ended" || planEarningReason === "total_cap_reached") &&
                currentPlan.status === "Active"
              ) {
                await UserPlan.updateOne(
                  { _id: currentPlan._id, status: "Active" },
                  { $set: { status: "Completed", completedAt: now } },
                  { session },
                );
              }
            }
            if (creditedRewardMinor > 0) {
              const rewardAmount = creditedRewardMinor / 100;
              user.balance = Number((Number(user.balance) + rewardAmount).toFixed(2));
              await user.save({ session });
              await LedgerEntry.create([{
                userId: reviewed.userId,
                type: "task_reward",
                amount: rewardAmount,
                transactionKey: `task-reward:${reviewed._id}`,
                reference: {
                  taskId: task._id,
                  submissionId: reviewed._id,
                  userPlanId: plan._id,
                  baseAmount: baseRewardAmount,
                  rewardMultiplier: plan.rewardMultiplier,
                  vipUpliftAmount: taskUpliftAmount,
                  vipUpliftPercent: vipMembership && vipSettings.enabled
                    ? vipSettings.taskUpliftPercent
                    : 0,
                  creditedRewardMinor,
                },
              }], { session });
            }
          }
        }
        reviewed.creditedRewardMinor = creditedRewardMinor;
        reviewed.planEarningReason = planEarningReason;
        await reviewed.save({ session });
        earningMessage = creditedRewardMinor > 0
          ? `${(creditedRewardMinor / 100).toFixed(2)} ETB task earnings credited.`
          : `No task earnings credited (${planEarningReason.replace(/_/g, " ")}).`;

      } else if (task && task.reservedCount > 0) {
        await Task.updateOne(
          { _id: task._id, reservedCount: { $gt: 0 } },
          { $inc: { reservedCount: -1 } },
          { session },
        );
      }
      await AuditLog.create([{
        adminId: req.user.userId,
        action: "submission_review",
        targetType: "TaskSubmission",
        targetId: reviewed._id,
        details: {
          status,
          reason,
          taskId: reviewed.taskId,
          userId: reviewed.userId,
          creditedRewardMinor: reviewed.creditedRewardMinor,
          planEarningReason: reviewed.planEarningReason,
        },
      }], { session });
      await Notification.create([{
        userId: reviewed.userId,
        title: status === "Approved" ? "Task submission approved" : "Task submission rejected",
        message: task
          ? status === "Rejected"
            ? `Your submission for "${task.title}" was rejected: ${reason}`
            : `Your submission for "${task.title}" was approved. ${earningMessage}`
          : `Your task submission was ${status.toLowerCase()}.`,
      }], { session });
      return reviewed;
    });
    res.json({
      message: `Submission ${status.toLowerCase()} successfully.`,
      submission,
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to update submission.",
    });
  }
});

router.get("/withdrawals", async (req, res) => {
  try {
    const withdrawals = await WithdrawalRequest.find()
      .select("-payoutEvidence")
      .populate("userId", "name phone")
      .populate("payoutOperatorId", "name phone")
      .populate("payoutSubmittedBy", "name phone")
      .populate("payoutVerifiedBy", "name phone")
      .sort({ createdAt: -1 });
    res.json(withdrawals);
  } catch (error) {
    console.error("Admin withdrawal list error:", error);
    res.status(500).json({ message: "Unable to load withdrawals." });
  }
});

router.get("/withdrawals/:id/payout-evidence", async (req, res) => {
  try {
    const withdrawal = await WithdrawalRequest.findById(req.params.id)
      .select("status paymentReference payoutEvidence payoutSubmittedBy")
      .populate("payoutSubmittedBy", "name phone");
    if (!withdrawal) return res.status(404).json({ message: "Withdrawal request not found." });
    if (withdrawal.status !== "Awaiting Verification") {
      return res.status(409).json({ message: "Payout evidence is only available while verification is pending." });
    }
    res.json({
      paymentReference: withdrawal.paymentReference,
      payoutEvidence: withdrawal.payoutEvidence,
      payoutSubmittedBy: withdrawal.payoutSubmittedBy,
    });
  } catch (error) {
    console.error("Payout evidence read error:", error);
    res.status(500).json({ message: "Unable to load payout evidence." });
  }
});

router.get("/deposits", async (req, res) => {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 50);
    const [deposits, total] = await Promise.all([
      DepositRequest.aggregate([
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        {
          $addFields: {
            hasPaymentEvidence: {
              $or: [
                { $gt: [{ $strLenBytes: { $ifNull: ["$paymentEvidence", ""] } }, 0] },
                { $gt: [{ $strLenBytes: { $ifNull: ["$paymentEvidenceStorageKey", ""] } }, 0] },
                { $gt: [{ $strLenBytes: { $ifNull: ["$paymentEvidenceUrl", ""] } }, 0] },
              ],
            },
            hasCollectionEvidence: {
              $or: [
                { $gt: [{ $strLenBytes: { $ifNull: ["$collectionEvidence", ""] } }, 0] },
                { $gt: [{ $strLenBytes: { $ifNull: ["$collectionEvidenceStorageKey", ""] } }, 0] },
                { $gt: [{ $strLenBytes: { $ifNull: ["$collectionEvidenceUrl", ""] } }, 0] },
              ],
            },
          },
        },
        {
          $project: {
            orderId: 1,
            amount: 1,
            amountMinor: 1,
            userId: 1,
            investmentProductName: 1,
            paymentMethod: 1,
            reference: 1,
            originalReference: 1,
            status: 1,
            createdAt: 1,
            collectionAgentId: 1,
            collectionStatus: 1,
            collectionReference: 1,
            settlementId: 1,
            userBonus: 1,
            referralCommission: 1,
            verificationNote: 1,
            evidenceChecked: 1,
            adminCollectionReviewRequired: 1,
            adminCollectionReviewAt: 1,
            adminCollectionReviewReason: 1,
            statementMatchStatus: 1,
            secondReviewRequired: 1,
            secondReviewBy: 1,
            secondReviewAt: 1,
            secondReviewNote: 1,
            agentFeeMinor: 1,
            agentFeeCreditedAt: 1,
            agentFeeReversedAt: 1,
            agentFeeReversalReason: 1,
            hasPaymentEvidence: 1,
            hasCollectionEvidence: 1,
          },
        },
      ]),
      DepositRequest.countDocuments(),
    ]);
    await DepositRequest.populate(deposits, [
      { path: "userId", select: "name phone" },
      { path: "collectionAgentId", select: "name phone" },
      { path: "settlementId", select: "status transferReference amount" },
    ]);
    res.json({
      deposits,
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(Math.ceil(total / limit), 1),
      },
    });
  } catch (error) {
    console.error("Admin deposits list error:", error);
    res.status(500).json({ message: "Unable to load deposits." });
  }
});

router.get("/deposits/:id/evidence/:kind", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) ||
      !["payment", "collection"].includes(req.params.kind)) {
      return res.status(400).json({ message: "Invalid deposit evidence request." });
    }
    const prefix = req.params.kind === "payment" ? "payment" : "collection";
    const evidenceField = `${prefix}Evidence`;
    const keyField = `${prefix}EvidenceStorageKey`;
    const contentTypeField = `${prefix}EvidenceContentType`;
    const deposit = await DepositRequest.findById(req.params.id)
      .select(`${evidenceField} ${keyField} ${contentTypeField}`)
      .lean();
    if (!deposit) return res.status(404).json({ message: "Deposit not found." });
    const evidence = await readEvidence({
      key: deposit[keyField],
      legacyDataUri: deposit[evidenceField],
      contentType: deposit[contentTypeField],
    });
    return streamEvidence(res, evidence);
  } catch (error) {
    console.error("Admin deposit evidence error:", error.name);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to load deposit evidence.",
    });
  }
});

router.get("/referrals/flagged", async (_req, res) => {
  try {
    const referrals = await Referral.find({ status: "Flagged" })
      .populate("referrerId", "name phone")
      .populate("referredUserId", "name phone")
      .populate("reviewedBy", "name")
      .sort({ createdAt: -1 })
      .limit(100);
    res.json(referrals);
  } catch (error) {
    console.error("Flagged referral list error:", error);
    res.status(500).json({ message: "Unable to load flagged referrals." });
  }
});

router.patch("/referrals/:id", validateBody(financialSchemas.referralReview), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid referral ID." });
    }
    const referral = await Referral.findById(req.params.id);
    if (!referral) return res.status(404).json({ message: "Referral not found." });

    const previousStatus = referral.status;
    const { status, reviewNote } = req.body;
    referral.status = status;
    referral.reviewedBy = req.user.userId;
    referral.reviewedAt = new Date();
    referral.reviewNote = reviewNote;
    await referral.save();
    await AuditLog.create({
      adminId: req.user.userId,
      action: "referral_fraud_review",
      targetType: "Referral",
      targetId: referral._id,
      details: { previousStatus, status, reviewNote },
    });
    res.json({ message: `Referral marked ${status.toLowerCase()}.`, referral });
  } catch (error) {
    console.error("Referral review error:", error);
    res.status(500).json({ message: "Unable to review the referral." });
  }
});

router.get("/agent-settlements", async (req, res) => {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 50);
    const [settlements, total] = await Promise.all([
      AgentSettlement.aggregate([
        { $sort: { status: 1, createdAt: -1, _id: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        {
          $addFields: {
            hasTransferEvidence: {
              $or: [
                { $gt: [{ $strLenBytes: { $ifNull: ["$transferEvidence", ""] } }, 0] },
                { $gt: [{ $strLenBytes: { $ifNull: ["$transferEvidenceStorageKey", ""] } }, 0] },
                { $gt: [{ $strLenBytes: { $ifNull: ["$transferEvidenceUrl", ""] } }, 0] },
              ],
            },
          },
        },
        {
          $project: {
            agentId: 1,
            depositRequestIds: 1,
            amount: 1,
            amountMinor: 1,
            transferReference: 1,
            status: 1,
            submittedAt: 1,
            reviewedBy: 1,
            reviewedAt: 1,
            verificationNote: 1,
            officialAccountEvidenceChecked: 1,
            hasTransferEvidence: 1,
          },
        },
      ]),
      AgentSettlement.countDocuments(),
    ]);
    await AgentSettlement.populate(settlements, [
      { path: "agentId", select: "name phone" },
      {
        path: "depositRequestIds",
        select: "orderId amount userId collectionReference statementMatchStatus",
        populate: { path: "userId", select: "name phone" },
      },
    ]);
    res.json({
      settlements,
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(Math.ceil(total / limit), 1),
      },
    });
  } catch (error) {
    console.error("Agent settlement list error:", error);
    res.status(500).json({ message: "Unable to load agent settlements." });
  }
});

router.get("/agent-settlements/:id/evidence", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid settlement." });
    }
    const settlement = await AgentSettlement.findById(req.params.id)
      .select("transferEvidence transferEvidenceStorageKey transferEvidenceContentType")
      .lean();
    if (!settlement) return res.status(404).json({ message: "Settlement not found." });
    const evidence = await readEvidence({
      key: settlement.transferEvidenceStorageKey,
      legacyDataUri: settlement.transferEvidence,
      contentType: settlement.transferEvidenceContentType,
    });
    return streamEvidence(res, evidence);
  } catch (error) {
    console.error("Agent settlement evidence error:", error.name);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to load settlement evidence.",
    });
  }
});

router.patch("/agent-settlements/:id", validateBody(financialSchemas.settlementReview), async (req, res) => {
  try {
    const { status, verificationNote, evidenceChecked } = req.body;
    const note = typeof verificationNote === "string" ? verificationNote.trim() : "";
    if (!["Verified", "Rejected"].includes(status) || !note || note.length > 500) {
      return res.status(400).json({ message: "Choose Verified or Rejected and record a verification note." });
    }
    if (status === "Verified" && evidenceChecked !== true) {
      return res.status(400).json({ message: "Confirm the official account receipt was checked before verifying." });
    }
    const reviewedSettlement = await withMongoTransaction(async (session) => {
      const settlement = await AgentSettlement.findOne({
        _id: req.params.id,
        status: "Submitted",
      }).session(session);
      if (!settlement) {
        const exists = await AgentSettlement.exists({ _id: req.params.id }).session(session);
        const error = new Error(exists ? "Settlement has already been reviewed." : "Settlement not found.");
        error.statusCode = exists ? 409 : 404;
        throw error;
      }
      if (String(settlement.agentId) === String(req.user.userId)) {
        const error = new Error("You cannot review your own settlement.");
        error.statusCode = 403;
        throw error;
      }
      const deposits = await DepositRequest.find({
        _id: { $in: settlement.depositRequestIds },
        settlementId: settlement._id,
        collectionAgentId: settlement.agentId,
        collectionStatus: "Submitted for Settlement",
        status: "Pending",
      }).session(session);
      if (deposits.length !== settlement.depositRequestIds.length) {
        const error = new Error("Settlement deposits changed; reconcile the batch before reviewing it.");
        error.statusCode = 409;
        throw error;
      }
      const depositAmountsMinor = deposits.map(
        (deposit) => deposit.amountMinor || toMinorUnits(deposit.amount),
      );
      if (depositAmountsMinor.some((amount) => !Number.isSafeInteger(amount) || amount <= 0)) {
        const error = new Error("Settlement contains a deposit with an invalid amount; reconcile the batch before reviewing it.");
        error.statusCode = 409;
        throw error;
      }
      const totalMinor = depositAmountsMinor.reduce((sum, amount) => sum + amount, 0);
      const settlementAmountMinor = settlement.amountMinor || toMinorUnits(settlement.amount);
      const platformSettings = await SystemSetting.findOne({ key: "platform" })
        .select("agentRandomAuditPercentage agentFeeType agentFeeValueMinor agentFeeRateBasisPoints")
        .session(session)
        .lean();
      const randomAuditPercentage = platformSettings?.agentRandomAuditPercentage || 0;
      if (totalMinor !== settlementAmountMinor) {
        const error = new Error("Settlement amount does not match the collected deposit orders.");
        error.statusCode = 409;
        throw error;
      }
      settlement.amountMinor = settlementAmountMinor;

      settlement.status = status;
      settlement.reviewedBy = req.user.userId;
      settlement.reviewedAt = new Date();
      settlement.verificationNote = note;
      settlement.officialAccountEvidenceChecked = evidenceChecked === true;
      await settlement.save({ session });
      let totalAgentFeeMinor = 0;
      if (status === "Verified") {
        const agent = await User.findOne({
          _id: settlement.agentId,
          role: "support_agent",
        })
          .select("agentProfile")
          .session(session)
          .lean();
        if (!agent) {
          const error = new Error("Settlement agent no longer exists.");
          error.statusCode = 404;
          throw error;
        }
        const feeConfig = resolveAgentFee(agent.agentProfile, platformSettings || {});
        const agentUpdate = await User.updateOne(
          {
            _id: settlement.agentId,
            "agentProfile.unsettledAmountMinor": { $gte: totalMinor },
          },
          { $inc: { "agentProfile.unsettledAmountMinor": -totalMinor } },
          { session },
        );
        if (agentUpdate.modifiedCount !== 1) {
          const error = new Error("Agent unsettled-amount counter does not match this settlement; reconcile before verifying.");
          error.statusCode = 409;
          throw error;
        }

        for (const [index, deposit] of deposits.entries()) {
          const depositAmountMinor = depositAmountsMinor[index];
          const agentFeeMinor = calculateAgentFeeMinor(depositAmountMinor, feeConfig);
          if (agentFeeMinor > depositAmountMinor) {
            const error = new Error("Configured agent fee exceeds a collection amount; update the fee before verifying this settlement.");
            error.statusCode = 409;
            throw error;
          }
          totalAgentFeeMinor += agentFeeMinor;
          const bonusAmountMinor = toMinorUnits(deposit.userBonus || 0);
          if (bonusAmountMinor === null || bonusAmountMinor < 0) {
            const error = new Error("Deposit bonus amount is invalid; reconcile before verifying.");
            error.statusCode = 409;
            throw error;
          }
          const reviewedAt = new Date();
          const secondReviewRequired =
            crypto.randomInt(0, 100) < randomAuditPercentage;
          const depositUpdate = await DepositRequest.updateOne(
            {
              _id: deposit._id,
              status: "Pending",
              settlementId: settlement._id,
              collectionStatus: "Submitted for Settlement",
            },
            {
              $set: {
                status: "Approved",
                collectionStatus: "Settled",
                amountMinor: depositAmountMinor,
                reviewedBy: req.user.userId,
                reviewedAt,
                verificationNote: note,
                evidenceChecked: true,
                verificationMethod: "manual",
                verifiedBy: req.user.userId,
                verifiedAt: reviewedAt,
                adminCollectionReviewRequired: false,
                secondReviewRequired,
                secondReviewBy: null,
                secondReviewAt: null,
                secondReviewNote: "",
                agentFeeMinor,
                agentFeeCreditedAt: reviewedAt,
                agentFeeReversedAt: null,
                agentFeeReversalReason: "",
              },
            },
            { session },
          );
          if (depositUpdate.modifiedCount !== 1) {
            const error = new Error("A settlement deposit changed while verification was in progress.");
            error.statusCode = 409;
            throw error;
          }

          const userUpdate = await User.updateOne(
            { _id: deposit.userId, role: "user" },
            { $inc: { balance: (depositAmountMinor + bonusAmountMinor) / 100 } },
            { session },
          );
          if (userUpdate.modifiedCount !== 1) {
            const error = new Error("Deposit owner no longer exists.");
            error.statusCode = 404;
            throw error;
          }

          await LedgerEntry.create([{
            userId: deposit.userId,
            type: "deposit",
            amount: depositAmountMinor / 100,
            transactionKey: `deposit:${deposit._id}`,
            reference: {
              depositRequestId: deposit._id,
              paymentReference: deposit.reference,
              settlementId: settlement._id,
            },
          }, {
            userId: deposit.userId,
            type: "recharge_bonus",
            amount: bonusAmountMinor / 100,
            transactionKey: `recharge-bonus:${deposit._id}`,
            reference: {
              depositRequestId: deposit._id,
              rate: deposit.bonusRate,
              settlementId: settlement._id,
            },
          }], { session });
          if (agentFeeMinor > 0) {
            const creditedAgent = await User.updateOne(
              { _id: settlement.agentId, role: "support_agent" },
              { $inc: { balance: agentFeeMinor / 100 } },
              { session },
            );
            if (creditedAgent.modifiedCount !== 1) {
              const error = new Error("Settlement agent no longer exists.");
              error.statusCode = 404;
              throw error;
            }
            await LedgerEntry.create([{
              userId: settlement.agentId,
              type: "agent_fee",
              amount: agentFeeMinor / 100,
              transactionKey: `agent-fee:${deposit._id}`,
              reference: {
                depositRequestId: deposit._id,
                settlementId: settlement._id,
              },
            }], { session });
          }
          await Notification.create([{
            userId: deposit.userId,
            title: "Recharge approved",
            message: `${deposit.amount.toFixed(2)} ETB recharge was approved after settlement verification.`,
          }], { session });
        }
        if (totalAgentFeeMinor > 0) {
          await Notification.create([{
            userId: settlement.agentId,
            title: "Agent collection fees credited",
            message: `${(totalAgentFeeMinor / 100).toFixed(2)} ETB in collection fees was credited after settlement verification.`,
          }], { session });
        }
      } else {
        await DepositRequest.updateMany(
          { _id: { $in: settlement.depositRequestIds }, settlementId: settlement._id },
          {
            $set: { collectionStatus: "Collected" },
            $unset: { settlementId: 1 },
          },
          { session },
        );
      }
      await AuditLog.create([{
        adminId: req.user.userId,
        action: "agent_settlement_review",
        targetType: "AgentSettlement",
        targetId: settlement._id,
        details: {
          status,
          amount: settlement.amount,
          verificationNote: note,
          officialAccountEvidenceChecked: settlement.officialAccountEvidenceChecked,
          agentFeeTotalMinor: totalAgentFeeMinor,
        },
      }], { session });
      await Notification.create([{
        userId: settlement.agentId,
        title: `Settlement ${status.toLowerCase()}`,
        message: `Your ${settlement.amount.toFixed(2)} ETB settlement was ${status.toLowerCase()}: ${note}`,
      }], { session });
      return settlement;
    });
    res.json({ message: `Settlement ${status.toLowerCase()}.`, settlement: reviewedSettlement });
  } catch (error) {
    console.error("Agent settlement review error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to review the settlement.",
    });
  }
});

router.post("/agent-statements/import", async (req, res) => {
  try {
    const rows = parseAgentStatementCsv(req.body?.csvContent);
    const fileName = String(req.body?.fileName || "agent-statement.csv")
      .split(/[\\/]/)
      .pop()
      .trim()
      .slice(0, 120) || "agent-statement.csv";
    const imported = await withMongoTransaction(async (session) => {
      const importRecord = new AgentStatementImport({
        fileName,
        importedBy: req.user.userId,
        rowCount: rows.length,
        matchedCount: 0,
        unmatchedCount: 0,
      });
      await importRecord.save({ session });

      const settings = await SystemSetting.findOne({ key: "platform" })
        .select("taskPlanDayTimezone")
        .session(session)
        .lean();
      const dayTimezone = settings?.taskPlanDayTimezone || "Africa/Addis_Ababa";
      const deposits = await DepositRequest.find({
        normalizedCollectionReference: { $in: rows.map((row) => row.normalizedReference) },
        collectionAgentId: { $exists: true, $ne: null },
        collectionStatus: { $in: ["Collected", "Submitted for Settlement", "Settled"] },
      })
        .select("_id normalizedCollectionReference amount amountMinor collectionReceivedAt collectionStatus")
        .session(session)
        .lean();
      const depositsByReference = new Map(
        deposits.map((deposit) => [deposit.normalizedCollectionReference, deposit]),
      );
      const lineRecords = [];
      const matchedDeposits = [];
      for (const row of rows) {
        const deposit = depositsByReference.get(row.normalizedReference);
        const depositAmountMinor = deposit?.amountMinor || toMinorUnits(deposit?.amount);
        const depositDate = deposit?.collectionReceivedAt;
        const sameDate = depositDate instanceof Date &&
          getDayKey(depositDate, dayTimezone) === getDayKey(row.transactionDate, dayTimezone);
        const matched = Boolean(deposit) &&
          depositAmountMinor === row.amountMinor &&
          sameDate;
        const matchReason = matched
          ? ""
          : !deposit
            ? "No collection found for this reference."
            : !sameDate
              ? "Collection date does not match."
              : "Collection amount does not match.";
        lineRecords.push({
          importId: importRecord._id,
          rowNumber: row.rowNumber,
          reference: row.reference,
          normalizedReference: row.normalizedReference,
          amountMinor: row.amountMinor,
          transactionDate: row.transactionDate,
          status: matched ? "matched" : "unmatched",
          matchReason,
          depositRequestId: deposit?._id,
        });
        if (deposit) {
          matchedDeposits.push({ deposit, matched });
        }
      }

      for (const { deposit, matched } of matchedDeposits) {
        const update = await DepositRequest.updateOne(
          { _id: deposit._id },
          {
            $set: {
              statementMatchStatus: matched ? "matched" : "unmatched",
              statementImportId: importRecord._id,
              ...(matched ? { statementMatchedAt: new Date() } : { statementMatchedAt: null }),
            },
          },
          { session },
        );
        if (update.modifiedCount !== 1) {
          const error = new Error("A collection changed while the statement was being matched.");
          error.statusCode = 409;
          throw error;
        }
      }
      const matchedCount = lineRecords.filter((line) => line.status === "matched").length;
      importRecord.matchedCount = matchedCount;
      importRecord.unmatchedCount = lineRecords.length - matchedCount;
      await importRecord.save({ session });
      await AgentStatementLine.insertMany(lineRecords, { session, ordered: true });
      await AuditLog.create([{
        adminId: req.user.userId,
        action: "agent_statement_import",
        targetType: "AgentStatementImport",
        targetId: importRecord._id,
        details: {
          fileName,
          rowCount: lineRecords.length,
          matchedCount,
          unmatchedCount: lineRecords.length - matchedCount,
        },
      }], { session });
      return importRecord;
    });
    res.status(201).json({
      message: `Statement imported: ${imported.matchedCount} matched, ${imported.unmatchedCount} unmatched.`,
      import: imported,
    });
  } catch (error) {
    console.error("Agent statement import error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to import the agent statement.",
    });
  }
});

router.get("/agent-statement-imports", async (req, res) => {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 10, 1), 50);
    const [imports, total] = await Promise.all([
      AgentStatementImport.find()
        .select("fileName importedBy rowCount matchedCount unmatchedCount createdAt")
        .populate("importedBy", "name")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AgentStatementImport.countDocuments(),
    ]);
    res.json({
      imports,
      pagination: { page, limit, total, pages: Math.max(Math.ceil(total / limit), 1) },
    });
  } catch (error) {
    console.error("Agent statement import list error:", error);
    res.status(500).json({ message: "Unable to load agent statement imports." });
  }
});

router.get("/agent-statement-imports/:id/rows", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid statement import." });
    }
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const [rows, total] = await Promise.all([
      AgentStatementLine.find({ importId: req.params.id })
        .select("rowNumber reference amountMinor transactionDate status matchReason depositRequestId")
        .sort({ rowNumber: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AgentStatementLine.countDocuments({ importId: req.params.id }),
    ]);
    res.json({
      rows,
      pagination: { page, limit, total, pages: Math.max(Math.ceil(total / limit), 1) },
    });
  } catch (error) {
    console.error("Agent statement row list error:", error);
    res.status(500).json({ message: "Unable to load statement rows." });
  }
});

router.patch("/deposits/:id/second-review", async (req, res) => {
  try {
    const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
    if (!mongoose.isValidObjectId(req.params.id) || note.length < 5 || note.length > 500) {
      return res.status(400).json({ message: "Provide a valid deposit and a second-review note of 5 to 500 characters." });
    }
    const reviewedDeposit = await withMongoTransaction(async (session) => {
      const deposit = await DepositRequest.findOne({
        _id: req.params.id,
        status: "Approved",
        secondReviewRequired: true,
        secondReviewAt: null,
      }).session(session);
      if (!deposit) {
        const error = new Error("This deposit is not awaiting a second review.");
        error.statusCode = 409;
        throw error;
      }
      if (String(deposit.verifiedBy) === String(req.user.userId)) {
        const error = new Error("A different administrator must complete the second review.");
        error.statusCode = 403;
        throw error;
      }
      deposit.secondReviewBy = req.user.userId;
      deposit.secondReviewAt = new Date();
      deposit.secondReviewNote = note;
      await deposit.save({ session });
      await AuditLog.create([{
        adminId: req.user.userId,
        action: "agent_collection_second_review",
        targetType: "DepositRequest",
        targetId: deposit._id,
        details: { settlementId: deposit.settlementId, note },
      }], { session });
      return deposit;
    });
    res.json({ message: "Second review recorded.", deposit: reviewedDeposit });
  } catch (error) {
    console.error("Agent collection second-review error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to complete the second review.",
    });
  }
});

router.patch("/deposits/:id/fee-reversal", async (req, res) => {
  try {
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!mongoose.isValidObjectId(req.params.id) || reason.length < 5 || reason.length > 500) {
      return res.status(400).json({ message: "Provide a valid deposit and a fee-reversal reason of 5 to 500 characters." });
    }
    const reversedDeposit = await withMongoTransaction(async (session) => {
      const deposit = await DepositRequest.findOne({
        _id: req.params.id,
        status: "Approved",
        collectionStatus: "Settled",
        agentFeeCreditedAt: { $exists: true },
        agentFeeMinor: { $gt: 0 },
        agentFeeReversedAt: null,
      }).session(session);
      if (!deposit) {
        const error = new Error("This collection has no unreversed agent fee to claw back.");
        error.statusCode = 409;
        throw error;
      }
      if (String(deposit.verifiedBy) === String(req.user.userId)) {
        const error = new Error("A different administrator must reverse a fee from a collection they verified.");
        error.statusCode = 403;
        throw error;
      }
      const feeMinor = deposit.agentFeeMinor;
      const agentUpdate = await User.updateOne(
        { _id: deposit.collectionAgentId, role: "support_agent" },
        { $inc: { balance: -(feeMinor / 100) } },
        { session },
      );
      if (agentUpdate.modifiedCount !== 1) {
        const error = new Error("The agent account no longer exists.");
        error.statusCode = 404;
        throw error;
      }
      const reversedAt = new Date();
      const depositUpdate = await DepositRequest.updateOne(
        {
          _id: deposit._id,
          agentFeeMinor: feeMinor,
          agentFeeReversedAt: null,
        },
        {
          $set: {
            agentFeeReversedAt: reversedAt,
            agentFeeReversalReason: reason,
          },
        },
        { session },
      );
      if (depositUpdate.modifiedCount !== 1) {
        const error = new Error("The collection fee was already reversed.");
        error.statusCode = 409;
        throw error;
      }
      await LedgerEntry.create([{
        userId: deposit.collectionAgentId,
        type: "agent_fee_reversal",
        amount: -(feeMinor / 100),
        transactionKey: `agent-fee-reversal:${deposit._id}`,
        reference: {
          depositRequestId: deposit._id,
          settlementId: deposit.settlementId,
          reason,
        },
      }], { session });
      await AuditLog.create([{
        adminId: req.user.userId,
        action: "agent_collection_fee_reversed",
        targetType: "DepositRequest",
        targetId: deposit._id,
        details: { agentId: deposit.collectionAgentId, feeMinor, reason },
      }], { session });
      await Notification.create([{
        userId: deposit.collectionAgentId,
        title: "Agent collection fee reversed",
        message: `${(feeMinor / 100).toFixed(2)} ETB fee was reversed: ${reason}`,
      }], { session });
      return deposit;
    });
    res.json({
      message: `${(reversedDeposit.agentFeeMinor / 100).toFixed(2)} ETB agent fee reversed.`,
    });
  } catch (error) {
    console.error("Agent fee reversal error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to reverse the agent fee.",
    });
  }
});

router.patch("/deposits/:id", validateBody(financialSchemas.depositReview), async (req, res) => {
  try {
    const { status, verificationNote, evidenceChecked = false } = req.body;
    if (!["Approved", "Rejected"].includes(status)) {
      return res.status(400).json({ message: "Status must be Approved or Rejected." });
    }
    if (!verificationNote?.trim()) {
      return res.status(400).json({ message: "A verification note is required." });
    }
    if (status === "Approved" && evidenceChecked !== true) {
      return res.status(400).json({
        message: "Confirm the payment evidence was checked before approving this deposit.",
      });
    }
    const reviewedDeposit = await withMongoTransaction(async (session) => {
      const deposit = await DepositRequest.findOne({
        _id: req.params.id,
        status: "Pending",
      }).session(session);
      if (!deposit) {
        const exists = await DepositRequest.exists({ _id: req.params.id }).session(session);
        const error = new Error(
          exists ? "Deposit has already been reviewed." : "Deposit not found.",
        );
        error.statusCode = exists ? 409 : 404;
        throw error;
      }

      if (deposit.collectionAgentId) {
        if (status === "Rejected" && deposit.collectionStatus !== "Awaiting Collection") {
          const error = new Error("A recorded agent collection cannot be rejected here; verify the settlement and approve or reconcile it.");
          error.statusCode = 409;
          throw error;
        }
        if (status === "Approved") {
          const settlement = deposit.settlementId
            ? await AgentSettlement.findOne({
                _id: deposit.settlementId,
                agentId: deposit.collectionAgentId,
                status: "Verified",
              }).session(session)
            : null;
          if (deposit.collectionStatus !== "Settled" || !settlement) {
            const error = new Error("An agent-collected deposit can only be credited after its settlement is verified.");
            error.statusCode = 409;
            throw error;
          }
        }
        if (status === "Rejected" && deposit.paymentReservationId) {
          const reservation = await PaymentReservation.findOneAndUpdate(
            {
              _id: deposit.paymentReservationId,
              agentId: deposit.collectionAgentId,
              depositRequestId: deposit._id,
              status: "PaymentSubmitted",
            },
            {
              $set: {
                status: "Cancelled",
                releasedAt: new Date(),
                releaseReason: "deposit_rejected",
              },
            },
            { new: true, session },
          );
          if (reservation) {
            const released = await User.updateOne(
              {
                _id: reservation.agentId,
                "agentProfile.pendingAmountMinor": { $gte: reservation.amountMinor },
              },
              { $inc: { "agentProfile.pendingAmountMinor": -reservation.amountMinor } },
              { session },
            );
            if (released.modifiedCount !== 1) {
              const error = new Error("Agent reservation counter mismatch; reconcile before rejecting this deposit.");
              error.statusCode = 409;
              throw error;
            }
          }
        }
      }

      deposit.status = status;
      deposit.adminCollectionReviewRequired = false;
      deposit.reviewedBy = req.user.userId;
      deposit.reviewedAt = new Date();
      deposit.verificationNote = verificationNote.trim();
      deposit.evidenceChecked = evidenceChecked === true;
      deposit.verificationMethod = "manual";
      deposit.verifiedBy = req.user.userId;
      deposit.verifiedAt = new Date();
      await deposit.save({ session });

      if (status === "Approved") {
        const user = await User.findById(deposit.userId).session(session);
        if (!user) {
          const error = new Error("Deposit owner no longer exists.");
          error.statusCode = 404;
          throw error;
        }

        const creditedAmount = deposit.amount + deposit.userBonus;
        user.balance += creditedAmount;
        await user.save({ session });
        await LedgerEntry.create([{
          userId: deposit.userId,
          type: "deposit",
          amount: deposit.amount,
          transactionKey: `deposit:${deposit._id}`,
          reference: { depositRequestId: deposit._id, paymentReference: deposit.reference },
        }, {
          userId: deposit.userId,
          type: "recharge_bonus",
          amount: deposit.userBonus,
          transactionKey: `recharge-bonus:${deposit._id}`,
          reference: { depositRequestId: deposit._id, rate: deposit.bonusRate },
        }], { session });

      }

      await AuditLog.create([{
        adminId: req.user.userId,
        action: "deposit_review",
        targetType: "DepositRequest",
        targetId: deposit._id,
        details: {
          status,
          amount: deposit.amount,
          userBonus: deposit.userBonus,
          verificationNote: deposit.verificationNote,
          evidenceChecked: deposit.evidenceChecked,
          userId: deposit.userId,
        },
      }], { session });
      await Notification.create([{
        userId: deposit.userId,
        title: status === "Approved" ? "Recharge approved" : "Recharge rejected",
        message: `${deposit.amount.toFixed(2)} ETB recharge was ${status.toLowerCase()}.`,
      }], { session });
      return deposit;
    });
    res.json({ message: `Deposit ${status.toLowerCase()}.`, deposit: reviewedDeposit });
  } catch (error) {
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to update deposit.",
    });
  }
});

router.patch("/withdrawals/:id", validateBody(financialSchemas.withdrawalReview), async (req, res) => {
  try {
    const { status, payoutOperatorId, verificationNote, evidenceChecked } = req.body;
    if (!["Processing", "Completed", "Rejected"].includes(status)) {
      return res.status(400).json({ message: "Status must be Processing, Completed, or Rejected." });
    }
    if (status === "Processing") {
      if (!mongoose.isValidObjectId(payoutOperatorId)) {
        return res.status(400).json({ message: "Select a valid finance operator before starting payout." });
      }
      const operator = await User.findOne({
        _id: payoutOperatorId,
        role: "finance_operator",
        isActive: true,
      }).select("_id");
      if (!operator) return res.status(400).json({ message: "Choose an active finance operator." });
    }
    const note = typeof verificationNote === "string" ? verificationNote.trim() : "";
    if (status === "Completed" && (!note || note.length > 500 || evidenceChecked !== true)) {
      return res.status(400).json({
        message: "Confirm the payout evidence was checked and enter a verification note.",
      });
    }
    const withdrawal = await withMongoTransaction(async (session) => {
      const current = await WithdrawalRequest.findById(req.params.id).session(session);
      if (!current) {
        const error = new Error("Withdrawal request not found.");
        error.statusCode = 404;
        throw error;
      }
      if (status === "Processing") {
        if (!["Pending", "Processing"].includes(current.status) || current.payoutSubmittedAt) {
          const error = new Error("Only an unsubmitted pending payout can be assigned to an operator.");
          error.statusCode = 409;
          throw error;
        }
        current.status = "Processing";
        current.payoutOperatorId = payoutOperatorId;
        current.reviewedBy = req.user.userId;
        current.reviewedAt = new Date();
        await current.save({ session });
        await PaymentEvent.create([{
          userId: current.userId,
          withdrawalRequestId: current._id,
          event: "processing",
          amount: current.amount,
          metadata: { payoutOperatorId },
          processedBy: req.user.userId,
        }], { session });
        await Notification.create([{
          userId: current.userId,
          title: "Withdrawal processing",
          message: "Your withdrawal has been assigned for payout processing.",
        }, {
          userId: payoutOperatorId,
          title: "Payout assigned",
          message: `A ${current.amount.toFixed(2)} ETB withdrawal has been assigned to you.`,
        }], { session });
      } else if (status === "Completed") {
        if (
          current.status !== "Awaiting Verification" ||
          !current.payoutSubmittedBy ||
          String(current.payoutSubmittedBy) === String(req.user.userId) ||
          !current.paymentReference ||
          !current.payoutEvidence
        ) {
          const error = new Error("A different admin must verify payout evidence submitted by the assigned operator.");
          error.statusCode = 409;
          throw error;
        }
        current.status = "Completed";
        current.reviewedBy = req.user.userId;
        current.reviewedAt = new Date();
        current.payoutVerifiedBy = req.user.userId;
        current.payoutVerifiedAt = new Date();
        current.payoutVerificationNote = note;
        current.payoutEvidenceChecked = true;
        await current.save({ session });
        await PaymentEvent.create([{
          userId: current.userId,
          withdrawalRequestId: current._id,
          event: "completed",
          amount: current.amount,
          metadata: { paymentReference: current.paymentReference, verificationNote: note },
          processedBy: req.user.userId,
        }], { session });
        await Notification.create([{
          userId: current.userId,
          title: "Withdrawal completed",
          message: `Your ${current.amount.toFixed(2)} ETB withdrawal was verified as paid. Reference: ${current.paymentReference}.`,
        }], { session });
      } else {
        if (!["Pending", "Processing", "Awaiting Verification"].includes(current.status)) {
          const error = new Error("Withdrawal request has already been reviewed.");
          error.statusCode = 409;
          throw error;
        }
        if (current.status === "Awaiting Verification" && (!note || evidenceChecked !== true)) {
          const error = new Error("Confirm the submitted payout failed and record the reason before releasing reserved funds.");
          error.statusCode = 400;
          throw error;
        }
        current.status = "Rejected";
        current.reviewedBy = req.user.userId;
        current.reviewedAt = new Date();
        if (current.payoutSubmittedAt) {
          current.payoutVerificationNote = note;
          current.payoutVerifiedBy = req.user.userId;
          current.payoutVerifiedAt = new Date();
          current.payoutEvidenceChecked = evidenceChecked === true;
        }
        const user = await User.findByIdAndUpdate(
          current.userId,
          { $inc: { balance: current.amount + (current.feeAmount || 0) } },
          { new: true, session },
        );
        if (!user) {
          const error = new Error("Withdrawal owner no longer exists.");
          error.statusCode = 404;
          throw error;
        }
        const entries = [{
          userId: current.userId,
          type: "withdrawal_refund",
          amount: current.amount,
          transactionKey: `withdrawal-refund:${current._id}`,
          reference: { withdrawalRequestId: current._id },
        }];
        if (current.feeAmount > 0) {
          entries.push({
            userId: current.userId,
            type: "fee_refund",
            amount: current.feeAmount,
            transactionKey: `withdrawal-fee-refund:${current._id}`,
            reference: { withdrawalRequestId: current._id },
          });
        }
        await current.save({ session });
        await LedgerEntry.create(entries, { session });
        await PaymentEvent.create([{
          userId: current.userId,
          withdrawalRequestId: current._id,
          event: "refunded",
          amount: current.amount,
          metadata: {
            reason: "admin_rejection",
            feeRefunded: current.feeAmount,
            verificationNote: note || undefined,
          },
          processedBy: req.user.userId,
        }], { session });
        await Notification.create([{
          userId: current.userId,
          title: "Withdrawal rejected",
          message: `Your ${current.amount.toFixed(2)} ETB withdrawal was rejected and refunded.`,
        }], { session });
      }
      await AuditLog.create([{
        adminId: req.user.userId,
        action: "withdrawal_review",
        targetType: "WithdrawalRequest",
        targetId: current._id,
        details: {
          status,
          amount: current.amount,
          userId: current.userId,
          payoutOperatorId: current.payoutOperatorId,
          payoutSubmittedBy: current.payoutSubmittedBy,
          riskFlags: current.riskFlags,
          paymentReference: current.paymentReference,
          verificationNote: note || undefined,
          payoutEvidenceChecked: current.payoutEvidenceChecked,
        },
      }], { session });
      return current;
    });
    res.json({ message: `Withdrawal ${status.toLowerCase()}.`, withdrawal });
  } catch (error) {
    console.error("Admin withdrawal review error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to update withdrawal.",
    });
  }
});

router.get("/settings", async (req, res) => {
  try {
    const settings = await SystemSetting.findOneAndUpdate(
      { key: "platform" },
      {
        $setOnInsert: {
          minWithdrawal: 200,
          dailyWithdrawalLimit: 0,
          monthlyWithdrawalLimit: 0,
          withdrawalRequiresVerification: false,
          unverifiedDailyWithdrawLimitMinor: 0,
          withdrawalCoolingHours: 24,
          telegramLinkExpiryMinutes: 10,
          dailyBonus: 50,
          platformFee: 5,
          taskPlanDayTimezone: "Africa/Addis_Ababa",
          agentAssignmentMode: "user_picks",
          reservationDurationMinutes: 30,
          rechargeCommissionTiers: [
            ...defaultRechargeTiers,
          ],
          vipSettings: {
            enabled: false,
            minimumSpend: 0,
            taskUpliftPercent: 0,
            storeOrderCommissionPercent: 0,
            investmentReturnUpliftPercent: 0,
          },
          rechargeAccounts: [],
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
    if (settings.rechargeCommissionTiers.some((tier) => tier.isActive === undefined)) {
      settings.rechargeCommissionTiers = settings.rechargeCommissionTiers.map((tier) => ({
        ...tier.toObject(),
        isActive: tier.isActive !== false,
      }));
      await settings.save();
    }
    res.json({
      ...settings.toObject(),
      siteContent: { ...defaultSiteContent, ...(settings.siteContent || {}) },
      announcements: settings.announcements || [],
    });
  } catch (error) {
    res.status(500).json({ message: "Unable to load settings." });
  }
});

router.put("/settings", async (req, res) => {
  try {
    const {
      minWithdrawal,
      dailyWithdrawalLimit = 0,
      monthlyWithdrawalLimit = 0,
      withdrawalRequiresVerification,
      unverifiedDailyWithdrawLimitMinor,
      withdrawalCoolingHours,
      telegramLinkExpiryMinutes,
      dailyBonus,
      platformFee,
      taskPlanDayTimezone,
      agentAssignmentMode,
      reservationDurationMinutes,
      agentSuspensionWarningThreshold,
      agentMaxCustomersPerAgent,
      agentRandomAuditPercentage,
      agentFeeType,
      agentFeeValueMinor,
      agentFeeRateBasisPoints,
      supportFirstReplyMinutes,
      supportResolveHours,
      supportTicketCategories = [],
      supportCannedReplies = [],
      agentTrustLimits = {},
      rechargeCommissionTiers = [],
      vipSettings = {},
      rechargeAccounts = [],
    } = req.body;
    const settingsValues = [
      minWithdrawal,
      dailyBonus,
      platformFee,
    ].map(Number);
    const withdrawalLimits = [dailyWithdrawalLimit, monthlyWithdrawalLimit].map(Number);
    if (
      settingsValues.some((value) => !Number.isFinite(value) || value < 0) ||
      settingsValues[2] > 100 ||
      withdrawalLimits.some((value) => !Number.isFinite(value) || value < 0)
    ) {
      return res
        .status(400)
        .json({
          message:
            "Settings must be non-negative; platform fee cannot exceed 100%.",
        });
    }
    if (
      !Array.isArray(rechargeCommissionTiers) ||
      rechargeCommissionTiers.length > 20 ||
      rechargeCommissionTiers.some((tier) => {
        const values = [tier.amount, tier.bonusRate].map(Number);
        return !Number.isFinite(values[0]) || values[0] <= 0 ||
          values.slice(1).some((value) => !Number.isFinite(value) || value < 0) ||
          values[1] > 100 ||
          tier.isActive !== undefined && typeof tier.isActive !== "boolean";
      }) ||
      new Set(rechargeCommissionTiers.map((tier) => Number(tier.amount))).size !== rechargeCommissionTiers.length
    ) {
      return res.status(400).json({
        message: "Recharge tiers must have unique positive amounts and rates from 0 to 100%.",
      });
    }
    const savedSettings = await SystemSetting.findOne({ key: "platform" })
      .select("vipSettings taskPlanDayTimezone agentAssignmentMode reservationDurationMinutes agentSuspensionWarningThreshold agentMaxCustomersPerAgent agentRandomAuditPercentage agentFeeType agentFeeValueMinor agentFeeRateBasisPoints supportFirstReplyMinutes supportResolveHours supportTicketCategories supportCannedReplies agentTrustLimits withdrawalRequiresVerification unverifiedDailyWithdrawLimitMinor withdrawalCoolingHours telegramLinkExpiryMinutes");
    if (!agentTrustLimits || typeof agentTrustLimits !== "object" || Array.isArray(agentTrustLimits)) {
      return res.status(400).json({ message: "Agent trust limits must be an object keyed by trust level." });
    }
    const currentVipSettings = getVipSettings(savedSettings);
    const normalizedTaskPlanDayTimezone =
      taskPlanDayTimezone ?? savedSettings?.taskPlanDayTimezone ?? "Africa/Addis_Ababa";
    let taskPlanTimezoneIsValid = typeof normalizedTaskPlanDayTimezone === "string" &&
      normalizedTaskPlanDayTimezone.trim().length > 0 &&
      normalizedTaskPlanDayTimezone.length <= 64;
    if (taskPlanTimezoneIsValid) {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: normalizedTaskPlanDayTimezone }).format(new Date());
      } catch {
        taskPlanTimezoneIsValid = false;
      }
    }
    if (!taskPlanTimezoneIsValid) {
      return res.status(400).json({ message: "Provide a valid IANA timezone for the task-plan day boundary." });
    }
    const normalizedAssignmentMode =
      agentAssignmentMode ?? savedSettings?.agentAssignmentMode ?? "user_picks";
    const normalizedReservationDuration =
      Number(reservationDurationMinutes ?? savedSettings?.reservationDurationMinutes ?? 30);
    const suspensionWarningThreshold = agentSuspensionWarningThreshold === undefined
      ? savedSettings?.agentSuspensionWarningThreshold
      : agentSuspensionWarningThreshold === null || agentSuspensionWarningThreshold === ""
        ? undefined
        : Number(agentSuspensionWarningThreshold);
    const maxCustomersPerAgent = agentMaxCustomersPerAgent === undefined
      ? savedSettings?.agentMaxCustomersPerAgent
      : agentMaxCustomersPerAgent === null || agentMaxCustomersPerAgent === ""
        ? undefined
        : Number(agentMaxCustomersPerAgent);
    const randomAuditPercentage = Number(
      agentRandomAuditPercentage ?? savedSettings?.agentRandomAuditPercentage ?? 0,
    );
    const normalizedAgentFeeType = agentFeeType ||
      savedSettings?.agentFeeType || "fixed";
    const normalizedAgentFeeValueMinor = Number(
      agentFeeValueMinor ?? savedSettings?.agentFeeValueMinor ?? 0,
    );
    const normalizedAgentFeeRateBasisPoints = Number(
      agentFeeRateBasisPoints ?? savedSettings?.agentFeeRateBasisPoints ?? 0,
    );
    const normalizedSupportFirstReplyMinutes = Number(
      supportFirstReplyMinutes ?? savedSettings?.supportFirstReplyMinutes ?? 60,
    );
    const normalizedSupportResolveHours = Number(
      supportResolveHours ?? savedSettings?.supportResolveHours ?? 24,
    );
    const normalizedWithdrawalRequiresVerification =
      withdrawalRequiresVerification ?? savedSettings?.withdrawalRequiresVerification ?? false;
    const normalizedUnverifiedDailyWithdrawLimitMinor = Number(
      unverifiedDailyWithdrawLimitMinor ??
        savedSettings?.unverifiedDailyWithdrawLimitMinor ??
        0,
    );
    const normalizedWithdrawalCoolingHours = Number(
      withdrawalCoolingHours ?? savedSettings?.withdrawalCoolingHours ?? 24,
    );
    const normalizedTelegramLinkExpiryMinutes = Number(
      telegramLinkExpiryMinutes ?? savedSettings?.telegramLinkExpiryMinutes ?? 10,
    );
    if (!Array.isArray(supportTicketCategories) ||
      supportTicketCategories.length > 50 ||
      supportTicketCategories.some((item) =>
        typeof item?.name !== "string" ||
        !item.name.trim() ||
        item.name.trim().length > 80 ||
        item.isActive !== undefined && typeof item.isActive !== "boolean")) {
      return res.status(400).json({ message: "Support categories must contain valid names and active flags." });
    }
    if (!Array.isArray(supportCannedReplies) ||
      supportCannedReplies.length > 100 ||
      supportCannedReplies.some((item) =>
        typeof item?.title !== "string" ||
        !item.title.trim() ||
        item.title.trim().length > 120 ||
        typeof item?.message !== "string" ||
        !item.message.trim() ||
        item.message.trim().length > 4000)) {
      return res.status(400).json({ message: "Canned replies must contain valid titles and messages." });
    }
    if (!["user_picks", "auto_assign"].includes(normalizedAssignmentMode) ||
      !Number.isSafeInteger(normalizedReservationDuration) ||
      normalizedReservationDuration < 1 ||
      normalizedReservationDuration > 1440 ||
      suspensionWarningThreshold !== undefined &&
        (!Number.isSafeInteger(suspensionWarningThreshold) ||
          suspensionWarningThreshold < 1 ||
          suspensionWarningThreshold > 1000) ||
      maxCustomersPerAgent !== undefined &&
        (!Number.isSafeInteger(maxCustomersPerAgent) || maxCustomersPerAgent < 1) ||
      !Number.isSafeInteger(randomAuditPercentage) ||
      randomAuditPercentage < 0 ||
      randomAuditPercentage > 100 ||
      !["fixed", "percent"].includes(normalizedAgentFeeType) ||
      !Number.isSafeInteger(normalizedAgentFeeValueMinor) ||
      normalizedAgentFeeValueMinor < 0 ||
      !Number.isSafeInteger(normalizedAgentFeeRateBasisPoints) ||
      normalizedAgentFeeRateBasisPoints < 0 ||
      normalizedAgentFeeRateBasisPoints > 10000 ||
      !Number.isSafeInteger(normalizedSupportFirstReplyMinutes) ||
      normalizedSupportFirstReplyMinutes < 1 ||
      normalizedSupportFirstReplyMinutes > 10080 ||
      !Number.isSafeInteger(normalizedSupportResolveHours) ||
      normalizedSupportResolveHours < 1 ||
      normalizedSupportResolveHours > 8760 ||
      typeof normalizedWithdrawalRequiresVerification !== "boolean" ||
      !Number.isSafeInteger(normalizedUnverifiedDailyWithdrawLimitMinor) ||
      normalizedUnverifiedDailyWithdrawLimitMinor < 0 ||
      normalizedWithdrawalCoolingHours < 0 ||
      !Number.isSafeInteger(normalizedWithdrawalCoolingHours) ||
      normalizedWithdrawalCoolingHours > 8760 ||
      !Number.isSafeInteger(normalizedTelegramLinkExpiryMinutes) ||
      normalizedTelegramLinkExpiryMinutes < 1 ||
      normalizedTelegramLinkExpiryMinutes > 60 ||
      normalizedAssignmentMode === "auto_assign" && maxCustomersPerAgent === undefined) {
      return res.status(400).json({ message: "Choose a valid agent assignment mode and reservation duration from 1 to 1440 minutes." });
    }
    if (suspensionWarningThreshold === undefined || maxCustomersPerAgent === undefined) {
      const activeAgentsExist = await User.exists({
        role: "support_agent",
        isActive: true,
        "agentProfile.status": "active",
      });
      if (activeAgentsExist) {
        return res.status(409).json({
          message: "Keep the overdue warning threshold and customer limit configured while agents are active.",
        });
      }
    }
    const normalizedAgentTrustLimits = {
      ...(savedSettings?.agentTrustLimits?.toObject?.() || savedSettings?.agentTrustLimits || {}),
    };
    for (const trustLevel of ["new", "standard", "trusted"]) {
      const incoming = agentTrustLimits[trustLevel];
      if (!incoming) continue;
      const maxUnsettledAmountMinor = Number(incoming.maxUnsettledAmountMinor);
      const settleWithinHours = Number(incoming.settleWithinHours);
      if (!Number.isSafeInteger(maxUnsettledAmountMinor) || maxUnsettledAmountMinor <= 0 ||
        !Number.isSafeInteger(settleWithinHours) || settleWithinHours <= 0 ||
        settleWithinHours > 720) {
        return res.status(400).json({
          message: `Set a positive ETB holding limit and settlement deadline for the ${trustLevel} trust level.`,
        });
      }
      normalizedAgentTrustLimits[trustLevel] = {
        maxUnsettledAmountMinor,
        settleWithinHours,
      };
    }
    const vipEnabled = vipSettings.enabled ?? currentVipSettings.enabled;
    const vipValues = [
      vipSettings.minimumSpend ?? currentVipSettings.minimumSpend,
      vipSettings.taskUpliftPercent ?? currentVipSettings.taskUpliftPercent,
      vipSettings.storeOrderCommissionPercent ?? currentVipSettings.storeOrderCommissionPercent,
      vipSettings.investmentReturnUpliftPercent ?? currentVipSettings.investmentReturnUpliftPercent,
    ].map(Number);
    if (
      typeof vipEnabled !== "boolean" ||
      vipEnabled && vipValues[0] <= 0 ||
      vipValues.some((value) => !Number.isFinite(value) || value < 0) ||
      vipValues.slice(1).some((value) => value > 100)
    ) {
      return res.status(400).json({
        message: "VIP threshold must be non-negative and VIP commission percentages must be between 0 and 100.",
      });
    }
    if (
      !Array.isArray(rechargeAccounts) ||
      rechargeAccounts.length > 5 ||
      rechargeAccounts.some(
        (account) =>
          !["telebirr", "bank"].includes(account.method) ||
          !account.accountNumber?.trim() ||
          account.accountNumber.trim().length > 64 ||
          account.accountName?.length > 120 ||
          !isValidLogo(account.logo),
      )
    ) {
      return res.status(400).json({
        message: "Recharge accounts must use Telebirr or CBE and valid account details.",
      });
    }
    const settingsUpdate = {
      minWithdrawal: settingsValues[0],
      dailyWithdrawalLimit: withdrawalLimits[0],
      monthlyWithdrawalLimit: withdrawalLimits[1],
      withdrawalRequiresVerification: normalizedWithdrawalRequiresVerification,
      unverifiedDailyWithdrawLimitMinor: normalizedUnverifiedDailyWithdrawLimitMinor,
      withdrawalCoolingHours: normalizedWithdrawalCoolingHours,
      telegramLinkExpiryMinutes: normalizedTelegramLinkExpiryMinutes,
      dailyBonus: settingsValues[1],
      platformFee: settingsValues[2],
      taskPlanDayTimezone: normalizedTaskPlanDayTimezone.trim(),
      agentAssignmentMode: normalizedAssignmentMode,
      reservationDurationMinutes: normalizedReservationDuration,
      agentRandomAuditPercentage: randomAuditPercentage,
      agentFeeType: normalizedAgentFeeType,
      agentFeeValueMinor: normalizedAgentFeeValueMinor,
      agentFeeRateBasisPoints: normalizedAgentFeeRateBasisPoints,
      supportFirstReplyMinutes: normalizedSupportFirstReplyMinutes,
      supportResolveHours: normalizedSupportResolveHours,
      supportTicketCategories: supportTicketCategories.map((item) => ({
        name: item.name.trim(),
        isActive: item.isActive !== false,
      })),
      supportCannedReplies: supportCannedReplies.map((item) => ({
        title: item.title.trim(),
        message: item.message.trim(),
      })),
      agentTrustLimits: normalizedAgentTrustLimits,
      rechargeCommissionTiers: rechargeCommissionTiers.map((tier) => ({
        amount: Number(tier.amount),
        bonusRate: Number(tier.bonusRate),
        isActive: tier.isActive !== false,
      })),
      vipSettings: {
        enabled: vipEnabled,
        minimumSpend: vipValues[0],
        taskUpliftPercent: vipValues[1],
        storeOrderCommissionPercent: vipValues[2],
        investmentReturnUpliftPercent: vipValues[3],
      },
      rechargeAccounts: rechargeAccounts.map((account) => ({
        method: account.method,
        accountNumber: account.accountNumber.trim(),
        accountName: account.accountName?.trim() || "",
        logo: account.logo || "",
      })),
    };
    const settingsUnset = { investmentReferralSettings: "" };
    if (suspensionWarningThreshold !== undefined) {
      settingsUpdate.agentSuspensionWarningThreshold = suspensionWarningThreshold;
    } else if (agentSuspensionWarningThreshold !== undefined) {
      settingsUnset.agentSuspensionWarningThreshold = "";
    }
    if (maxCustomersPerAgent !== undefined) {
      settingsUpdate.agentMaxCustomersPerAgent = maxCustomersPerAgent;
    } else if (agentMaxCustomersPerAgent !== undefined) {
      settingsUnset.agentMaxCustomersPerAgent = "";
    }
    const settings = await SystemSetting.findOneAndUpdate(
      { key: "platform" },
      {
        $set: settingsUpdate,
        $unset: settingsUnset,
      },
      { new: true, upsert: true, runValidators: true },
    );
    await AuditLog.create({
      adminId: req.user.userId,
      action: "settings_update",
      targetType: "SystemSetting",
      targetId: settings._id,
      details: {
        minWithdrawal: settingsValues[0],
        dailyWithdrawalLimit: withdrawalLimits[0],
        monthlyWithdrawalLimit: withdrawalLimits[1],
        withdrawalRequiresVerification: normalizedWithdrawalRequiresVerification,
        unverifiedDailyWithdrawLimitMinor: normalizedUnverifiedDailyWithdrawLimitMinor,
        withdrawalCoolingHours: normalizedWithdrawalCoolingHours,
        telegramLinkExpiryMinutes: normalizedTelegramLinkExpiryMinutes,
        dailyBonus: settingsValues[1],
        platformFee: settingsValues[2],
        taskPlanDayTimezone: normalizedTaskPlanDayTimezone.trim(),
        agentAssignmentMode: normalizedAssignmentMode,
        reservationDurationMinutes: normalizedReservationDuration,
        agentRandomAuditPercentage: randomAuditPercentage,
        agentFeeType: normalizedAgentFeeType,
        agentFeeValueMinor: normalizedAgentFeeValueMinor,
        agentFeeRateBasisPoints: normalizedAgentFeeRateBasisPoints,
        supportFirstReplyMinutes: normalizedSupportFirstReplyMinutes,
        supportResolveHours: normalizedSupportResolveHours,
        supportTicketCategories: supportTicketCategories.map((item) => ({
          name: item.name.trim(),
          isActive: item.isActive !== false,
        })),
        supportCannedReplies: supportCannedReplies.map((item) => ({
          title: item.title.trim(),
          message: item.message.trim(),
        })),
        agentSuspensionWarningThreshold: suspensionWarningThreshold,
        agentMaxCustomersPerAgent: maxCustomersPerAgent,
        agentTrustLimits: normalizedAgentTrustLimits,
        vipSettings: {
          enabled: vipEnabled,
          minimumSpend: vipValues[0],
          taskUpliftPercent: vipValues[1],
          storeOrderCommissionPercent: vipValues[2],
          investmentReturnUpliftPercent: vipValues[3],
        },
      },
    });
    res.json({ message: "Settings updated.", settings });
  } catch (error) {
    res.status(500).json({ message: "Unable to update settings." });
  }
});

router.put("/site-content", async (req, res) => {
  try {
    const { siteContent, announcements } = req.body;
    const siteContentFields = Object.keys(defaultSiteContent);
    const requiredSiteContentFields = [
      "heroTitle",
      "heroDescription",
      "heroButtonLabel",
      "marketplaceTitle",
      "marketplaceDescription",
    ];
    if (
      !siteContent ||
      typeof siteContent !== "object" ||
      Array.isArray(siteContent) ||
      siteContentFields.some((field) =>
        typeof siteContent[field] !== "string" ||
        (requiredSiteContentFields.includes(field) && !siteContent[field].trim()) ||
        siteContent[field].trim().length > (
          field === "heroDescription" || field === "marketplaceDescription"
            ? 500
            : field === "heroImageUrl"
              ? 1500000
              : field.endsWith("Title") || field === "heroHighlight"
                ? 100
                : field === "heroButtonLabel"
                  ? 60
                  : 80
        )
      ) ||
      !isValidHeroImage(siteContent.heroImageUrl) ||
      !Array.isArray(announcements) ||
      announcements.length > 10 ||
      announcements.some((announcement) =>
        !announcement ||
        typeof announcement !== "object" ||
        Array.isArray(announcement) ||
        typeof announcement.title !== "string" ||
        !announcement.title.trim() ||
        announcement.title.trim().length > 120 ||
        typeof announcement.message !== "string" ||
        !announcement.message.trim() ||
        announcement.message.trim().length > 1000 ||
        typeof announcement.isActive !== "boolean"
      )
    ) {
      return res.status(400).json({
        message: "Provide valid home page content and up to 10 complete announcements.",
      });
    }

    const normalizedSiteContent = Object.fromEntries(
      siteContentFields.map((field) => [field, siteContent[field].trim()]),
    );
    const normalizedAnnouncements = announcements.map((announcement) => ({
      title: announcement.title.trim(),
      message: announcement.message.trim(),
      isActive: announcement.isActive,
    }));
    const settings = await SystemSetting.findOneAndUpdate(
      { key: "platform" },
      {
        $set: {
          siteContent: normalizedSiteContent,
          announcements: normalizedAnnouncements,
        },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    await AuditLog.create({
      adminId: req.user.userId,
      action: "site_content_update",
      targetType: "SystemSetting",
      targetId: settings._id,
      details: {
        activeAnnouncementCount: normalizedAnnouncements.filter((item) => item.isActive).length,
        heroImageConfigured: Boolean(normalizedSiteContent.heroImageUrl),
      },
    });
    res.json({
      message: "Home page content saved.",
      siteContent: settings.siteContent,
      announcements: settings.announcements,
    });
  } catch (error) {
    console.error("Site content update error:", error);
    res.status(500).json({ message: "Unable to save site content." });
  }
});

router.get("/vip-memberships", async (req, res) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : "Pending";
    if (!["Pending", "Approved", "Rejected", "all"].includes(status)) {
      return res.status(400).json({ message: "Choose Pending, Approved, Rejected, or all." });
    }
    const filter = status === "all" ? {} : { status };
    const [memberships, platformSettings] = await Promise.all([
      VipMembership.find(filter)
        .sort({ appliedAt: -1 })
        .limit(100)
        .populate("userId", "name phone")
        .lean(),
      SystemSetting.findOne({ key: "platform" }).select("vipSettings"),
    ]);
    const userIds = memberships.map((membership) => membership.userId?._id).filter(Boolean);
    const [storeSpendRows, investmentSpendRows] = await Promise.all([
      ProductOrder.aggregate([
        { $match: { userId: { $in: userIds }, paymentStatus: "Verified" } },
        { $group: { _id: "$userId", totalMinor: { $sum: "$totalMinor" } } },
      ]),
      Investment.aggregate([
        { $match: { userId: { $in: userIds }, status: { $in: ["Active", "Completed"] } } },
        { $group: { _id: "$userId", total: { $sum: "$investmentAmount" } } },
      ]),
    ]);
    const storeSpendByUser = new Map(
      storeSpendRows.map((row) => [String(row._id), Number(row.totalMinor || 0) / 100]),
    );
    const investmentSpendByUser = new Map(
      investmentSpendRows.map((row) => [String(row._id), Number(row.total || 0)]),
    );
    res.json({
      minimumSpend: getVipSettings(platformSettings).minimumSpend,
      memberships: memberships.map((membership) => {
        const userId = String(membership.userId?._id || "");
        const storeSpend = storeSpendByUser.get(userId) || 0;
        const investmentSpend = investmentSpendByUser.get(userId) || 0;
        return {
          ...membership,
          currentSpend: {
            storeSpend,
            investmentSpend,
            totalSpend: Math.round((storeSpend + investmentSpend) * 100) / 100,
          },
        };
      }),
    });
  } catch (error) {
    console.error("VIP membership list error:", error);
    res.status(500).json({ message: "Unable to load VIP membership applications." });
  }
});

router.patch("/vip-memberships/:id", async (req, res) => {
  const { status, note = "" } = req.body;
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Provide a valid VIP application identifier." });
  }
  if (
    !["Approved", "Rejected"].includes(status) ||
    typeof note !== "string" ||
    note.trim().length > 1000 ||
    status === "Rejected" && note.trim().length < 5
  ) {
    return res.status(400).json({
      message: "Choose Approved or Rejected; rejected applications require a decision note.",
    });
  }
  try {
    const membership = await withMongoTransaction(async (session) => {
      const current = await VipMembership.findById(req.params.id).session(session);
      if (!current) {
        const error = new Error("VIP application not found.");
        error.statusCode = 404;
        throw error;
      }
      if (current.status !== "Pending") {
        const error = new Error("This VIP application has already been reviewed.");
        error.statusCode = 409;
        throw error;
      }
      const platformSettings = await SystemSetting.findOne({ key: "platform" })
        .select("vipSettings")
        .session(session);
      const spend = await getVipSpend(current.userId, session);
      const vipSettings = getVipSettings(platformSettings);
      if (
        status === "Approved" &&
        (!vipSettings.enabled ||
          vipSettings.minimumSpend <= 0 ||
          spend.totalSpend < vipSettings.minimumSpend)
      ) {
        const error = new Error("The member no longer meets the configured VIP purchase threshold.");
        error.statusCode = 409;
        throw error;
      }

      current.status = status;
      current.reviewedBy = req.user.userId;
      current.reviewedAt = new Date();
      current.reviewNote = note.trim();
      if (status === "Approved") current.approvedSpend = spend.totalSpend;
      current.history.push({
        status,
        actorId: req.user.userId,
        note: note.trim(),
        spendSnapshot: spend.totalSpend,
      });
      await current.save({ session });
      await AuditLog.create([{
        adminId: req.user.userId,
        action: `vip_membership_${status.toLowerCase()}`,
        targetType: "VipMembership",
        targetId: current._id,
        details: {
          userId: current.userId,
          note: note.trim(),
          spend: spend.totalSpend,
        },
      }], { session });
      await Notification.create([{
        userId: current.userId,
        title: status === "Approved" ? "VIP membership approved" : "VIP application reviewed",
        message: status === "Approved"
          ? "Your VIP membership was approved. Eligible commission benefits now apply to new rewards."
          : `Your VIP application was not approved.${note.trim() ? ` ${note.trim()}` : ""}`,
      }], { session });
      return current;
    });
    res.json({ message: `VIP application ${status.toLowerCase()}.`, membership });
  } catch (error) {
    console.error("VIP membership review error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to review VIP application.",
    });
  }
});

router.put("/recharge-accounts", async (req, res) => {
  try {
    const { rechargeAccounts } = req.body;
    if (
      !Array.isArray(rechargeAccounts) ||
      rechargeAccounts.length > 5 ||
      rechargeAccounts.some(
        (account) =>
          !["telebirr", "bank"].includes(account.method) ||
          !account.accountNumber?.trim() ||
          account.accountNumber.trim().length > 64 ||
          account.accountName?.length > 120 ||
          !isValidLogo(account.logo),
      )
    ) {
      return res.status(400).json({
        message: "Recharge accounts must use Telebirr or CBE and valid account details.",
      });
    }

    const normalizedAccounts = rechargeAccounts.map((account) => ({
      method: account.method,
      accountNumber: account.accountNumber.trim(),
      accountName: account.accountName?.trim() || "",
      logo: account.logo || "",
    }));
    const settings = await SystemSetting.findOneAndUpdate(
      { key: "platform" },
      { $set: { rechargeAccounts: normalizedAccounts } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).select("rechargeAccounts");

    await AuditLog.create({
      adminId: req.user.userId,
      action: "recharge_accounts_update",
      targetType: "SystemSetting",
      targetId: settings._id,
      details: { rechargeAccounts: normalizedAccounts },
    });
    res.json({
      message: "Recharge accounts saved.",
      rechargeAccounts: settings.rechargeAccounts,
    });
  } catch (error) {
    res.status(500).json({ message: "Unable to save recharge accounts." });
  }
});

router.get("/product-reviews", async (req, res) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : "Pending";
    if (!["Pending", "Published", "Rejected", "all"].includes(status)) {
      return res.status(400).json({ message: "Choose Pending, Published, Rejected, or all." });
    }
    const filter = status === "all" ? {} : { status };
    const reviews = await ProductReview.find(filter)
      .populate("productId", "name")
      .populate("userId", "name phone")
      .populate("orderId", "orderId")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json(reviews);
  } catch (error) {
    console.error("Product review queue error:", error);
    res.status(500).json({ message: "Unable to load product reviews." });
  }
});

router.patch("/product-reviews/:id/status", async (req, res) => {
  try {
    const { status } = req.body;
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid product review identifier." });
    }
    if (!["Published", "Rejected"].includes(status)) {
      return res.status(400).json({ message: "Review status must be Published or Rejected." });
    }
    const review = await ProductReview.findByIdAndUpdate(
      req.params.id,
      { $set: { status, moderatedBy: req.user.userId, moderatedAt: new Date() } },
      { new: true, runValidators: true },
    );
    if (!review) return res.status(404).json({ message: "Product review not found." });
    await AuditLog.create({
      adminId: req.user.userId,
      action: "product_review_moderation",
      targetType: "ProductReview",
      targetId: review._id,
      details: { status, productId: review.productId, userId: review.userId },
    });
    res.json({ message: `Review ${status.toLowerCase()}.`, review });
  } catch (error) {
    console.error("Product review moderation error:", error);
    res.status(500).json({ message: "Unable to moderate product review." });
  }
});

router.get("/support/tickets", async (req, res) => {
  try {
    const tickets = await SupportTicket.find()
      .populate("userId", "name phone telegramUsername")
      .populate("assignedAgentId", "name phone")
      .populate("orderId", "orderId items.name")
      .sort({ createdAt: -1 });
    res.json(tickets);
  } catch (error) {
    res.status(500).json({ message: "Unable to load support tickets." });
  }
});

router.patch("/support/tickets/:id", async (req, res) => {
  try {
    const { status } = req.body;
    const statusMap = {
      open: "Pending",
      "in-progress": "In Progress",
      resolved: "Resolved",
    };
    if (!statusMap[status]) {
      return res.status(400).json({
        message: "Status must be one of: open, in-progress, resolved.",
      });
    }
    const ticket = await SupportTicket.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          status: statusMap[status],
          ...(statusMap[status] === "Resolved"
            ? { resolvedAt: new Date(), overdueFlag: false }
            : {}),
        },
      },
      { new: true },
    )
      .populate("userId", "name phone")
      .populate("assignedAgentId", "name phone")
      .populate("orderId", "orderId items.name");
    if (!ticket) {
      return res.status(404).json({ message: "Support ticket not found." });
    }
    // Finding #8: Add audit trail for support ticket status changes
    await AuditLog.create({
      adminId: req.user.userId,
      action: "support_ticket_status_change",
      targetType: "SupportTicket",
      targetId: ticket._id,
      details: { status: statusMap[status] },
    });
    res.json({ message: "Ticket status updated.", ticket });
  } catch (error) {
    res.status(500).json({ message: "Unable to update ticket status." });
  }
});

router.post("/support/tickets/:id/reply", async (req, res) => {
  try {
    const { reply } = req.body;
    if (typeof reply !== "string" || !reply.trim() || reply.trim().length > 4000) {
      return res.status(400).json({ message: "Enter a reply of up to 4,000 characters." });
    }
    const ticket = await SupportTicket.findById(req.params.id);
    if (!ticket) {
      return res.status(404).json({ message: "Support ticket not found." });
    }
    ticket.adminReply = reply.trim();
    ticket.repliedBy = req.user.userId;
    ticket.firstReplyAt = ticket.firstReplyAt || new Date();
    ticket.messages.push({
      senderId: req.user.userId,
      senderRole: "admin",
      message: reply.trim(),
    });
    await ticket.save();
    // Finding #8: Add audit trail for support ticket replies
    await AuditLog.create({
      adminId: req.user.userId,
      action: "support_ticket_reply",
      targetType: "SupportTicket",
      targetId: ticket._id,
      details: { reply: reply.trim() },
    });
    await Notification.create({
      userId: ticket.userId,
      title: "Support ticket update",
      message: `Admin replied to your ticket: ${reply.trim().substring(0, 100)}${reply.length > 100 ? "..." : ""}`,
    });
    await ticket.populate([
      { path: "userId", select: "name phone" },
      { path: "assignedAgentId", select: "name phone" },
      { path: "orderId", select: "orderId items.name" },
    ]);
    res.json({ message: "Reply sent successfully.", ticket });
  } catch (error) {
    res.status(500).json({ message: "Unable to send reply." });
  }
});

// Finding #7: Add timestamp and other filtering to audit logs
router.get("/audit-logs", async (req, res) => {
  try {
    const { startDate, endDate, action, targetType, adminId, limit = 100 } = req.query;
    const query = {};
    
    // Date range filtering
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }
    
    // Action filtering
    if (action) query.action = action;
    
    // Target type filtering
    if (targetType) query.targetType = targetType;
    
    // Admin ID filtering
    if (adminId) query.$or = [{ adminId }, { actorId: adminId }];
    
    const limitNum = Math.min(parseInt(limit), 500); // Cap at 500
    
    const logs = await AuditLog.find(query)
      .populate("adminId", "name phone")
      .populate("actorId", "name phone role")
      .sort({ createdAt: -1 })
      .limit(limitNum);
    res.json(logs);
  } catch (error) {
    res.status(500).json({ message: "Unable to load audit logs." });
  }
});

router.get("/reports/financial", async (req, res) => {
  try {
    const now = new Date();
    const addisOffsetMs = 3 * 60 * 60 * 1000;
    const addisNow = new Date(now.getTime() + addisOffsetMs);
    const startOfDay = new Date(Date.UTC(
      addisNow.getUTCFullYear(),
      addisNow.getUTCMonth(),
      addisNow.getUTCDate(),
    ) - addisOffsetMs);
    const periods = {
      daily: startOfDay,
      weekly: new Date(startOfDay.getTime() - 6 * 24 * 60 * 60 * 1000),
      monthly: new Date(Date.UTC(
        addisNow.getUTCFullYear(),
        addisNow.getUTCMonth(),
        1,
      ) - addisOffsetMs),
      overall: null,
    };
    const periodFacets = Object.fromEntries(
      Object.entries(periods).map(([period, start]) => [
        period,
        [
          {
            $match: start
              ? { createdAt: { $gte: start, $lte: now } }
              : {},
          },
          {
            $group: {
              _id: null,
              amount: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
        ],
      ]),
    );

    const [
      ledgerTotals,
      withdrawalTotals,
      referralTotals,
      vipCommissionTotals,
      recentAuditLogs,
      depositKpis,
      payoutKpis,
    ] =
      await Promise.all([
        LedgerEntry.aggregate([
          { $group: { _id: "$type", total: { $sum: "$amount" }, count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ]),
        WithdrawalRequest.aggregate([
          {
            $group: {
              _id: "$status",
              amount: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ]),
        Referral.aggregate([
          {
            $group: {
              _id: null,
              totalReferrals: { $sum: 1 },
            },
          },
        ]),
        LedgerEntry.aggregate([
          {
            $match: {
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
              total: {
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
        AuditLog.find()
          .populate("adminId", "name phone")
          .populate("actorId", "name phone role")
          .sort({ createdAt: -1 })
          .limit(20),
        LedgerEntry.aggregate([
          { $match: { type: "deposit" } },
          { $facet: periodFacets },
        ]),
        PaymentEvent.aggregate([
          { $match: { event: "completed" } },
          { $facet: periodFacets },
        ]),
      ]);

    const depositTotalsByPeriod = depositKpis[0] || {};
    const payoutTotalsByPeriod = payoutKpis[0] || {};
    const referralRewardTotal =
      ledgerTotals.find((entry) => entry._id === "referral_bonus")?.total || 0;
    const kpis = {};
    for (const period of Object.keys(periods)) {
      const deposits = depositTotalsByPeriod[period]?.[0];
      const withdrawals = payoutTotalsByPeriod[period]?.[0];
      kpis[period] = {
        deposits: deposits
          ? { amount: deposits.amount, count: deposits.count }
          : { amount: 0, count: 0 },
        withdrawals: withdrawals
          ? { amount: withdrawals.amount, count: withdrawals.count }
          : { amount: 0, count: 0 },
      };
    }

    res.json({
      periodTimeZone: "Africa/Addis_Ababa",
      ledgerTotals,
      withdrawalTotals,
      referralTotals: {
        totalReferrals: referralTotals[0]?.totalReferrals || 0,
        totalRewards: referralRewardTotal,
      },
      vipCommissionTotals: vipCommissionTotals[0] || { total: 0 },
      recentAuditLogs,
      kpis,
    });

  } catch (error) {
    res.status(500).json({ message: "Unable to load financial reports." });
  }
});

router.get("/reconciliation/wallets", async (req, res) => {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 200);
    const onlyMismatches = req.query.onlyMismatches !== "false";
    res.json(await reconcileWallets({ page, limit, onlyMismatches }));
  } catch (error) {
    console.error("Wallet reconciliation error:", error);
    res.status(500).json({ message: "Unable to reconcile wallet balances." });
  }
});

router.get("/jobs/runs", async (req, res) => {
  try {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 30, 1), 100);
    const runs = await ScheduledJobRun.find()
      .sort({ startedAt: -1 })
      .limit(limit)
      .lean();
    res.json(runs);
  } catch (error) {
    console.error("Scheduled job history error:", error);
    res.status(500).json({ message: "Unable to load scheduled job history." });
  }
});

router.get("/jobs/status", (_req, res) => {
  res.json({
    investmentReturnsEnabled: isInvestmentReturnsEnabled(),
    schedule: "0 0 * * *",
    timezone: "Africa/Addis_Ababa",
  });
});

router.post("/jobs/investment-returns/run", async (req, res) => {
  try {
    const result = await triggerManualReturn();
    res.json({ message: "Investment return job completed.", result });
  } catch (error) {
    console.error("Manual investment return run failed:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Investment return job failed.",
    });
  }
});

router.get("/reconciliation/investments", async (_req, res) => {
  try {
    const investments = await Investment.find()
      .select("userId productName daysCompleted cycleDays dailyReturn totalEarned vipEarned status investmentAmount totalRevenue")
      .populate("userId", "name phone")
      .lean();
    const vipSettings = getVipSettings(
      await SystemSetting.findOne({ key: "platform" }).select("vipSettings"),
    );
    const vipUserIds = vipSettings.enabled
      ? new Set(await VipMembership.distinct("userId", {
          userId: { $in: investments.map((investment) => investment.userId?._id).filter(Boolean) },
          status: "Approved",
        }).then((ids) => ids.map(String)))
      : new Set();
    const totals = await LedgerEntry.aggregate([
      { $match: { type: "investment_return" } },
      {
        $group: {
          _id: "$reference.investmentId",
          amount: { $sum: "$amount" },
          creditCount: { $sum: 1 },
        },
      },
    ]);
    const totalsByInvestment = new Map(
      totals.map((entry) => [String(entry._id), entry]),
    );
    const accounts = investments.map((investment) => {
      const ledger = totalsByInvestment.get(String(investment._id));
      const ledgerTotal = ledger?.amount || 0;
      const difference = Number((investment.totalEarned - ledgerTotal).toFixed(2));
      const baseRemaining = investment.status === "Active"
        ? Math.max(
            investment.totalRevenue -
              (investment.totalEarned - Number(investment.vipEarned || 0)),
            0,
          )
        : 0;
      const remainingDays = Math.max(investment.cycleDays - investment.daysCompleted, 0);
      const dailyVipUplift = vipUserIds.has(String(investment.userId?._id))
        ? Math.round(investment.dailyReturn * vipSettings.investmentReturnUpliftPercent) / 100
        : 0;
      const vipRemaining = dailyVipUplift * remainingDays;
      return {
        investmentId: investment._id,
        productName: investment.productName,
        user: investment.userId,
        status: investment.status,
        daysCompleted: investment.daysCompleted,
        recordedEarnings: investment.totalEarned,
        vipCommissionEarned: Number(investment.vipEarned || 0),
        ledgerEarnings: ledgerTotal,
        ledgerCredits: ledger?.creditCount || 0,
        remainingBaseReturns: baseRemaining,
        remainingVipReturns: vipRemaining,
        remainingScheduledReturns: baseRemaining + vipRemaining,
        difference,
        reconciled: Math.abs(difference) < 0.01 &&
          (ledger?.creditCount || 0) === investment.daysCompleted,
      };
    });
    const discrepancies = accounts.filter((account) => !account.reconciled);
    res.json({
      summary: { investmentCount: accounts.length, discrepancyCount: discrepancies.length },
      investments: discrepancies,
      totalOutstandingScheduledReturns: accounts.reduce(
        (sum, account) => sum + account.remainingScheduledReturns,
        0,
      ),
    });
  } catch (error) {
    console.error("Investment reconciliation error:", error);
    res.status(500).json({ message: "Unable to reconcile investment cycles." });
  }
});

router.get("/reports/product-liabilities", async (_req, res) => {
  try {
    const [purchases, returnTotals, investmentTotals] = await Promise.all([
      LedgerEntry.aggregate([
        { $match: { type: "investment_purchase" } },
        {
          $group: {
            _id: "$reference.productId",
            productName: { $first: "$reference.productName" },
            purchaseCount: { $sum: 1 },
            fundingAmount: { $sum: { $abs: "$amount" } },
          },
        },
      ]),
      LedgerEntry.aggregate([
        { $match: { type: "investment_return" } },
        {
          $lookup: {
            from: "investments",
            localField: "reference.investmentId",
            foreignField: "_id",
            as: "investment",
          },
        },
        { $unwind: { path: "$investment", preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: "$investment.productId",
            productName: { $first: "$investment.productName" },
            ledgerReturns: { $sum: "$amount" },
            creditCount: { $sum: 1 },
          },
        },
      ]),
      Investment.aggregate([
        {
          $group: {
            _id: "$productId",
            productName: { $first: "$productName" },
            cycleCount: { $sum: 1 },
            purchasedAmount: { $sum: "$investmentAmount" },
            recordedReturns: { $sum: "$totalEarned" },
            vipCommissionEarned: { $sum: { $ifNull: ["$vipEarned", 0] } },
            activeCycles: {
              $sum: { $cond: [{ $eq: ["$status", "Active"] }, 1, 0] },
            },
            activeCapital: {
              $sum: {
                $cond: [{ $eq: ["$status", "Active"] }, "$investmentAmount", 0],
              },
            },
            scheduledReturnsRemaining: {
              $sum: {
                $cond: [
                  { $eq: ["$status", "Active"] },
                  {
                    $cond: [
                      {
                        $gt: [
                          {
                            $subtract: [
                              "$totalRevenue",
                              {
                                $subtract: [
                                  "$totalEarned",
                                  { $ifNull: ["$vipEarned", 0] },
                                ],
                              },
                            ],
                          },
                          0,
                        ],
                      },
                      {
                        $subtract: [
                          "$totalRevenue",
                          {
                            $subtract: [
                              "$totalEarned",
                              { $ifNull: ["$vipEarned", 0] },
                            ],
                          },
                        ],
                      },
                      0,
                    ],
                  },
                  0,
                ],
              },
            },
          },
        },
      ]),
    ]);
    const [activeInvestments, platformSettings] = await Promise.all([
      Investment.find({ status: "Active" }).select("userId productId dailyReturn cycleDays daysCompleted").lean(),
      SystemSetting.findOne({ key: "platform" }).select("vipSettings"),
    ]);
    const vipSettings = getVipSettings(platformSettings);
    const vipUserIds = vipSettings.enabled
      ? new Set(await VipMembership.distinct("userId", {
          userId: { $in: activeInvestments.map((investment) => investment.userId) },
          status: "Approved",
        }).then((ids) => ids.map(String)))
      : new Set();
    const vipRemainingByProduct = new Map();
    for (const investment of activeInvestments) {
      if (!vipUserIds.has(String(investment.userId))) continue;
      const daysRemaining = Math.max(investment.cycleDays - investment.daysCompleted, 0);
      const dailyUplift =
        Math.round(investment.dailyReturn * vipSettings.investmentReturnUpliftPercent) / 100;
      const remaining = dailyUplift * daysRemaining;
      const key = String(investment.productId);
      vipRemainingByProduct.set(key, (vipRemainingByProduct.get(key) || 0) + remaining);
    }
    const purchasesByProduct = new Map(
      purchases.map((item) => [String(item._id), item]),
    );
    const returnsByProduct = new Map(
      returnTotals.map((item) => [String(item._id), item]),
    );
    const products = investmentTotals.map((investment) => {
      const key = String(investment._id);
      const purchase = purchasesByProduct.get(key);
      const returns = returnsByProduct.get(key);
      const purchaseDifference = Number(
        ((purchase?.fundingAmount || 0) - investment.purchasedAmount).toFixed(2),
      );
      const returnDifference = Number(
        (investment.recordedReturns - (returns?.ledgerReturns || 0)).toFixed(2),
      );
      return {
        productId: investment._id,
        productName: investment.productName,
        cycleCount: investment.cycleCount,
        purchaseLedgerAmount: purchase?.fundingAmount || 0,
        recordedPurchaseAmount: investment.purchasedAmount,
        purchaseDifference,
        creditedReturns: returns?.ledgerReturns || 0,
        recordedReturns: investment.recordedReturns,
        vipCommissionEarned: investment.vipCommissionEarned,
        vipScheduledReturnsRemaining: vipRemainingByProduct.get(key) || 0,
        returnDifference,
        activeCycles: investment.activeCycles,
        activeCapital: investment.activeCapital,
        scheduledReturnsRemaining:
          investment.scheduledReturnsRemaining + (vipRemainingByProduct.get(key) || 0),
        reconciled: Math.abs(purchaseDifference) < 0.01 &&
          Math.abs(returnDifference) < 0.01,
      };
    });
    res.json({
      products,
      summary: {
        productCount: products.length,
        unreconciledProductCount: products.filter((item) => !item.reconciled).length,
        activeCapital: products.reduce((sum, item) => sum + item.activeCapital, 0),
        vipCommissionEarned: products.reduce(
          (sum, item) => sum + Number(item.vipCommissionEarned || 0),
          0,
        ),
        vipScheduledReturnsRemaining: products.reduce(
          (sum, item) => sum + Number(item.vipScheduledReturnsRemaining || 0),
          0,
        ),
        scheduledReturnsRemaining: products.reduce(
          (sum, item) => sum + item.scheduledReturnsRemaining,
          0,
        ),
      },
    });
  } catch (error) {
    console.error("Product liability report error:", error);
    res.status(500).json({ message: "Unable to load product liability report." });
  }
});

router.get("/reports/product-performance", async (_req, res) => {
  try {
    const [storeProducts, investmentCycles] = await Promise.all([
      ProductOrder.aggregate([
        {
          $match: {
            paymentStatus: "Verified",
            status: { $nin: ["Cancelled", "Refunded"] },
          },
        },
        { $unwind: "$items" },
        {
          $group: {
            _id: "$items.productId",
            productName: { $first: "$items.name" },
            unitsSold: { $sum: "$items.quantity" },
            revenueMinor: { $sum: "$items.lineTotalMinor" },
            orderIds: { $addToSet: "$_id" },
          },
        },
        {
          $project: {
            productName: 1,
            unitsSold: 1,
            revenueMinor: 1,
            orderCount: { $size: "$orderIds" },
          },
        },
        { $sort: { revenueMinor: -1 } },
      ]),
      Investment.aggregate([
        { $sort: { purchasedAt: 1 } },
        {
          $group: {
            _id: "$productId",
            productName: { $last: "$productName" },
            purchases: { $sum: 1 },
            purchaseAmount: { $sum: "$investmentAmount" },
            cycleCredits: { $sum: "$totalEarned" },
            activeCycles: {
              $sum: { $cond: [{ $eq: ["$status", "Active"] }, 1, 0] },
            },
          },
        },
        { $sort: { purchaseAmount: -1 } },
      ]),
    ]);
    res.json({ storeProducts, investmentCycles });
  } catch (error) {
    console.error("Product performance report error:", error);
    res.status(500).json({ message: "Unable to load product performance." });
  }
});

router.get("/reports/daily-rewards", async (req, res) => {
  try {
    const from = typeof req.query.from === "string" ? new Date(req.query.from) : null;
    const to = typeof req.query.to === "string" ? new Date(req.query.to) : null;
    if (
      from && !Number.isFinite(from.getTime()) ||
      to && !Number.isFinite(to.getTime()) ||
      from && to && from > to
    ) {
      return res.status(400).json({ message: "Provide a valid reward history date range." });
    }
    const match = { type: "daily_bonus" };
    if (from || to) {
      match.createdAt = {};
      if (from) match.createdAt.$gte = from;
      if (to) match.createdAt.$lte = to;
    }
    const [summary, members] = await Promise.all([
      LedgerEntry.aggregate([
        { $match: match },
        { $group: { _id: null, totalAmount: { $sum: "$amount" }, claims: { $sum: 1 } } },
      ]),
      LedgerEntry.aggregate([
        { $match: match },
        {
          $group: {
            _id: "$userId",
            totalAmount: { $sum: "$amount" },
            claims: { $sum: 1 },
            lastClaimAt: { $max: "$createdAt" },
          },
        },
        { $sort: { totalAmount: -1 } },
        { $limit: 100 },
        {
          $lookup: {
            from: "users",
            localField: "_id",
            foreignField: "_id",
            as: "user",
            pipeline: [{ $project: { name: 1, phone: 1 } }],
          },
        },
        { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
      ]),
    ]);
    res.json({
      summary: summary[0] || { totalAmount: 0, claims: 0 },
      members,
    });
  } catch (error) {
    console.error("Daily reward report error:", error);
    res.status(500).json({ message: "Unable to load daily reward history." });
  }
});

module.exports = router;
