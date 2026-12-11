const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateAllowedTaskRewardMinor,
  getDayKey,
  toMinorUnits,
} = require('./taskPlanPolicy');

test('converts ETB values to integer minor units', () => {
  assert.equal(toMinorUnits(5000), 500000);
  assert.equal(toMinorUnits(12.34), 1234);
  assert.equal(toMinorUnits('invalid'), null);
});

test('caps task rewards at the remaining daily and total limits', () => {
  assert.equal(calculateAllowedTaskRewardMinor({
    requestedRewardMinor: 60000,
    dailyTaskCapMinor: 50000,
    totalCapMinor: 3000000,
    todayEarnedMinor: 20000,
    totalEarnedMinor: 100000,
    todayTaskCount: 1,
  }), 30000);

  assert.equal(calculateAllowedTaskRewardMinor({
    requestedRewardMinor: 60000,
    dailyTaskCapMinor: 50000,
    totalCapMinor: 110000,
    todayEarnedMinor: 20000,
    totalEarnedMinor: 100000,
    todayTaskCount: 1,
  }), 10000);
});

test('does not pay beyond the configured approved-task limit', () => {
  assert.equal(calculateAllowedTaskRewardMinor({
    requestedRewardMinor: 1000,
    dailyTaskCapMinor: 50000,
    totalCapMinor: 3000000,
    todayEarnedMinor: 0,
    totalEarnedMinor: 0,
    todayTaskCount: 2,
    maxTasksPerDay: 2,
  }), 0);
});

test('uses the configured timezone for daily cap rollover', () => {
  assert.equal(
    getDayKey(new Date('2025-01-01T20:59:00Z'), 'Africa/Addis_Ababa'),
    '2025-01-01',
  );
  assert.equal(
    getDayKey(new Date('2025-01-01T21:00:00Z'), 'Africa/Addis_Ababa'),
    '2025-01-02',
  );
});
