import { useCallback, useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";

export default function AgentSettlements() {
  const [settlements, setSettlements] = useState([]);
  const [notes, setNotes] = useState({});
  const [evidenceChecks, setEvidenceChecks] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await API.get("/admin/agent-settlements");
      setSettlements(data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load agent settlements.");
    } finally {
      setLoading(false);
    }
  }, []);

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

  return (
    <>
      <Navbar />
      <main className="min-h-screen space-y-6 bg-[#0B132B] p-5 text-slate-100 md:p-8">
        <header>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">Admin / Finance control</p>
          <h1 className="mt-2 text-3xl font-extrabold text-white">Agent settlements</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-400">
            Compare each agent transfer with the official account receipt. Verification only makes the deposits eligible for a separate admin wallet-credit approval.
          </p>
        </header>
        {(error || notice) && (
          <p role={error ? "alert" : "status"} className={`rounded-xl p-4 text-sm ${error ? "bg-rose-500/10 text-rose-300" : "bg-emerald-500/10 text-emerald-300"}`}>
            {error || notice}
          </p>
        )}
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
                  {settlement.transferEvidence && (
                    <a href={settlement.transferEvidence} target="_blank" rel="noreferrer" className="rounded-lg border border-emerald-500/30 px-3 py-2 text-sm font-semibold text-emerald-300 underline">
                      Open transfer evidence
                    </a>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="text-xs uppercase text-slate-400">
                      <tr><th className="py-2 pr-4">Deposit order</th><th className="py-2 pr-4">Customer</th><th className="py-2 pr-4">Agent receipt ref</th><th className="py-2 text-right">Amount</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-700/50">
                      {(settlement.depositRequestIds || []).map((deposit) => (
                        <tr key={deposit._id}>
                          <td className="py-3 pr-4 font-mono text-xs text-emerald-300">{deposit.orderId || deposit._id}</td>
                          <td className="py-3 pr-4">{deposit.userId?.name || "Customer"} · {deposit.userId?.phone || "—"}</td>
                          <td className="py-3 pr-4 font-mono text-xs">{deposit.collectionReference || "—"}</td>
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
          </section>
        ) : (
          <p className="rounded-2xl bg-[#1C2541] p-6 text-sm text-slate-400">No agent settlements have been submitted.</p>
        )}
      </main>
    </>
  );
}
