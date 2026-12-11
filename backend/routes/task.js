const express = require("express");
const crypto = require("node:crypto");
const router = express.Router();
const Task = require("../models/Task");
const TaskSubmission = require("../models/TaskSubmission");
const UserPlan = require("../models/UserPlan");
const authMiddleware = require("../middleware/authMiddleware");
const withMongoTransaction = require("../utils/withMongoTransaction");

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const evidenceDigest = (evidence) => {
  const normalized = evidence.trim().normalize("NFKC").replace(/\s+/g, " ");
  const canonical = normalized.startsWith("data:")
    ? normalized
    : normalized.toLowerCase();
  return crypto.createHash("sha256").update(canonical).digest("hex");
};

function isValidEvidence(evidence) {
  if (typeof evidence !== "string" || !evidence.trim()) return false;
  const value = evidence.trim();
  if (value.length > 2800000) return false;
  if (value.startsWith("data:")) {
    const match = /^data:image\/(jpeg|png|webp);base64,([a-z0-9+/]+=*)$/i.exec(value);
    if (!match) return false;
    const bytes = Buffer.from(match[2], "base64");
    if (bytes.length > 2 * 1024 * 1024) return false;
    if (match[1].toLowerCase() === "png") {
      return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    }
    if (match[1].toLowerCase() === "jpeg") {
      return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    }
    return bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP";
  }
  if (value.length > 2000) return false;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol);
  } catch {
    return true;
  }
}

function availableTaskFilter(taskId, now) {
  return {
    _id: taskId,
    isActive: true,
    $and: [
      { $or: [{ startsAt: { $exists: false } }, { startsAt: null }, { startsAt: { $lte: now } }] },
      { $or: [{ deadline: { $gt: now } }, { deadline: { $exists: false } }] },
      { $or: [{ expiresAt: { $gt: now } }, { expiresAt: { $exists: false } }] },
      {
        $expr: {
          $or: [
            { $eq: [{ $ifNull: ["$capacity", null] }, null] },
            {
              $lt: [
                {
                  $add: [
                    { $ifNull: ["$completedCount", 0] },
                    { $ifNull: ["$reservedCount", 0] },
                  ],
                },
                "$capacity",
              ],
            },
          ],
        },
      },
    ],
  };
}

function taskSnapshot(task) {
  return {
    title: task.title,
    description: task.description,
    instructions: task.instructions,
    reward: task.reward,
    category: task.category || "general",
    difficulty: task.difficulty || "Medium",
    checklist: [...(task.checklist || [])],
    link: task.link || "",
    imageUrl: task.imageUrl || "",
    startsAt: task.startsAt || null,
    deadline: task.deadline || null,
    expiresAt: task.expiresAt || null,
  };
}

function activeTaskKey(userId, taskId) {
  return `${userId}:${taskId}`;
}

