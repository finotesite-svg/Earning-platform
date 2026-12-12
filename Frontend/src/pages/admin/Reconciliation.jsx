import { useCallback, useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { RefreshCw, AlertTriangle, CheckCircle2 } from "lucide-react";

export default function Reconciliation({
  embedded = false,
  investmentOnly = false,
  excludeInvestmentSections = false,
} = {}) {
  const [report, setReport] = useState(null);
  const [walletPage, setWalletPage] = useState(1);
  const [walletPagination, setWalletPagination] = useState(null);
  const [jobRuns, setJobRuns] = useState([]);
  const [jobStatus, setJobStatus] = useState(null);
  const [investmentReport, setInvestmentReport] = useState(null);
  const [productLiabilityReport, setProductLiabilityReport] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [runningJob, setRunningJob] = useState(false);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (investmentOnly) {
        const [jobsResponse, jobStatusResponse, investmentResponse, liabilityResponse] = await Promise.all([
          API.get("/admin/jobs/runs"),
          API.get("/admin/jobs/status"),
          API.get("/admin/reconciliation/investments"),
          API.get("/admin/reports/product-liabilities"),
        ]);
        setJobRuns(jobsResponse.data);
        setJobStatus(jobStatusResponse.data);
        setInvestmentReport(investmentResponse.data);
        setProductLiabilityReport(liabilityResponse.data);
      } else if (excludeInvestmentSections) {
        const walletResponse = await API.get("/admin/reconciliation/wallets", {
          params: { page: walletPage, limit: 50 },
        });
        setReport(walletResponse.data);
        setWalletPagination(walletResponse.data.pagination);
      } else {
        const [walletResponse, jobsResponse, jobStatusResponse, investmentResponse, liabilityResponse] = await Promise.all([
          API.get("/admin/reconciliation/wallets", {
            params: { page: walletPage, limit: 50 },
          }),
          API.get("/admin/jobs/runs"),
          API.get("/admin/jobs/status"),
          API.get("/admin/reconciliation/investments"),
          API.get("/admin/reports/product-liabilities"),
        ]);
        setReport(walletResponse.data);
        setWalletPagination(walletResponse.data.pagination);
        setJobRuns(jobsResponse.data);
        setJobStatus(jobStatusResponse.data);
        setInvestmentReport(investmentResponse.data);
        setProductLiabilityReport(liabilityResponse.data);
      }
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          (investmentOnly
            ? "Unable to load investment cycle reconciliation."
            : "Unable to load wallet reconciliation."),
      );
    } finally {
      setLoading(false);
    }
  }, [excludeInvestmentSections, investmentOnly, walletPage]);

  const runInvestmentJob = async () => {
    setRunningJob(true);
    setError("");
    try {
      await API.post("/admin/jobs/investment-returns/run");
      await loadReport();
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          "Investment return job failed.",
      );
    } finally {
      setRunningJob(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  return (
    <>
      {!embedded && <Navbar />}
      <main className={embedded
        ? "bg-[#f3f5f1] px-4 py-6 text-[#18271f]"
        : "min-h-screen bg-[#f3f5f1] px-5 py-8 text-[#18271f]"}>
        <div className={embedded ? "space-y-6" : "mx-auto max-w-6xl space-y-6"}>
          {!embedded && (
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">
                Platform / Finance
              </p>
              <h1 className="mt-2 text-3xl font-bold">Wallet reconciliation</h1>
              <p className="mt-2 max-w-2xl text-sm text-slate-600">
                Read-only comparison of stored wallet balances with the ledger.
                Differences need investigation; this report never changes balances.
              </p>
            </div>
            <button
              type="button"
              onClick={loadReport}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </header>
          )}
          {embedded && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={loadReport}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                Refresh cycle data
              </button>
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {error}
            </div>
          )}

          {!investmentOnly && report && (
            <>
              <section className="grid gap-4 sm:grid-cols-4">
                <SummaryCard label="Wallets checked" value={report.summary.accountCount} />
                <SummaryCard
                  label="Mismatches"
                  value={report.summary.mismatchCount}
                  alert={report.summary.mismatchCount > 0}
                />
                <SummaryCard
                  label="Net difference"
                  value={`${Number(report.summary.netDifference).toFixed(2)} ETB`}
                  alert={Math.abs(report.summary.netDifference) >= report.summary.tolerance}
                />
                <SummaryCard
                  label="Gross difference"
                  value={`${Number(report.summary.grossDifference).toFixed(2)} ETB`}
                  alert={report.summary.grossDifference >= report.summary.tolerance}
                />
              </section>

              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-5 py-4">
                  <h2 className="font-bold">Wallets requiring review</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Tolerance: {report.summary.tolerance.toFixed(2)} ETB · Reconciled at{" "}
                    {new Date(report.summary.reconciledAt).toLocaleString()}
                  </p>
                </div>
                {loading ? (
                  <p className="p-6 text-sm text-slate-500">Loading reconciliation…</p>
                ) : report.accounts.length === 0 ? (
                  <div className="flex items-center gap-2 p-6 text-sm text-emerald-800">
                    <CheckCircle2 className="h-5 w-5" />
                    No wallet differences found.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-5 py-3">Customer</th>
                          <th className="px-5 py-3">Phone</th>
                          <th className="px-5 py-3 text-right">Opening balance</th>
                          <th className="px-5 py-3 text-right">Wallet balance</th>
                          <th className="px-5 py-3 text-right">Ledger balance</th>
                          <th className="px-5 py-3 text-right">Balance difference</th>
                          <th className="px-5 py-3 text-right">Ledger entries</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.accounts.map((account) => (
                          <tr key={account.userId}>
                            <td className="px-5 py-3 font-medium">{account.name}</td>
                            <td className="px-5 py-3 text-slate-600">{account.phone}</td>
                            <td className="px-5 py-3 text-right tabular-nums">
                              {account.openingBalance.toFixed(2)} ETB
                            </td>
                            <td className="px-5 py-3 text-right tabular-nums">
                              {account.walletBalance.toFixed(2)} ETB
                            </td>
                            <td className="px-5 py-3 text-right tabular-nums">
                              {account.ledgerBalance.toFixed(2)} ETB
                            </td>
                            <td className="px-5 py-3 text-right font-semibold tabular-nums text-rose-700">
                              {account.difference.toFixed(2)} ETB
                            </td>
                            <td className="px-5 py-3 text-right tabular-nums">
                              {account.ledgerEntryCount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
                      <p className="text-xs text-slate-500">
                        Showing {report.accounts.length} of {walletPagination?.total || 0} mismatches.
                        {walletPagination?.pages ? ` Page ${walletPagination.page} of ${walletPagination.pages}.` : ""}
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setWalletPage(Math.max(walletPagination.page - 1, 1))}
                          disabled={loading || !walletPagination || walletPagination.page <= 1}
                          className="rounded border border-slate-300 px-3 py-1 text-xs font-semibold disabled:opacity-50"
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          onClick={() => setWalletPage(walletPagination.page + 1)}
                          disabled={loading || !walletPagination || walletPagination.page >= walletPagination.pages}
                          className="rounded border border-slate-300 px-3 py-1 text-xs font-semibold disabled:opacity-50"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
          {!excludeInvestmentSections && (
          <>
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold">Investment cycle controls</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Reviews active/completed cycle earnings against ledger credits. Manual runs use the same transaction and duplicate guards as the scheduled job.
                </p>
                <p className={`mt-2 text-sm font-medium ${jobStatus?.investmentReturnsEnabled ? "text-emerald-800" : "text-amber-800"}`}>
                  {jobStatus?.investmentReturnsEnabled
                    ? `Scheduled returns enabled: daily at ${jobStatus.schedule} (${jobStatus.timezone}).`
                    : "Scheduled and manual return credits are paused by server configuration."}
                </p>
              </div>
              <button
                type="button"
                onClick={runInvestmentJob}
                disabled={runningJob || !jobStatus?.investmentReturnsEnabled}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-60"
              >
                {runningJob ? "Running…" : jobStatus?.investmentReturnsEnabled ? "Run returns now" : "Returns paused"}
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <SummaryCard
                label="Investment cycles checked"
                value={investmentReport?.summary.investmentCount ?? "—"}
              />
              <SummaryCard
                label="Cycle discrepancies"
                value={investmentReport?.summary.discrepancyCount ?? "—"}
                alert={investmentReport?.summary.discrepancyCount > 0}
              />
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Recent scheduled runs</h3>
              {jobRuns.length ? (
                <ul className="divide-y divide-slate-100 text-sm">
                  {jobRuns.map((run) => (
                    <li key={run._id} className="flex flex-wrap justify-between gap-2 py-3">
                      <span>
                        {run.jobName} · {new Date(run.startedAt).toLocaleString()}
                      </span>
                      <span className={run.status === "Completed" ? "text-emerald-700" : run.status === "Failed" ? "text-rose-700" : "text-amber-700"}>
                        {run.status}
                        {run.status === "Failed" && run.error ? `: ${run.error}` : ""}
                      </span>
                      <span className="w-full text-xs text-slate-500">
                        Attempt {run.attemptCount || 1} · {run.processedCount || 0} credits · {run.completedCount || 0} cycles completed
                        {run.lastFailure?.message ? ` · Previous failure: ${run.lastFailure.message}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">No scheduled runs recorded yet.</p>
              )}
            </div>
          </section>
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <div>
              <h2 className="font-bold">Investment product liabilities</h2>
              <p className="mt-1 text-xs text-slate-500">
                Compares recorded purchases and cycle credits with the ledger. Outstanding scheduled credits are liabilities, not verified funding.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <SummaryCard
                label="Active purchase capital"
                value={`${Number(productLiabilityReport?.summary.activeCapital || 0).toFixed(2)} ETB`}
              />
              <SummaryCard
                label="Scheduled returns remaining"
                value={`${Number(productLiabilityReport?.summary.scheduledReturnsRemaining || 0).toFixed(2)} ETB`}
                alert={Number(productLiabilityReport?.summary.scheduledReturnsRemaining || 0) > 0}
              />
              <SummaryCard
                label="VIP cycle credits posted"
                value={`${Number(productLiabilityReport?.summary.vipCommissionEarned || 0).toFixed(2)} ETB`}
              />
              <SummaryCard
                label="VIP cycle credits scheduled"
                value={`${Number(productLiabilityReport?.summary.vipScheduledReturnsRemaining || 0).toFixed(2)} ETB`}
                alert={Number(productLiabilityReport?.summary.vipScheduledReturnsRemaining || 0) > 0}
              />
              <SummaryCard
                label="Products with discrepancies"
                value={productLiabilityReport?.summary.unreconciledProductCount ?? "—"}
                alert={productLiabilityReport?.summary.unreconciledProductCount > 0}
              />
            </div>
            {productLiabilityReport?.products?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2 text-right">Investment cycles</th>
                      <th className="px-3 py-2 text-right">Purchase difference (ETB)</th>
                      <th className="px-3 py-2 text-right">Return difference (ETB)</th>
                      <th className="px-3 py-2 text-right">VIP credits posted</th>
                      <th className="px-3 py-2 text-right">VIP credits scheduled</th>
                      <th className="px-3 py-2 text-right">Returns still due</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {productLiabilityReport.products.map((product) => (
                      <tr key={product.productId || product.productName}>
                        <td className="px-3 py-2 font-medium">{product.productName}</td>
                        <td className="px-3 py-2 text-right">{product.cycleCount}</td>
                        <td className="px-3 py-2 text-right">{Number(product.purchaseDifference).toFixed(2)} ETB</td>
                        <td className="px-3 py-2 text-right">{Number(product.returnDifference).toFixed(2)} ETB</td>
                        <td className="px-3 py-2 text-right">{Number(product.vipCommissionEarned || 0).toFixed(2)} ETB</td>
                        <td className="px-3 py-2 text-right">{Number(product.vipScheduledReturnsRemaining || 0).toFixed(2)} ETB</td>
                        <td className="px-3 py-2 text-right">{Number(product.scheduledReturnsRemaining).toFixed(2)} ETB</td>
                        <td className={product.reconciled ? "px-3 py-2 text-emerald-700" : "px-3 py-2 font-semibold text-rose-700"}>
                          {product.reconciled ? "Reconciled" : "Review"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-500">No investment purchase liabilities are recorded.</p>
            )}
          </section>
          </>
          )}
        </div>
      </main>
    </>
  );
}

function SummaryCard({ label, value, alert = false }) {
  const Icon = alert ? AlertTriangle : CheckCircle2;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between text-sm text-slate-500">
        {label}
        <Icon className={`h-4 w-4 ${alert ? "text-amber-600" : "text-emerald-700"}`} />
      </div>
      <p className={`mt-2 text-2xl font-bold tabular-nums ${alert ? "text-rose-700" : "text-slate-900"}`}>
        {value}
      </p>
    </div>
  );
}
