const cron = require("node-cron");
const { expireAgentReservations } = require("../services/agentCapacity");
const { processOverdueCollections } = require("../services/agentOverdue");

let isRunning = false;

async function processAgentReservations() {
  if (isRunning) return { expiredReservations: 0, overdueCollections: 0 };
  isRunning = true;
  try {
    const expiredReservations = await expireAgentReservations(100);
    const overdueCollections = await processOverdueCollections(100);
    return { expiredReservations, overdueCollections };
  } finally {
    isRunning = false;
  }
}

const agentReservationJob = cron.schedule("* * * * *", async () => {
  try {
    const result = await processAgentReservations();
    if (result.expiredReservations > 0 || result.overdueCollections > 0) {
      console.info("Agent capacity job processed:", result);
    }
  } catch (error) {
    console.error("Agent reservation expiry job failed:", error);
  }
});

module.exports = { agentReservationJob, processAgentReservations };
