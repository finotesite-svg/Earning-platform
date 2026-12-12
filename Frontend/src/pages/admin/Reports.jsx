import { useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  Check,
  ClipboardList,
  Users,
  X,
} from "lucide-react";

const toDateInput = (date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

function totalFor(items, id) {
  return Number(items.find((item) => item._id === id)?.total || 0);
}

export default function Reports({
  embedded = false,
  investmentOnly = false,
  excludeInvestmentCycles = false,
} = {}) {
  const [report, setReport] = useState(null);
  const [deposits, setDeposits] = useState([]);
  const [productPerformance, setProductPerformance] = useState({
    storeProducts: [],
    investmentCycles: [],
  });
  const [dailyRewardReport, setDailyRewardReport] = useState(null);
  const [rewardFrom, setRewardFrom] = useState(() => {
    const date = new Date();
    date.setDate(1);
    return toDateInput(date);
  });
  const [rewardTo, setRewardTo] = useState(() => toDateInput(new Date()));
  const [todayDate] = useState(() => toDateInput(new Date()));
  const [error, setError] = useState("");

  useEffect(() => {
    if (investmentOnly) {
      API.get("/admin/reports/product-performance")
        .then(({ data }) => setProductPerformance(data))
        .catch((err) =>
          setError(err.response?.data?.message || "Unable to load investment cycle performance."),
        );
      return;
    }

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const start = monthStart.toISOString();
    const end = now.toISOString();
    Promise.all([
      API.get("/admin/reports/financial"),
      API.get("/admin/deposits"),
      API.get("/admin/reports/daily-rewards", { params: { from: start, to: end } }),
    ])
      .then(([reportResponse, depositsResponse, rewardResponse]) => {
        setReport(reportResponse.data);
        setDeposits(
          Array.isArray(depositsResponse.data?.deposits)
            ? depositsResponse.data.deposits
            : Array.isArray(depositsResponse.data)
              ? depositsResponse.data
              : [],
        );
        setDailyRewardReport(rewardResponse.data);
      })
      .catch((err) =>
        setError(err.response?.data?.message || "Unable to load reports."),
      );
    API.get("/admin/reports/product-performance")
      .then(({ data }) => setProductPerformance(data))
      .catch((err) =>
        setError(err.response?.data?.message || "Unable to load product performance."),
      );
  }, [investmentOnly]);

  const ledgerTotals = report?.ledgerTotals || [];
  const withdrawalTotals = report?.withdrawalTotals || [];
  const referralTotals = report?.referralTotals || {};
  const kpis = report?.kpis || {};
  const showInvestmentCycles = investmentOnly || !excludeInvestmentCycles;

  const updateDeposit = async (id, status) => {
    const verificationNote = window.prompt(
      status === "Approved"
        ? "Describe how you verified this payment:"
        : "Enter the rejection reason:",
    );
    if (!verificationNote?.trim()) return;
    try {
      await API.patch(`/admin/deposits/${id}`, {
        status,
        verificationNote: verificationNote.trim(),
      });
      setDeposits((current) =>
        current.map((deposit) =>
          deposit._id === id ? { ...deposit, status } : deposit,
        ),
      );
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update deposit.");
    }
  };

  const loadDailyRewards = async () => {
    setError("");
    if (!rewardFrom || !rewardTo || rewardFrom > rewardTo) {
      setError("Choose a valid daily reward date range.");
      return;
    }
    try {
      const from = new Date(`${rewardFrom}T00:00:00`).toISOString();
      const to = new Date(`${rewardTo}T23:59:59.999`).toISOString();
      const { data } = await API.get("/admin/reports/daily-rewards", {
        params: { from, to },
      });
      setDailyRewardReport(data);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load daily reward report.");
    }
  };

  return (
    <div className={embedded ? "text-slate-100" : "min-h-screen bg-[#0B132B] text-slate-100"}>
      {!embedded && <Navbar />}
      <main className={embedded ? "space-y-8" : "mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6"}>
        {!embedded && (
        <header className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6">
          <h1 className="flex items-center text-2xl font-bold text-white">
            <BarChart3 className="mr-2 h-6 w-6 text-[#00A86B]" />
            Financial Reports
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Review ledger totals, payout activity, referral rewards, and recent
            administrative actions.
          </p>
        </header>
        )}

        {error && (
          <p className="rounded-xl border border-red-500/50 bg-red-500/10 p-4 text-sm text-red-400" role="alert">
            {error}
          </p>
        )}

        {!investmentOnly && (
        <section className="grid grid-cols-1 gap-5 md:grid-cols-4">
          <div className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6">
            <Users className="h-5 w-5 text-purple-400" />
            <p className="mt-4 text-sm text-slate-400">Total referrals</p>
            <p className="mt-1 text-2xl font-bold text-white">
              {referralTotals.totalReferrals || 0}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {Number(referralTotals.totalRewards || 0).toFixed(2)} ETB rewarded
            </p>
          </div>
          <div className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6">
            <ClipboardList className="h-5 w-5 text-emerald-400" />
            <p className="mt-4 text-sm text-slate-400">Task rewards paid</p>
            <p className="mt-1 text-2xl font-bold text-white">
              {totalFor(ledgerTotals, "task_reward").toFixed(2)} ETB
            </p>
          </div>
          <div className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6">
            <BarChart3 className="h-5 w-5 text-amber-400" />
            <p className="mt-4 text-sm text-slate-400">Completed payouts</p>
            <p className="mt-1 text-2xl font-bold text-white">
              {Number(withdrawalTotals.find((item) => item._id === "Completed")?.amount || 0).toFixed(2)} ETB
            </p>
          </div>
          <div className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6">
            <Users className="h-5 w-5 text-amber-300" />
            <p className="mt-4 text-sm text-slate-400">VIP commissions</p>
            <p className="mt-1 text-2xl font-bold text-white">
              {Number(report?.vipCommissionTotals?.total || 0).toFixed(2)} ETB
            </p>
          </div>
        </section>
        )}

        {!investmentOnly && (
        <section>
          <h2 className="mb-4 text-lg font-bold text-white">
            Deposit and withdrawal KPIs
          </h2>
          <p className="mb-4 text-sm text-slate-400">
            Date windows use {report?.periodTimeZone || "Africa/Addis_Ababa"} time. Deposits are counted when credited; payouts are counted when completed.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {["daily", "weekly", "monthly", "overall"].map((period) => {
              const values = kpis[period] || {};
              return (
                <div
                  key={period}
                  className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-5"
                >
                  <p className="font-semibold capitalize text-white">{period}</p>
                  <div className="mt-4 space-y-3 text-sm">
                    <p className="flex items-center justify-between text-slate-400">
                      <span className="flex items-center gap-2">
                        <ArrowDownToLine className="h-4 w-4 text-emerald-400" />
                        Deposits
                      </span>
                      <span className="font-bold text-emerald-400">
                        {Number(values.deposits?.amount || 0).toFixed(2)} ETB
                      </span>
                    </p>
                    <p className="flex items-center justify-between text-slate-400">
                      <span className="flex items-center gap-2">
                        <ArrowUpFromLine className="h-4 w-4 text-amber-400" />
                        Withdrawals
                      </span>
                      <span className="font-bold text-amber-400">
                        {Number(values.withdrawals?.amount || 0).toFixed(2)} ETB
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {values.deposits?.count || 0} deposits ·{" "}
                      {values.withdrawals?.count || 0} withdrawals
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        )}

        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-white">
              {investmentOnly ? "Investment cycle performance" : "Product performance"}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {investmentOnly
                ? "Cycle purchases, active plans, and credits recorded in the ledger. These totals do not independently verify profits."
                : "Verified store orders and recorded cycle activity are reported separately. Cycle credits reflect configured ledger activity, not independently verified profits."}
            </p>
          </div>
          <div className={`grid gap-5 ${investmentOnly || excludeInvestmentCycles ? "" : "lg:grid-cols-2"}`}>
            {!investmentOnly && (
            <div className="overflow-hidden rounded-2xl border border-slate-700/50 bg-[#1C2541]">
              <h3 className="border-b border-slate-700/60 p-5 font-semibold text-white">Physical store products</h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="bg-[#0B132B] text-xs uppercase text-slate-500">
                    <tr><th className="p-3">Product</th><th className="p-3 text-right">Orders</th><th className="p-3 text-right">Units sold</th><th className="p-3 text-right">Verified sales (ETB)</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/50">
                    {productPerformance.storeProducts.map((item) => (
                      <tr key={item._id}>
                        <td className="p-3 text-slate-200">{item.productName || "Product"}</td>
                        <td className="p-3 text-right text-slate-300">{item.orderCount}</td>
                        <td className="p-3 text-right text-slate-300">{item.unitsSold}</td>
                        <td className="p-3 text-right font-semibold text-emerald-300">{(Number(item.revenueMinor || 0) / 100).toFixed(2)} ETB</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!productPerformance.storeProducts.length && <p className="p-5 text-sm text-slate-500">No verified store sales recorded.</p>}
              </div>
            </div>
            )}
            {showInvestmentCycles && (
            <div className="overflow-hidden rounded-2xl border border-slate-700/50 bg-[#1C2541]">
              <h3 className="border-b border-slate-700/60 p-5 font-semibold text-white">Investment cycles</h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="bg-[#0B132B] text-xs uppercase text-slate-500">
                    <tr><th className="p-3">Plan</th><th className="p-3 text-right">Purchases</th><th className="p-3 text-right">Amount purchased (ETB)</th><th className="p-3 text-right">Credits paid (ETB)</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/50">
                    {productPerformance.investmentCycles.map((item) => (
                      <tr key={item._id}>
                        <td className="p-3 text-slate-200">{item.productName || "Cycle product"}<span className="block text-xs text-slate-500">{item.activeCycles} active cycles</span></td>
                        <td className="p-3 text-right text-slate-300">{item.purchases}</td>
                        <td className="p-3 text-right text-slate-300">{Number(item.purchaseAmount || 0).toFixed(2)} ETB</td>
                        <td className="p-3 text-right font-semibold text-amber-200">{Number(item.cycleCredits || 0).toFixed(2)} ETB</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!productPerformance.investmentCycles.length && <p className="p-5 text-sm text-slate-500">No investment cycle purchases recorded.</p>}
              </div>
            </div>
            )}
          </div>
        </section>

        {!investmentOnly && (
        <>
        <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6">
          <h2 className="mb-4 text-lg font-bold text-white">
            Pending deposits ({deposits.filter((item) => item.status === "Pending").length})
          </h2>
          <div className="space-y-3">
            {deposits.filter((item) => item.status === "Pending").map((deposit) => (
              <div
                key={deposit._id}
                className="flex flex-col gap-3 rounded-xl border border-slate-700/60 bg-[#0B132B] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="text-sm">
                  <p className="font-semibold text-white">
                    {deposit.userId?.name || "User"} · {Number(deposit.amount).toFixed(2)} ETB
                  </p>
                  <p className="text-slate-400">
                    {deposit.paymentMethod} · {deposit.reference}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => updateDeposit(deposit._id, "Approved")}
                    className="inline-flex items-center rounded-lg border border-emerald-500/30 px-3 py-2 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/10"
                  >
                    <Check className="mr-1 h-3.5 w-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => updateDeposit(deposit._id, "Rejected")}
                    className="inline-flex items-center rounded-lg border border-red-500/30 px-3 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/10"
                  >
                    <X className="mr-1 h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
            {report && !deposits.some((item) => item.status === "Pending") && (
              <p className="text-sm text-slate-500">No pending deposits.</p>
            )}
          </div>
        </section>

        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6">
            <h2 className="mb-4 text-lg font-bold text-white">Ledger totals</h2>
            <div className="space-y-3">
              {ledgerTotals.map((item) => (
                <div key={item._id} className="flex justify-between text-sm">
                  <span className="text-slate-400">{item._id}</span>
                  <span className="font-semibold text-slate-200">
                    {Number(item.total).toFixed(2)} ETB ({item.count})
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6">
            <h2 className="mb-4 text-lg font-bold text-white">Payout totals</h2>
            <div className="space-y-3">
              {withdrawalTotals.map((item) => (
                <div key={item._id} className="flex justify-between text-sm">
                  <span className="text-slate-400">{item._id}</span>
                  <span className="font-semibold text-slate-200">
                    {Number(item.amount).toFixed(2)} ETB ({item.count})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white">Daily reward report</h2>
              <p className="mt-1 text-sm text-slate-400">Ledger-based claims and reward totals for the selected dates.</p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs text-slate-400">
                From
                <input type="date" value={rewardFrom} max={rewardTo} onChange={(event) => setRewardFrom(event.target.value)}
                  className="mt-1 block rounded-lg border border-slate-600 bg-[#0B132B] px-3 py-2 text-sm text-white" />
              </label>
              <label className="text-xs text-slate-400">
                To
                <input type="date" value={rewardTo} min={rewardFrom} max={todayDate}
                  onChange={(event) => setRewardTo(event.target.value)}
                  className="mt-1 block rounded-lg border border-slate-600 bg-[#0B132B] px-3 py-2 text-sm text-white" />
              </label>
              <button type="button" onClick={loadDailyRewards}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">
                Apply dates
              </button>
            </div>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-[#0B132B] p-4">
              <p className="text-sm text-slate-400">Total reward credits</p>
              <p className="mt-1 text-xl font-bold text-white">
                {Number(dailyRewardReport?.summary.totalAmount || 0).toFixed(2)} ETB
              </p>
            </div>
            <div className="rounded-xl bg-[#0B132B] p-4">
              <p className="text-sm text-slate-400">Claims</p>
              <p className="mt-1 text-xl font-bold text-white">{dailyRewardReport?.summary.claims || 0}</p>
            </div>
          </div>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2">Customer</th>
                  <th className="py-2 text-right">Claims</th>
                  <th className="py-2 text-right">Rewards paid (ETB)</th>
                  <th className="py-2 text-right">Most recent claim</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {(dailyRewardReport?.members || []).map((member) => (
                  <tr key={member._id}>
                    <td className="py-2">{member.user?.name || "Member"} · {member.user?.phone || "—"}</td>
                    <td className="py-2 text-right">{member.claims}</td>
                    <td className="py-2 text-right">{Number(member.totalAmount).toFixed(2)} ETB</td>
                    <td className="py-2 text-right">{member.lastClaimAt ? new Date(member.lastClaimAt).toLocaleDateString() : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!dailyRewardReport?.members?.length && <p className="py-3 text-sm text-slate-500">No reward claims for this date range.</p>}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6">
          <h2 className="mb-4 text-lg font-bold text-white">Recent audit activity</h2>
          <div className="space-y-3">
            {(report?.recentAuditLogs || []).map((log) => (
              <div key={log._id} className="flex justify-between gap-4 text-sm">
                <span className="text-slate-300">{log.action}</span>
                <span className="text-right text-slate-500">
                  {log.actorId?.name || log.adminId?.name || "Admin"} ·{" "}
                  {new Date(log.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
            {report && !report.recentAuditLogs?.length && (
              <p className="text-sm text-slate-500">No audit activity yet.</p>
            )}
          </div>
        </section>
        </>
        )}
      </main>
    </div>
  );
}