router.get("/", authMiddleware, async (req, res) => {
  try {
    const now = new Date();
    const filter = {
      isActive: true,
      $and: [
        { $or: [{ deadline: { $gt: now } }, { deadline: { $exists: false } }] },
        { $or: [{ expiresAt: { $gt: now } }, { expiresAt: { $exists: false } }] },
      ],
    };
    if (typeof req.query.category === "string" && req.query.category !== "all") {
      filter.category = req.query.category;
    }
    if (typeof req.query.search === "string" && req.query.search.trim()) {
      const search = escapeRegex(req.query.search.trim().slice(0, 100));
      filter.$or = [
        { title: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
        { instructions: { $regex: search, $options: "i" } },
      ];
    }
    const tasks = await Task.find(filter).sort({ createdAt: -1 }).lean();
    res.json(tasks.map((task) => ({
      ...task,
      canStart: !task.startsAt || new Date(task.startsAt) <= now,
      availableSlots: task.capacity == null
        ? null
        : Math.max(task.capacity - task.completedCount - task.reservedCount, 0),
    })));
  } catch (error) {
    console.error("Task listing error:", error);
    res.status(500).json({ message: "Unable to load tasks." });
  }
});

router.post("/:id/start", authMiddleware, async (req, res) => {
  try {
    const result = await withMongoTransaction(async (session) => {
      const now = new Date();
      await UserPlan.updateMany(
        {
          userId: req.user.userId,
          status: "Active",
          $or: [
            { endDate: { $lt: now } },
            { $expr: { $gte: ["$totalEarnedMinor", "$totalCapMinor"] } },
          ],
        },
        { $set: { status: "Completed", completedAt: now } },
        { session },
      );
      const activePlan = await UserPlan.findOne({
        userId: req.user.userId,
        status: "Active",
        startDate: { $lte: now },
        endDate: { $gte: now },
        $expr: { $lt: ["$totalEarnedMinor", "$totalCapMinor"] },
      }).session(session);
      if (!activePlan) {
        const error = new Error("Buy an active task plan before starting tasks.");
        error.statusCode = 409;
        throw error;
      }

      const currentSubmission = await TaskSubmission.findOne({
        userId: req.user.userId,
        taskId: req.params.id,
        status: { $in: ["In Progress", "Pending", "Appealed", "Approved"] },
      }).sort({ createdAt: -1 }).session(session);
      if (currentSubmission) {
        return { submission: currentSubmission, existing: true };
      }

      const task = await Task.findOneAndUpdate(
        availableTaskFilter(req.params.id, now),
        { $inc: { reservedCount: 1 } },
        { new: true, session },
      );
      if (!task) {
        const foundTask = await Task.findById(req.params.id).session(session);
        const error = new Error(
          foundTask ? "This task has expired or has no available slots." : "Task not found.",
        );
        error.statusCode = foundTask ? 409 : 404;
        throw error;
      }
      const [submission] = await TaskSubmission.create([{
        userId: req.user.userId,
        taskId: task._id,
        status: "In Progress",
        activeTaskKey: activeTaskKey(req.user.userId, task._id),
        taskSnapshot: taskSnapshot(task),
        rewardSnapshot: task.reward,
        userPlanId: activePlan._id,
        startedAt: now,
        reviewHistory: [{ status: "In Progress", reason: "Task started.", createdAt: now }],
      }], { session });
      return { submission, existing: false };
    });
    res.status(result.existing ? 200 : 201).json({
      message: result.existing ? "You already have an active or completed submission for this task." : "Task started. Complete it and submit your proof.",
      submission: result.submission,
    });
  } catch (error) {
    console.error("Task start error:", error);
    res.status(error.code === 11000 ? 409 : error.statusCode || 500).json({
      message: error.code === 11000
        ? "You already have an active submission for this task."
        : error.statusCode ? error.message : "Unable to start the task.",
    });
  }
});

router.get("/submissions/mine", authMiddleware, async (req, res) => {
  try {
    const submissions = await TaskSubmission.find({ userId: req.user.userId })
      .sort({ createdAt: -1 })
      .select("taskId taskSnapshot rewardSnapshot status startedAt createdAt rejectionReason appealText appealAt appealCount reviewHistory checkedChecklist creditedRewardMinor planEarningReason");
    res.json(submissions);
  } catch (error) {
    console.error("Task submissions history error:", error);
    res.status(500).json({ message: "Unable to load task submissions." });
  }
});

router.post("/submissions/:id/cancel", authMiddleware, async (req, res) => {
  try {
    const submission = await withMongoTransaction(async (session) => {
      const current = await TaskSubmission.findOne({
        _id: req.params.id,
        userId: req.user.userId,
        status: "In Progress",
      }).session(session);
      if (!current) {
        const error = new Error("Only an in-progress task can be cancelled.");
        error.statusCode = 409;
        throw error;
      }
      const task = await Task.findOneAndUpdate(
        { _id: current.taskId, reservedCount: { $gt: 0 } },
        { $inc: { reservedCount: -1 } },
        { new: true, session },
      );
      if (!task) {
        const error = new Error("The task reservation could not be released.");
        error.statusCode = 409;
        throw error;
      }
      current.status = "Cancelled";
      current.activeTaskKey = undefined;
      current.reviewHistory.push({
        status: "Cancelled",
        reason: "Task execution cancelled by user; reserved capacity released.",
        createdAt: new Date(),
      });
      await current.save({ session });
      return current;
    });
    res.json({ message: "Task execution cancelled and its reserved slot released.", submission });
  } catch (error) {
    console.error("Task execution cancellation error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to cancel this task execution.",
    });
  }
});

