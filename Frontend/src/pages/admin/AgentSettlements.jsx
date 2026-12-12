import { useCallback, useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";

export default function AgentSettlements({ embedded = false } = {}) {
  const [settlements, setSettlements] = useState([]);
  const [statementImports, setStatementImports] = useState([]);
  const [statementRows, setStatementRows] = useState([]);
  const [selectedImportId, setSelectedImportId] = useState("");
  const [statementRowsPagination, setStatementRowsPagination] = useState({
    page: 1,
    limit: 50,
    total: 0,
    pages: 1,
  });
  const [statementFile, setStatementFile] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 1 });
  const [notes, setNotes] = useState({});
  const [evidenceChecks, setEvidenceChecks] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const [settlementResponse, importResponse] = await Promise.all([
        API.get(`/admin/agent-settlements?page=${pagination.page}&limit=${pagination.limit}`),
        API.get("/admin/agent-statement-imports?page=1&limit=10"),
      ]);
      setSettlements(settlementResponse.data.settlements || []);
      setPagination(settlementResponse.data.pagination || { page: 1, limit: 20, total: 0, pages: 1 });
      setStatementImports(importResponse.data.imports || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load agent settlements.");
    } finally {
      setLoading(false);
    }
  }, [pagination.limit, pagination.page]);

  const loadStatementRows = async (importId, page = 1) => {
    try {
      const { data } = await API.get(
        `/admin/agent-statement-imports/${importId}/rows?page=${page}&limit=${statementRowsPagination.limit}`,
      );
      setSelectedImportId(importId);
      setStatementRows(data.rows || []);
      setStatementRowsPagination(data.pagination || {
        page: 1,
        limit: 50,
        total: 0,
        pages: 1,
      });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load statement rows.");
    }
  };

  useEffect(() => {
    load();
  }, [load]);

  const review = async (settlement, status) => {
    const verificationNote = (notes[settlement._id] || "").trim();
    const evidenceChecked = evidenceChecks[settlement._id] === true;
    if (!verificationNote) {
      setError("Record what you checked before reviewing a settlement.");
      return;
    }
    if (status === "Verified" && !evidenceChecked) {
      setError("Confirm that the official account receipt was checked.");
      return;
    }
    setSavingId(settlement._id);
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/admin/agent-settlements/${settlement._id}`, {
        status,
        verificationNote,
        evidenceChecked,
      });
      setNotice(data.message);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to review the settlement.");
    } finally {
      setSavingId("");
    }
  };

  const importStatement = async () => {
    if (!statementFile) {
      setError("Choose a CSV statement file first.");
      return;
    }
    if (statementFile.size > 3 * 1024 * 1024) {
      setError("Statement CSV files must be no larger than 3 MB.");
      return;
    }
    setError("");
    setNotice("");
    try {
      const { data } = await API.post("/admin/agent-statements/import", {
        fileName: statementFile.name,
        csvContent: await statementFile.text(),
      });
      setNotice(data.message);
      setStatementFile(null);
      await Promise.all([load(), loadStatementRows(data.import._id)]);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to import the statement.");
    }
  };

  return (
    <>
      {!embedded && <Navbar />}
      <main className={embedded ? "space-y-6" : "min-h-screen space-y-6 bg-[#0B132B] p-5 text-slate-100 md:p-8"}>
        <header>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">Admin / Finance control</p>
          <h1 className="mt-2 text-3xl font-extrabold text-white">Agent settlements</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-400">
            Compare each agent transfer with the official account receipt. Verification settles the collections and credits their pending deposits in the same transaction; plan purchases remain a separate user action.
          </p>
        </header>
        {(error || notice) && (
          <p role={error ? "alert" : "status"} className={`rounded-xl p-4 text-sm ${error ? "bg-rose-500/10 text-rose-300" : "bg-emerald-500/10 text-emerald-300"}`}>
            {error || notice}
          </p>
        )}
        <section className="space-y-4 rounded-2xl border border-slate-700/50 bg-[#1C2541] p-5">
          <div>
            <h2 className="font-bold text-white">Bank / Telebirr statement matching</h2>
            <p className="mt-1 text-xs text-slate-400">
              Upload a CSV with <code>reference,amount,date</code> columns. Use ETB amounts and ISO dates (YYYY-MM-DD or an ISO timestamp). Matching only flags evidence; it does not approve or credit deposits.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => setStatementFile(event.target.files?.[0] || null)}
              className="max-w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-2 file:text-white"
            />
            <button
              type="button"
              onClick={importStatement}
              disabled={!statementFile}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              Import statement
            </button>
          </div>
          {statementImports.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-400">
                  <tr><th className="py-2 pr-4">File name</th><th className="py-2 pr-4">Rows imported</th><th className="py-2 pr-4">Matched / unmatched rows</th><th className="py-2 pr-4">Imported by / date</th><th className="py-2">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-700/50">
                  {statementImports.map((statementImport) => (
                    <tr key={statementImport._id}>
                      <td className="py-2 pr-4">{statementImport.fileName}</td>
                      <td className="py-2 pr-4">{statementImport.rowCount}</td>
                      <td className="py-2 pr-4">
                        <span className="text-emerald-300">{statementImport.matchedCount} matched</span>
                        {" / "}
                        <span className="text-amber-300">{statementImport.unmatchedCount} unmatched</span>
                      </td>
                      <td className="py-2 pr-4">{statementImport.importedBy?.name || "Admin"} · {new Date(statementImport.createdAt).toLocaleString()}</td>
                      <td className="py-2">
                        <button type="button" onClick={() => loadStatementRows(statementImport._id)} className="text-emerald-300 underline">
                          View rows
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {selectedImportId && (
            <div className="overflow-x-auto rounded-xl border border-slate-700/50">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-400">
                  <tr><th className="p-3">CSV row / bank reference</th><th className="p-3">Transfer amount</th><th className="p-3">Transfer date</th><th className="p-3">Match result</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-700/50">
                  {statementRows.map((row) => (
                    <tr key={row._id}>
                      <td className="p-3 font-mono text-xs">{row.rowNumber} · {row.reference}</td>
                      <td className="p-3">{(row.amountMinor / 100).toFixed(2)} ETB</td>
                      <td className="p-3">{new Date(row.transactionDate).toLocaleDateString()}</td>
                      <td className="p-3">
                        <span className={row.status === "matched" ? "text-emerald-300" : "text-amber-300"}>
                          {row.status}
                        </span>
                        {row.matchReason && <span className="mt-1 block text-xs text-slate-400">{row.matchReason}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {statementRowsPagination.pages > 1 && (
                <div className="flex items-center justify-between border-t border-slate-700 p-3 text-xs">
                  <button
                    type="button"
                    disabled={statementRowsPagination.page <= 1}
                    onClick={() => loadStatementRows(selectedImportId, statementRowsPagination.page - 1)}
                    className="rounded-lg border border-slate-600 px-3 py-2 disabled:opacity-50"
                  >
                    Previous rows
                  </button>
                  <span>Page {statementRowsPagination.page} of {statementRowsPagination.pages}</span>
                  <button
                    type="button"
                    disabled={statementRowsPagination.page >= statementRowsPagination.pages}
                    onClick={() => loadStatementRows(selectedImportId, statementRowsPagination.page + 1)}
                    className="rounded-lg border border-slate-600 px-3 py-2 disabled:opacity-50"
                  >
                    Next rows
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
        {loading ? (
          <p className="rounded-2xl bg-[#1C2541] p-5 text-slate-400">Loading settlements…</p>
        ) : settlements.length ? (
          <section className="space-y-4">
            {settlements.map((settlement) => (
              <article key={settlement._id} className="space-y-4 rounded-2xl border border-slate-700/50 bg-[#1C2541] p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="font-bold text-white">{settlement.agentId?.name || "Agent"} · {Number(settlement.amount).toFixed(2)} ETB</h2>
                    <p className="mt-1 text-xs text-slate-400">
                      {settlement.agentId?.phone} · Ref: <span className="font-mono">{settlement.transferReference}</span> · {new Date(settlement.submittedAt).toLocaleString()}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">Status: {settlement.status}</p>
                  </div>
                  {settlement.hasTransferEvidence && (
                    <a href={`${API.defaults.baseURL}/admin/agent-settlements/${settlement._id}/evidence`} target="_blank" rel="noreferrer" className="rounded-lg border border-emerald-500/30 px-3 py-2 text-sm font-semibold text-emerald-300 underline">
                      Open transfer evidence
                    </a>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="text-xs uppercase text-slate-400">
                      <tr><th className="py-2 pr-4">Recharge order</th><th className="py-2 pr-4">Customer</th><th className="py-2 pr-4">Agent transfer reference</th><th className="py-2 text-right">Recharge amount</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-700/50">
                      {(settlement.depositRequestIds || []).map((deposit) => (
                        <tr key={deposit._id}>
                          <td className="py-3 pr-4 font-mono text-xs text-emerald-300">{deposit.orderId || deposit._id}</td>
                          <td className="py-3 pr-4">{deposit.userId?.name || "Customer"} · {deposit.userId?.phone || "—"}</td>
                          <td className="py-3 pr-4 font-mono text-xs">
                            {deposit.collectionReference || "—"}
                            {deposit.statementMatchStatus && (
                              <span className={`mt-1 block text-[10px] uppercase ${deposit.statementMatchStatus === "matched" ? "text-emerald-300" : "text-amber-300"}`}>
                                Statement {deposit.statementMatchStatus}
                              </span>
                            )}
                          </td>
                          <td className="py-3 text-right">{Number(deposit.amount).toFixed(2)} ETB</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {settlement.status === "Submitted" ? (
                  <>
                    <label className="block text-sm text-slate-300">
                      Verification note
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={notes[settlement._id] || ""}
                        onChange={(event) => setNotes((current) => ({ ...current, [settlement._id]: event.target.value }))}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] p-3 text-white"
                        placeholder="Record the official account reference and amount checked"
                      />
                    </label>
                    <label className="flex items-start gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={evidenceChecks[settlement._id] || false}
                        onChange={(event) => setEvidenceChecks((current) => ({ ...current, [settlement._id]: event.target.checked }))}
                      />
                      I confirmed the transfer in the official SILK ROAD account.
                    </label>
                    <div className="flex justify-end gap-2">
                      <button type="button" disabled={savingId === settlement._id} onClick={() => review(settlement, "Rejected")} className="rounded-lg bg-rose-500/15 px-4 py-2 text-sm font-bold text-rose-300 disabled:opacity-50">
                        Reject settlement
                      </button>
                      <button type="button" disabled={savingId === settlement._id || !evidenceChecks[settlement._id]} onClick={() => review(settlement, "Verified")} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                        Verify transfer
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="rounded-lg bg-[#0B132B] p-3 text-sm text-slate-300">
                    {settlement.verificationNote || "No review note recorded."}
                    {settlement.officialAccountEvidenceChecked && <span className="ml-2 text-xs text-emerald-300">Official account evidence checked</span>}
                    {settlement.reviewedAt && <span className="ml-2 text-xs text-slate-500">{new Date(settlement.reviewedAt).toLocaleString()}</span>}
                  </p>
                )}
              </article>
            ))}
            {pagination.pages > 1 && (
              <div className="flex items-center justify-between rounded-xl bg-[#1C2541] p-3 text-sm">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPagination((current) => ({ ...current, page: current.page - 1 }))}
                  className="rounded-lg border border-slate-600 px-3 py-2 font-semibold disabled:opacity-50"
                >
                  Previous
                </button>
                <span>Page {pagination.page} of {pagination.pages} · {pagination.total} settlements</span>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.pages}
                  onClick={() => setPagination((current) => ({ ...current, page: current.page + 1 }))}
                  className="rounded-lg border border-slate-600 px-3 py-2 font-semibold disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </section>
        ) : (
          <p className="rounded-2xl bg-[#1C2541] p-6 text-sm text-slate-400">No agent settlements have been submitted.</p>
        )}
      </main>
    </>
  );
}
