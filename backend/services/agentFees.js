function resolveAgentFee(agentProfile = {}, settings = {}) {
  const config = agentProfile.agentFeeOverrideEnabled
    ? agentProfile
    : settings;
  const type = config.agentFeeType || "fixed";
  if (type === "percent") {
    const basisPoints = Number(config.agentFeeRateBasisPoints || 0);
    if (!Number.isSafeInteger(basisPoints) || basisPoints < 0 || basisPoints > 10000) {
      throw new Error("Agent fee percentage is invalid.");
    }
    return { type, basisPoints };
  }
  if (type === "fixed") {
    const amountMinor = Number(config.agentFeeValueMinor || 0);
    if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
      throw new Error("Agent fixed fee must be a non-negative whole minor-unit amount.");
    }
    return { type, amountMinor };
  }
  throw new Error("Agent fee type must be fixed or percent.");
}

function calculateAgentFeeMinor(amountMinor, feeConfig) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error("Deposit amount must be a positive whole minor-unit amount.");
  }
  if (feeConfig.type === "fixed") return feeConfig.amountMinor;
  if (feeConfig.type !== "percent" ||
    !Number.isSafeInteger(feeConfig.basisPoints) ||
    feeConfig.basisPoints < 0 ||
    feeConfig.basisPoints > 10000) {
    throw new Error("Agent fee percentage is invalid.");
  }
  const feeMinor = (BigInt(amountMinor) * BigInt(feeConfig.basisPoints)) / 10000n;
  if (feeMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Calculated agent fee exceeds the supported amount.");
  }
  return Number(feeMinor);
}

module.exports = { calculateAgentFeeMinor, resolveAgentFee };
