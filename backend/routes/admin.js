const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Task = require("../models/Task");
const TaskSubmission = require("../models/TaskSubmission");
const WithdrawalRequest = require("../models/WithdrawalRequest");
const User = require("../models/User");
const Notification = require("../models/Notification");
const SystemSetting = require("../models/SystemSetting");
const SupportTicket = require("../models/SupportTicket");
const AuditLog = require("../models/AuditLog");
const LedgerEntry = require("../models/LedgerEntry");
const PaymentEvent = require("../models/PaymentEvent");
const DepositRequest = require("../models/DepositRequest");
const AgentSettlement = require("../models/AgentSettlement");
const { reconcileWallets } = require("../services/walletReconciliation");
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
    const status = ["active", "blocked"].includes(req.query.status)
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
    if (status !== "all") filter.isActive = status === "active";
    if (role !== "all") filter.role = role;

    const [users, total, totalUsers, activeUsers, blockedUsers, adminUsers] =
      await Promise.all([
        User.find(filter)
          .select("name phone role isActive isVerified balance supportAgentId createdAt")
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        User.countDocuments(filter),
        User.countDocuments(),
        User.countDocuments({ isActive: true }),
        User.countDocuments({ isActive: false }),
        User.countDocuments({ role: "admin" }),
    ]);
    res.json({
      users,
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(Math.ceil(total / limit), 1),
      },
      summary: { totalUsers, activeUsers, blockedUsers, adminUsers },
    });
  } catch (error) {
    res.status(500).json({ message: "Unable to load users." });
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
          .select("name phone role isActive isVerified balance ledgerOpeningBalance referralCode referredBy supportAgentId telegramUsername telegramConnectedAt paymentAccounts createdAt updatedAt dailyStreak lastDailyClaimAt")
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

router.get("/agents", async (_req, res) => {
  try {
    const [supportAgents, financeOperators] = await Promise.all([
      User.find({ role: "support_agent", isActive: true })
        .select("name phone telegramUsername collectionAccount")
        .sort({ name: 1 })
        .lean(),
      User.find({ role: "finance_operator", isActive: true })
        .select("name phone")
        .sort({ name: 1 })
        .lean(),
    ]);
    res.json({ supportAgents, financeOperators });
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
      }).select("_id");
      if (!agent) return res.status(400).json({ message: "Choose an active support agent." });
    }
    const pendingAgentCollections = await DepositRequest.countDocuments({
      userId: req.params.id,
      collectionAgentId: { $exists: true },
      status: "Pending",
    });
    if (pendingAgentCollections) {
      return res.status(409).json({
        message: "Resolve pending agent-collected deposits before changing this customer's support agent.",
      });
    }
    const customer = await User.findOneAndUpdate(
      { _id: req.params.id, role: "user" },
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
    const targetUser = await User.findById(req.params.id).select("role isActive");
    if (!targetUser) return res.status(404).json({ message: "User not found." });
    if (
      targetUser.role === "admin" &&
      targetUser.isActive &&
      !isActive &&
      (await User.countDocuments({ role: "admin", isActive: true })) === 1
    ) {
      return res.status(400).json({ message: "At least one active admin is required." });
    }
    if (targetUser.isActive && !isActive) {
      if (targetUser.role === "support_agent") {
        const openCollections = await DepositRequest.countDocuments({
          collectionAgentId: targetUser._id,
          status: "Pending",
        });
        if (openCollections) {
          return res.status(409).json({
            message: "Reassign or finish this agent's pending collections before disabling the account.",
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

    const targetUser = await User.findById(req.params.id).select("role isActive");
    if (!targetUser) return res.status(404).json({ message: "User not found." });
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

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { role } },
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
        const taskUpliftAmount = vipMembership && vipSettings.enabled
          ? Math.round(baseRewardAmount * vipSettings.taskUpliftPercent) / 100
          : 0;
        const rewardAmount = Math.round((baseRewardAmount + taskUpliftAmount) * 100) / 100;
        user.balance += rewardAmount;
        await user.save({ session });
        await LedgerEntry.create([{
          userId: reviewed.userId,
          type: "task_reward",
          amount: rewardAmount,
          transactionKey: `task-reward:${reviewed._id}`,
          reference: {
            taskId: task._id,
            submissionId: reviewed._id,
            baseAmount: baseRewardAmount,
            vipUpliftAmount: taskUpliftAmount,
            vipUpliftPercent: vipMembership && vipSettings.enabled
              ? vipSettings.taskUpliftPercent
              : 0,
          },
        }], { session });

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
        },
      }], { session });
      await Notification.create([{
        userId: reviewed.userId,
        title: status === "Approved" ? "Task submission approved" : "Task submission rejected",
        message: task
          ? status === "Rejected"
            ? `Your submission for "${task.title}" was rejected: ${reason}`
            : `Your submission for "${task.title}" was approved.`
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
    const deposits = await DepositRequest.find()
      .populate("userId", "name phone")
      .populate("collectionAgentId", "name phone")
      .populate("settlementId", "status transferReference amount")
      .sort({ createdAt: -1 });
    res.json(deposits);
  } catch (error) {
    res.status(500).json({ message: "Unable to load deposits." });
  }
});

router.get("/agent-settlements", async (_req, res) => {
  try {
    const settlements = await AgentSettlement.find()
      .populate("agentId", "name phone")
      .populate({
        path: "depositRequestIds",
        select: "orderId amount userId collectionReference",
        populate: { path: "userId", select: "name phone" },
      })
      .sort({ status: 1, createdAt: -1 });
    res.json(settlements);
  } catch (error) {
    console.error("Agent settlement list error:", error);
    res.status(500).json({ message: "Unable to load agent settlements." });
  }
});

router.patch("/agent-settlements/:id", async (req, res) => {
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
      const totalMinor = deposits.reduce((sum, deposit) => sum + Math.round(deposit.amount * 100), 0);
      if (totalMinor !== Math.round(settlement.amount * 100)) {
        const error = new Error("Settlement amount does not match the collected deposit orders.");
        error.statusCode = 409;
        throw error;
      }

      settlement.status = status;
      settlement.reviewedBy = req.user.userId;
      settlement.reviewedAt = new Date();
      settlement.verificationNote = note;
      settlement.officialAccountEvidenceChecked = evidenceChecked === true;
      await settlement.save({ session });
      await DepositRequest.updateMany(
        { _id: { $in: settlement.depositRequestIds }, settlementId: settlement._id },
        status === "Verified"
          ? { $set: { collectionStatus: "Settled" } }
          : {
              $set: { collectionStatus: "Collected" },
              $unset: { settlementId: 1 },
            },
        { session },
      );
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

router.patch("/deposits/:id", async (req, res) => {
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
      }

      deposit.status = status;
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

router.patch("/withdrawals/:id", async (req, res) => {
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
          dailyBonus: 50,
          platformFee: 5,
          rechargeCommissionTiers: [
            ...defaultRechargeTiers,
          ],
          investmentReferralSettings: {
            maxDepth: 4,
            teamA: 0,
            teamB: 0,
            teamC: 0,
            teamD: 0,
          },
          vipSettings: {
            enabled: false,
            minimumSpend: 0,
            referralUpliftPercent: 0,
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
      dailyBonus,
      platformFee,
      rechargeCommissionTiers = [],
      investmentReferralSettings = {},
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
    const savedSettings = await SystemSetting.findOne({ key: "platform" }).select("vipSettings");
    const currentVipSettings = getVipSettings(savedSettings);
    const vipEnabled = vipSettings.enabled ?? currentVipSettings.enabled;
    const vipValues = [
      vipSettings.minimumSpend ?? currentVipSettings.minimumSpend,
      vipSettings.referralUpliftPercent ?? currentVipSettings.referralUpliftPercent,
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
    const investmentReferralValues = [
      investmentReferralSettings.maxDepth ?? 4,
      investmentReferralSettings.teamA ?? 0,
      investmentReferralSettings.teamB ?? 0,
      investmentReferralSettings.teamC ?? 0,
      investmentReferralSettings.teamD ?? 0,
    ].map(Number);
    const [investmentReferralDepth, ...investmentReferralRates] =
      investmentReferralValues;
    const activeInvestmentReferralRate = investmentReferralRates
      .slice(0, investmentReferralDepth)
      .reduce((total, rate) => total + rate, 0);
    const maximumCombinedReferralRate =
      activeInvestmentReferralRate *
      (vipEnabled ? 1 + vipValues[1] / 100 : 1);
    if (
      !Number.isInteger(investmentReferralDepth) ||
      investmentReferralDepth < 0 ||
      investmentReferralDepth > 4 ||
      investmentReferralRates.some(
        (rate) => !Number.isFinite(rate) || rate < 0 || rate > 100,
      ) ||
      maximumCombinedReferralRate > 100
    ) {
      return res.status(400).json({
        message:
          "Investment referral depth must be 0–4 and the combined level commissions, including VIP uplift, cannot exceed 100% of the purchase.",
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
    const settings = await SystemSetting.findOneAndUpdate(
      { key: "platform" },
      {
        $set: {
          minWithdrawal: settingsValues[0],
          dailyWithdrawalLimit: withdrawalLimits[0],
          monthlyWithdrawalLimit: withdrawalLimits[1],
          dailyBonus: settingsValues[1],
          platformFee: settingsValues[2],
          rechargeCommissionTiers: rechargeCommissionTiers.map((tier) => ({
            amount: Number(tier.amount),
            bonusRate: Number(tier.bonusRate),
            isActive: tier.isActive !== false,
          })),
          investmentReferralSettings: {
            maxDepth: investmentReferralDepth,
            teamA: investmentReferralRates[0],
            teamB: investmentReferralRates[1],
            teamC: investmentReferralRates[2],
            teamD: investmentReferralRates[3],
          },
          vipSettings: {
            enabled: vipEnabled,
            minimumSpend: vipValues[0],
            referralUpliftPercent: vipValues[1],
            taskUpliftPercent: vipValues[2],
            storeOrderCommissionPercent: vipValues[3],
            investmentReturnUpliftPercent: vipValues[4],
          },
          rechargeAccounts: rechargeAccounts.map((account) => ({
            method: account.method,
            accountNumber: account.accountNumber.trim(),
            accountName: account.accountName?.trim() || "",
            logo: account.logo || "",
          })),
        },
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
        dailyBonus: settingsValues[1],
        platformFee: settingsValues[2],
        investmentReferralSettings: {
          maxDepth: investmentReferralDepth,
          teamA: investmentReferralRates[0],
          teamB: investmentReferralRates[1],
          teamC: investmentReferralRates[2],
          teamD: investmentReferralRates[3],
        },
        vipSettings: {
          enabled: vipEnabled,
          minimumSpend: vipValues[0],
          referralUpliftPercent: vipValues[1],
          taskUpliftPercent: vipValues[2],
          storeOrderCommissionPercent: vipValues[3],
          investmentReturnUpliftPercent: vipValues[4],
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
      .populate("userId", "name phone")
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
      { $set: { status: statusMap[status] } },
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
