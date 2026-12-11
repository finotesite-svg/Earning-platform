function toMinorUnits(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  const minorUnits = Math.round((amount + Number.EPSILON) * 100);
  return Number.isSafeInteger(minorUnits) ? minorUnits : null;
}

function getDayKey(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function calculateAllowedTaskRewardMinor({
  requestedRewardMinor,
  dailyTaskCapMinor,
  totalCapMinor,
  todayEarnedMinor,
  totalEarnedMinor,
  todayTaskCount,
  maxTasksPerDay,
}) {
  if (maxTasksPerDay && todayTaskCount >= maxTasksPerDay) return 0;
  return Math.max(0, Math.min(
    Math.round(requestedRewardMinor),
    dailyTaskCapMinor - todayEarnedMinor,
    totalCapMinor - totalEarnedMinor,
  ));
}

module.exports = {
  calculateAllowedTaskRewardMinor,
  getDayKey,
  toMinorUnits,
};
