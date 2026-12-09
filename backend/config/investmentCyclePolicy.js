const isEnabled = (name) =>
  process.env[name]?.trim().toLowerCase() === "true";

const isInvestmentPurchasesEnabled = () =>
  isEnabled("INVESTMENT_PURCHASES_ENABLED") &&
  isInvestmentReturnsEnabled();

const isInvestmentReturnsEnabled = () =>
  isEnabled("INVESTMENT_RETURNS_ENABLED");

module.exports = {
  isInvestmentPurchasesEnabled,
  isInvestmentReturnsEnabled,
};
