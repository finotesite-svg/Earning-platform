const isEnabled = (name) =>
  process.env[name]?.trim().toLowerCase() === "true";

const isInvestmentReturnsEnabled = () =>
  isEnabled("INVESTMENT_RETURNS_ENABLED");

const isTaskPlanPurchasesEnabled = () =>
  isEnabled("TASK_PLAN_PURCHASES_ENABLED");

module.exports = {
  isInvestmentReturnsEnabled,
  isTaskPlanPurchasesEnabled,
};
