import { useCallback, useEffect, useState } from "react";
import API from "../../services/api";
import Navbar from "../../components/Navbar";

export default function Deposits() {
  const [deposits, setDeposits] = useState([]);
  const [verificationNotes, setVerificationNotes] = useState({});
  const [evidenceChecks, setEvidenceChecks] = useState({});
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await API.get("/admin/deposits");
      setDeposits(data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load payments.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const review = async (deposit, status) => {
    const verificationNote = verificationNotes[deposit._id]?.trim();
    const evidenceChecked = evidenceChecks[deposit._id] === true;
    if (!verificationNote) {
      setError("Enter a verification note before reviewing a payment.");
      return;
    }
    if (status === "Approved" && !evidenceChecked) {
      setError("Confirm that the transfer was checked against the provided evidence.");
      return;
    }

    setError("");
    try {
      await API.patch(`/admin/deposits/${deposit._id}`, {
        status,
        verificationNote,
        evidenceChecked,
      });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to review payment.");
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen space-y-6 bg-[#0B132B] p-6 text-slate-100 md:p-8">
        <header>
          <h1 className="text-2xl font-bold text-white">Recharge approvals</h1>
          <p className="mt-1 text-sm text-slate-400">
            Verify the actual transfer evidence and record what you checked before crediting a wallet.
          </p>
        </header>
        {error && <p role="alert" className="rounded-xl bg-red-500/10 p-4 text-red-300">{error}</p>}
        <section className="overflow-x-auto rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6">
          <table className="w-full min-w-[1100px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700 text-xs uppercase text-slate-400">
                <th className="p-3">Member / order</th>
                <th className="p-3">Payment details</th>
                <th className="p-3">Evidence</th>
                <th className="p-3">Credits</th>
                <th className="p-3">Status / age</th>
                <th className="p-3">Verification record</th>
                <th className="p-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {deposits.map((deposit) => {
                const ageHours = Math.max(
                  0,
                  Math.floor((Date.now() - new Date(deposit.createdAt).getTime()) / 3600000),
                );
                const agentCollection = Boolean(deposit.collectionAgentId);
                const settlementVerified = !agentCollection ||
                  (deposit.collectionStatus === "Settled" && deposit.settlementId?.status === "Verified");
                return (
                  <tr key={deposit._id} className="align-top">
                    <td className="p-3 text-white">
                      {deposit.userId?.name || "Member"}
                      <span className="block text-xs text-slate-400">{deposit.userId?.phone}</span>
                      <span className="mt-2 block break-all font-mono text-xs text-emerald-300">
                        {deposit.orderId || deposit._id}
                      </span>
                    </td>
                    <td className="p-3">
                      <strong>{Number(deposit.amount).toFixed(2)} ETB</strong>
                      {deposit.investmentProductName && (
                        <span className="mt-1 block text-xs font-semibold text-emerald-300">
                          Product purchase recharge: {deposit.investmentProductName}
                        </span>
                      )}
                      <span className="mt-1 block text-xs text-slate-400">
                        {deposit.paymentMethod}: {deposit.originalReference || deposit.reference}
                      </span>
                      {agentCollection && (
                        <span className="mt-2 block text-xs text-sky-300">
                          Collected by {deposit.collectionAgentId.name} · {deposit.collectionStatus}
                          {deposit.settlementId && ` · settlement ${deposit.settlementId.status}`}
                        </span>
                      )}
                      {deposit.collectionEvidence && (
                        <a href={deposit.collectionEvidence} target="_blank" rel="noreferrer" className="mt-1 block text-xs text-emerald-300 underline">
                          Open agent collection evidence
                        </a>
                      )}
                    </td>
                    <td className="p-3">
                      {deposit.paymentEvidence ? (
                        <a
                          href={deposit.paymentEvidence}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-300 underline"
                        >
                          Open uploaded proof
                        </a>
                      ) : (
                        <span className="text-xs text-amber-300">No file attached; verify externally</span>
                      )}
                    </td>
                    <td className="p-3 text-emerald-300">
                      +{Number(deposit.userBonus || 0).toFixed(2)} bonus
                      <span className="block text-xs text-slate-400">
                        +{Number(deposit.referralCommission || 0).toFixed(2)} referral
                      </span>
                    </td>
                    <td className="p-3">
                      {deposit.status}
                      {deposit.status === "Pending" && (
                        <span className={`mt-1 block text-xs ${ageHours >= 24 ? "text-rose-300" : "text-amber-300"}`}>
                          Waiting {ageHours}h
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      {deposit.status === "Pending" ? (
                        <div className="space-y-2">
                          <textarea
                            value={verificationNotes[deposit._id] || ""}
                            onChange={(event) => setVerificationNotes((current) => ({
                              ...current,
                              [deposit._id]: event.target.value,
                            }))}
                            placeholder="Record what transfer evidence you checked"
                            className="min-h-16 w-56 rounded-lg border border-slate-700 bg-[#0B132B] p-2 text-xs text-white placeholder-slate-500"
                          />
                          <label className="flex items-start gap-2 text-xs text-slate-300">
                            <input
                              type="checkbox"
                              checked={evidenceChecks[deposit._id] || false}
                              onChange={(event) => setEvidenceChecks((current) => ({
                                ...current,
                                [deposit._id]: event.target.checked,
                              }))}
                            />
                            I confirmed the transfer against the evidence/source record.
                          </label>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {deposit.verificationNote || "—"}
                          {deposit.evidenceChecked && <span className="block text-emerald-300">Evidence confirmed</span>}
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      {deposit.status === "Pending" && (
                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() => review(deposit, "Approved")}
                            disabled={!evidenceChecks[deposit._id] || !settlementVerified}
                            className="rounded-lg bg-emerald-500/20 px-3 py-2 text-emerald-300 disabled:opacity-40"
                          >
                            Approve
                          </button>
                          {agentCollection && !settlementVerified && (
                            <span className="text-xs text-amber-300">Verify agent settlement first.</span>
                          )}
                          <button
                            type="button"
                            onClick={() => review(deposit, "Rejected")}
                            disabled={agentCollection && deposit.collectionStatus !== "Awaiting Collection"}
                            className="rounded-lg bg-red-500/20 px-3 py-2 text-red-300"
                          >
                            {agentCollection && deposit.collectionStatus !== "Awaiting Collection" ? "Collection received" : "Reject"}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!deposits.length && <p className="p-8 text-center text-slate-400">No recharge payments found.</p>}
        </section>
      </main>
    </>
  );
}
