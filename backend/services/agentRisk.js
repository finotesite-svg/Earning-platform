function calculateAgentRiskScore({
  overdueCount = 0,
  rejectedSettlements = 0,
  totalSettlements = 0,
  mismatchedCollections = 0,
  unusualAmountCount = 0,
}) {
  const rejectionRate = totalSettlements > 0
    ? rejectedSettlements / totalSettlements
    : 0;
  const score =
    Math.min(overdueCount * 20, 40) +
    Math.min(rejectionRate * 40, 30) +
    Math.min(mismatchedCollections * 10, 20) +
    Math.min(unusualAmountCount * 5, 10);
  return Math.max(0, Math.min(100, Math.round(score)));
}

module.exports = { calculateAgentRiskScore };
