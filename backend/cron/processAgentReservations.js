const cron = require("node-cron");
const { expireAgentReservations } = require("../services/agentCapacity");
const { processOverdueCollections } = require("../services/agentOverdue");
const { processSupportTicketSla } = require("../services/supportSla");

let isRunning = false;

async function processAgentReservations() {
  if (isRunning) return { expiredReservations: 0, overdueCollections: 0, overdueTickets: 0 };
  isRunning = true;
  try {
    const expiredReservations = await expireAgentReservations(100);
    const overdueCollections = await processOverdueCollections(100);
    const overdueTickets = await processSupportTicketSla(100);
    return { expiredReservations, overdueCollections, overdueTickets };
  } finally {
    isRunning = false;
  }
}

const agentReservationJob = cron.schedule("* * * * *", async () => {
  try {
    const result = await processAgentReservations();
    if (result.expiredReservations > 0 || result.overdueCollections > 0 || result.overdueTickets > 0) {
      console.info("Agent capacity job processed:", result);
    }
  } catch (error) {
    console.error("Agent reservation expiry job failed:", error);
  }
});

module.exports = { agentReservationJob, processAgentReservations };