router.post("/submit", authMiddleware, async (req, res) => {
  try {
    const { taskId, submissionId, evidence, checkedChecklist = [] } = req.body;
    const evidenceItems = Array.isArray(req.body.evidenceItems)
      ? req.body.evidenceItems.map((item) => typeof item === "string" ? item.trim() : "")
      : [typeof evidence === "string" ? evidence.trim() : ""];
    if (
      !taskId ||
      !Array.isArray(checkedChecklist) ||
      evidenceItems.length < 1 ||
      evidenceItems.length > 5 ||
      evidenceItems.reduce((total, item) => total + item.length, 0) > 6000000 ||
      evidenceItems.some((item) => !isValidEvidence(item))
    ) {
      return res.status(400).json({
        message: "Provide one to five valid proof items (6 MB combined limit) and confirm every required checklist item.",
      });
    }
    const userId = req.user.userId;
    const digest = evidenceDigest(evidenceItems.map(evidenceDigest).join(":"));
    const submission = await withMongoTransaction(async (session) => {
      if (submissionId) {
        const current = await TaskSubmission.findOne({
          _id: submissionId,
          userId,
          taskId,
        }).session(session);
        if (current?.status === "Pending" && current.evidenceHash === digest) {
          return { submission: current, expired: false, existing: true };
        }
        if (!current || current.status !== "In Progress") {
          const error = new Error("This task execution is no longer available for submission.");
          error.statusCode = 409;
          throw error;
        }
        const snapshot = current.taskSnapshot || {};
        const now = new Date();
        const expired = [snapshot.deadline, snapshot.expiresAt]
          .some((date) => date && new Date(date).getTime() <= now.getTime());
        if (expired) {
          current.status = "Rejected";
          current.rejectionReason = "The task deadline passed before proof was submitted.";
          current.reviewHistory.push({
            status: "Rejected",
            reason: current.rejectionReason,
            createdAt: now,
          });
          current.activeTaskKey = undefined;
          await current.save({ session });
          await Task.updateOne(
            { _id: current.taskId, reservedCount: { $gt: 0 } },
            { $inc: { reservedCount: -1 } },
            { session },
          );
          return { submission: current, expired: true };
        }
        const requiredChecklist = snapshot.checklist || [];
        if (
          requiredChecklist.length !== checkedChecklist.length ||
          requiredChecklist.some((item) => !checkedChecklist.includes(item))
        ) {
          const error = new Error("Complete every checklist item before submitting.");
          error.statusCode = 400;
          throw error;
        }
        const duplicate = await TaskSubmission.exists({
          userId: { $ne: userId },
          taskId,
          evidenceHash: digest,
          status: { $in: ["Pending", "Approved", "Appealed"] },
        }).session(session);
        if (duplicate) {
          const error = new Error("This proof has already been submitted for this task.");
          error.statusCode = 409;
          throw error;
        }
        current.evidenceItems = evidenceItems;
        current.evidence = evidenceItems[0];
        current.evidenceHash = digest;
        current.checkedChecklist = checkedChecklist;
        current.status = "Pending";
        current.reviewHistory.push({
          status: "Pending",
          reason: "Proof submitted for review.",
          createdAt: now,
        });
        await current.save({ session });
        return { submission: current, expired: false, existing: false };
      }

      const now = new Date();
      await UserPlan.updateMany(
        {
          userId,
          status: "Active",
          $or: [
            { endDate: { $lt: now } },
            { $expr: { $gte: ["$totalEarnedMinor", "$totalCapMinor"] } },
          ],
        },
        { $set: { status: "Completed", completedAt: now } },
        { session },
      );
      const activePlan = await UserPlan.findOne({
        userId,
        status: "Active",
        startDate: { $lte: now },
        endDate: { $gte: now },
        $expr: { $lt: ["$totalEarnedMinor", "$totalCapMinor"] },
      }).session(session);
      if (!activePlan) {
        const error = new Error("Buy an active task plan before submitting task proof.");
        error.statusCode = 409;
        throw error;
      }

      const task = await Task.findOneAndUpdate(
        availableTaskFilter(taskId, now),
        { $inc: { reservedCount: 1 } },
        { new: true, session },
      );
      if (!task) {
        const existingTask = await Task.findById(taskId).session(session);
        const error = new Error(
          existingTask ? "This task has expired or has no available slots." : "Task not found.",
        );
        error.statusCode = existingTask ? 409 : 404;
        throw error;
      }
      if (
        task.checklist.length !== checkedChecklist.length ||
        task.checklist.some((item) => !checkedChecklist.includes(item))
      ) {
        const error = new Error("Complete every checklist item before submitting.");
        error.statusCode = 400;
        throw error;
      }
      const existingSubmission = await TaskSubmission.findOne({
        userId,
        taskId,
        status: { $in: ["In Progress", "Pending", "Approved", "Appealed"] },
      }).session(session);
      if (existingSubmission) {
        const error = new Error("You already have an active or approved submission for this task.");
        error.statusCode = 409;
        throw error;
      }
      const duplicate = await TaskSubmission.exists({
        userId: { $ne: userId },
        taskId,
        evidenceHash: digest,
        status: { $in: ["Pending", "Approved", "Appealed"] },
      }).session(session);
      if (duplicate) {
        const error = new Error("This proof has already been submitted for this task.");
        error.statusCode = 409;
        throw error;
      }
      const [created] = await TaskSubmission.create([{
        userId,
        taskId,
        evidence: evidenceItems[0],
        evidenceItems,
        evidenceHash: digest,
        checkedChecklist,
        status: "Pending",
        activeTaskKey: activeTaskKey(userId, task._id),
        taskSnapshot: taskSnapshot(task),
        rewardSnapshot: task.reward,
        userPlanId: activePlan._id,
      }], { session });
      return { submission: created, expired: false, existing: false };
    });
    if (submission.expired) {
      return res.status(409).json({ message: submission.submission.rejectionReason, submission: submission.submission });
    }
    res.status(submission.existing ? 200 : 201).json({
      message: submission.existing
        ? "This proof was already submitted and is waiting for review."
        : "Task submitted successfully, waiting for approval.",
      submission: submission.submission,
    });
  } catch (error) {
    console.error("Task submission error:", error);
    res.status(error.code === 11000 ? 409 : error.statusCode || 500).json({
      message: error.code === 11000
        ? "You already have an active submission for this task."
        : error.statusCode ? error.message : "Unable to submit the task.",
    });
  }
});

