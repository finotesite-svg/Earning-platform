const cron = require("node-cron");
const { randomUUID } = require("crypto");
const Investment = require("../models/Investment");
const SystemSetting = require("../models/SystemSetting");
const User = require("../models/User");
const VipMembership = require("../models/VipMembership");
const LedgerEntry = require("../models/LedgerEntry");
const Notification = require("../models/Notification");
const ScheduledJobRun = require("../models/ScheduledJobRun");
const withMongoTransaction = require("../utils/withMongoTransaction");
const { getVipSettings } = require("../services/vipMembership");
const { isInvestmentReturnsEnabled } = require("../config/investmentCyclePolicy");

const jobName = "investment-returns";
const timezone = "Africa/Addis_Ababa";
const staleRunMs = 30 * 60 * 1000;

function getLocalDateKey(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function claimRun(runKey) {
  const now = new Date();
  const claimToken = randomUUID();
  const failedRun = await ScheduledJobRun.findOne({ runKey, status: "Failed" });
  if (failedRun) {
    const retriedRun = await ScheduledJobRun.findOneAndUpdate(
      { _id: failedRun._id, status: "Failed", updatedAt: failedRun.updatedAt },
      {
        $set: {
          status: "Running",
          claimToken,
          startedAt: now,
          finishedAt: null,
          processedCount: 0,
          completedCount: 0,
          error: null,
          lastFailure: {
            occurredAt: failedRun.finishedAt || failedRun.updatedAt,
            message: failedRun.error,
          },
        },
        $inc: { attemptCount: 1 },
      },
      { new: true },
    );
    if (retriedRun) return retriedRun;
  }

  const existingRun = await ScheduledJobRun.findOne({ runKey });
  if (existingRun) {
    const staleBefore = new Date(now.getTime() - staleRunMs);
    if (existingRun.status === "Running" && existingRun.startedAt < staleBefore) {
      const reclaimedRun = await ScheduledJobRun.findOneAndUpdate(
        { _id: existingRun._id, status: "Running", startedAt: existingRun.startedAt },
        {
          $set: { startedAt: now, claimToken, error: null },
          $inc: { attemptCount: 1 },
        },
        { new: true },
      );
      return reclaimedRun;
    }
    return null;
  }

  try {
    return await ScheduledJobRun.create({
      jobName,
      runKey,
      status: "Running",
      claimToken,
      attemptCount: 1,
      startedAt: now,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return null;
  }
}

async function executeInvestmentReturns() {
  if (!isInvestmentReturnsEnabled()) {
    const error = new Error(
      "Investment return processing is paused until it is explicitly enabled after validation.",
    );
    error.statusCode = 503;
    throw error;
  }

  const localDate = getLocalDateKey(new Date());
  const runKey = `${jobName}:${localDate}`;
  const run = await claimRun(runKey);
  if (!run) return { skipped: true, runKey };

  try {
    const counts = await withMongoTransaction(async (session) => {
      const investments = await Investment.find({ status: "Active" }).session(session);
      const platformSettings = await SystemSetting.findOne({ key: "platform" }).session(session);
      const vipSettings = getVipSettings(platformSettings);
      const userIds = [...new Set(investments.map((investment) => String(investment.userId)))];
      const vipMemberships = vipSettings.enabled
        ? await VipMembership.find({
            userId: { $in: userIds },
            status: "Approved",
          }).select("userId").session(session)
        : [];
      const vipUserIds = new Set(vipMemberships.map((membership) => String(membership.userId)));
      let processedCount = 0;
      let completedCount = 0;
      const now = new Date();

      for (const investment of investments) {
        if (
          investment.lastReturnAt &&
          getLocalDateKey(investment.lastReturnAt) === localDate
        ) {
          continue;
        }
        if (investment.daysCompleted >= investment.cycleDays) continue;
        const configuredBaseReturns = Number(
          (investment.dailyReturn * investment.cycleDays).toFixed(2),
        );
        if (
          !Number.isFinite(investment.dailyReturn) ||
          !Number.isFinite(investment.totalRevenue) ||
          !Number.isInteger(investment.cycleDays) ||
          investment.cycleDays < 1 ||
          !Number.isFinite(configuredBaseReturns) ||
          configuredBaseReturns > investment.totalRevenue + 0.01
        ) {
          throw new Error(
            `Investment ${investment._id} has scheduled returns above its configured cycle cap.`,
          );
        }

        const user = await User.findById(investment.userId).session(session);
        if (!user) {
          throw new Error(`Investment owner ${investment.userId} no longer exists.`);
        }

        const isVip = vipUserIds.has(String(investment.userId));
        const vipUpliftAmount = isVip
          ? Math.round(investment.dailyReturn * vipSettings.investmentReturnUpliftPercent) / 100
          : 0;
        const creditedAmount = Math.round((investment.dailyReturn + vipUpliftAmount) * 100) / 100;
        user.balance += creditedAmount;
        await user.save({ session });

        investment.daysCompleted += 1;
        investment.totalEarned += creditedAmount;
        investment.vipEarned = Number(investment.vipEarned || 0) + vipUpliftAmount;
        investment.lastReturnAt = now;
        if (investment.daysCompleted >= investment.cycleDays) {
          investment.status = "Completed";
          investment.completedAt = now;
          completedCount += 1;
          await Notification.create([{
            userId: investment.userId,
            title: "Investment Completed",
            message: `Your investment in ${investment.productName} has completed! Total earned: ${investment.totalEarned.toFixed(2)} ETB.`,
          }], { session });
        }

        await investment.save({ session });
        await LedgerEntry.create([{
          userId: investment.userId,
          type: "investment_return",
          amount: creditedAmount,
          transactionKey: `investment-return:${investment._id}:day${investment.daysCompleted}`,
          reference: {
            investmentId: investment._id,
            productName: investment.productName,
            day: investment.daysCompleted,
            baseAmount: investment.dailyReturn,
            vipUpliftAmount,
            vipUpliftPercent: isVip ? vipSettings.investmentReturnUpliftPercent : 0,
          },
        }], { session });
        processedCount += 1;
      }

      return { processedCount, completedCount };
    });

    const completedRun = await ScheduledJobRun.findOneAndUpdate(
      { _id: run._id, status: "Running", claimToken: run.claimToken },
      {
        $set: {
          ...counts,
          status: "Completed",
          finishedAt: new Date(),
          error: null,
        },
      },
      { new: true },
    );
    if (!completedRun) {
      return { skipped: true, reason: "claim-lost", runKey };
    }
    console.log(
      `Investment return run ${runKey} completed: ${counts.processedCount} processed, ${counts.completedCount} completed.`,
    );
    return { ...counts, runKey };
  } catch (error) {
    const finishedAt = new Date();
    const errorMessage = String(
      error.message || "Unknown scheduled-job error",
    ).slice(0, 1000);
    await ScheduledJobRun.findOneAndUpdate(
      { _id: run._id, status: "Running", claimToken: run.claimToken },
      {
        $set: {
          status: "Failed",
          finishedAt,
          error: errorMessage,
          lastFailure: { occurredAt: finishedAt, message: errorMessage },
        },
      },
    );
    throw error;
  }
}

const processInvestmentReturns = cron.schedule(
  "0 0 * * *",
  async () => {
    try {
      await executeInvestmentReturns();
    } catch (error) {
      console.error("Investment return job failed:", error);
    }
  },
  { scheduled: false, timezone },
);

const triggerManualReturn = () => executeInvestmentReturns();

module.exports = {
  processInvestmentReturns,
  triggerManualReturn,
  executeInvestmentReturns,
  getLocalDateKey,
};