router.post("/submissions/:id/appeal", authMiddleware, async (req, res) => {
  try {
    const appealText = typeof req.body.appealText === "string"
      ? req.body.appealText.trim()
      : "";
    if (appealText.length < 10 || appealText.length > 1000) {
      return res.status(400).json({ message: "Appeal details must be between 10 and 1000 characters." });
    }
    const submission = await withMongoTransaction(async (session) => {
      const current = await TaskSubmission.findOne({
        _id: req.params.id,
        userId: req.user.userId,
        status: "Rejected",
        appealCount: { $lt: 1 },
      }).session(session);
      if (!current) {
        const error = new Error("This submission cannot be appealed.");
        error.statusCode = 409;
        throw error;
      }
      const anotherActiveSubmission = await TaskSubmission.exists({
        _id: { $ne: current._id },
        userId: req.user.userId,
        taskId: current.taskId,
        status: { $in: ["In Progress", "Pending", "Appealed", "Approved"] },
      }).session(session);
      if (anotherActiveSubmission) {
        const error = new Error("Finish or cancel your other task execution before appealing this submission.");
        error.statusCode = 409;
        throw error;
      }
      const task = await Task.findOneAndUpdate(
        availableTaskFilter(current.taskId, new Date()),
        { $inc: { reservedCount: 1 } },
        { new: true, session },
      );
      if (!task) {
        const error = new Error("The task has no remaining capacity for an appeal review.");
        error.statusCode = 409;
        throw error;
      }
      current.status = "Appealed";
      current.appealText = appealText;
      current.appealAt = new Date();
      current.appealCount += 1;
      current.activeTaskKey = activeTaskKey(current.userId, current.taskId);
      current.reviewHistory.push({
        status: "Appealed",
        reason: appealText,
        createdAt: current.appealAt,
      });
      await current.save({ session });
      return current;
    });
    res.json({ message: "Appeal submitted for review.", submission });
  } catch (error) {
    console.error("Task appeal error:", error);
    res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Unable to submit the appeal.",
    });
  }
});

module.exports = router;
