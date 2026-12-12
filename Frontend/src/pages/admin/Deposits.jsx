import { useCallback, useEffect, useState } from "react";
import API from "../../services/api";
import Navbar from "../../components/Navbar";

export default function Deposits({ embedded = false } = {}) {
  const [deposits, setDeposits] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 1 });
  const [verificationNotes, setVerificationNotes] = useState({});
  const [secondReviewNotes, setSecondReviewNotes] = useState({});
  const [feeReversalReasons, setFeeReversalReasons] = useState({});
  const [evidenceChecks, setEvidenceChecks] = useState({});
  const [savingSecondReviewId, setSavingSecondReviewId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await API.get(
        `/admin/deposits?page=${pagination.page}&limit=${pagination.limit}`,
      );
      setDeposits(data.deposits || []);
      setPagination(data.pagination || { page: 1, limit: 20, total: 0, pages: 1 });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load payments.");
    }
  }, [pagination.limit, pagination.page]);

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

  const secondReview = async (deposit) => {
    const note = (secondReviewNotes[deposit._id] || "").trim();
    if (note.length < 5) {
      setError("Enter a second-review note of at least five characters.");
      return;
    }
    setError("");
    setNotice("");
    setSavingSecondReviewId(deposit._id);
    try {
      await API.patch(`/admin/deposits/${deposit._id}/second-review`, { note });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to complete second review.");
    } finally {
      setSavingSecondReviewId("");
    }
  };

  const reverseAgentFee = async (deposit) => {
    const reason = (feeReversalReasons[deposit._id] || "").trim();
    if (reason.length < 5) {
      setError("Enter a fee-reversal reason of at least five characters.");
      return;
    }
    setError("");
    setSavingSecondReviewId(deposit._id);
    try {
      const { data } = await API.patch(`/admin/deposits/${deposit._id}/fee-reversal`, { reason });
      setNotice(data.message);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to reverse the agent fee.");
    } finally {
      setSavingSecondReviewId("");
    }
  };

  return (
    <>
      {!embedded && <Navbar />}
      <main className={embedded
        ? "space-y-6 rounded-2xl bg-[#0B132B] p-4 text-slate-100 md:p-6"
        : "min-h-screen space-y-6 bg-[#0B132B] p-6 text-slate-100 md:p-8"}>
        <header>
          <h1 className="text-2xl font-bold text-white">Recharge approvals</h1>
          <p className="mt-1 text-sm text-slate-400">
            Verify the actual transfer evidence and record what you checked before crediting a wallet.
          </p>
        </header>
        {(error || notice) && (
          <p role={error ? "alert" : "status"} className={`rounded-xl p-4 ${error ? "bg-red-500/10 text-red-300" : "bg-emerald-500/10 text-emerald-300"}`}>
            {error || notice}
          </p>
        )}
        <section className="overflow-x-auto rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6">
          <table className="w-full min-w-[1100px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700 text-xs uppercase text-slate-400">
                <th className="p-3">Customer and order ID</th>
                <th className="p-3">Recharge details</th>
                <th className="p-3">Payment evidence</th>
                <th className="p-3">Bonus and fees</th>
                <th className="p-3">Payment status and wait time</th>
                <th className="p-3">Review notes</th>
                <th className="p-3">Review actions</th>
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
                      {deposit.hasCollectionEvidence && (
                        <a href={`${API.defaults.baseURL}/admin/deposits/${deposit._id}/evidence/collection`} target="_blank" rel="noreferrer" className="mt-1 block text-xs text-emerald-300 underline">
                          Open agent collection evidence
                        </a>
                      )}
                    </td>
                    <td className="p-3">
                      {deposit.hasPaymentEvidence ? (
                        <a
                          href={`${API.defaults.baseURL}/admin/deposits/${deposit._id}/evidence/payment`}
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
                      {deposit.agentFeeMinor !== undefined && (
                        <span className="mt-1 block text-xs text-sky-300">
                          Agent fee {(deposit.agentFeeMinor / 100).toFixed(2)} ETB
                          {deposit.agentFeeReversedAt ? " · reversed" : ""}
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      {deposit.status}
                      {deposit.status === "Pending" && (
                        <span className={`mt-1 block text-xs ${ageHours >= 24 ? "text-rose-300" : "text-amber-300"}`}>
                          Waiting {ageHours}h
                        </span>
                      )}
                      {deposit.adminCollectionReviewRequired && (
                        <span className="mt-2 block rounded bg-amber-500/10 p-2 text-xs text-amber-200">
                          Admin reconciliation required
                          {deposit.adminCollectionReviewReason && (
                            <span className="mt-1 block">{deposit.adminCollectionReviewReason}</span>
                          )}
                        </span>
                      )}
                      {deposit.statementMatchStatus && (
                        <span className={`mt-2 block text-xs ${deposit.statementMatchStatus === "matched" ? "text-emerald-300" : "text-amber-300"}`}>
                          Statement {deposit.statementMatchStatus}
                        </span>
                      )}
                      {deposit.secondReviewRequired && (
                        <span className={`mt-2 block rounded p-2 text-xs ${deposit.secondReviewAt ? "bg-emerald-500/10 text-emerald-200" : "bg-amber-500/10 text-amber-200"}`}>
                          {deposit.secondReviewAt ? "Second review complete" : "Additional independent review required"}
                          {deposit.secondReviewNote && <span className="mt-1 block">{deposit.secondReviewNote}</span>}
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
                      {deposit.secondReviewRequired && !deposit.secondReviewAt && (
                        <textarea
                          value={secondReviewNotes[deposit._id] || ""}
                          maxLength={500}
                          onChange={(event) => setSecondReviewNotes((current) => ({
                            ...current,
                            [deposit._id]: event.target.value,
                          }))}
                          placeholder="Independent second-review note"
                          className="mt-2 min-h-16 w-56 rounded-lg border border-slate-700 bg-[#0B132B] p-2 text-xs text-white placeholder-slate-500"
                        />
                      )}
                      {deposit.agentFeeMinor > 0 && !deposit.agentFeeReversedAt && (
                        <textarea
                          value={feeReversalReasons[deposit._id] || ""}
                          maxLength={500}
                          onChange={(event) => setFeeReversalReasons((current) => ({
                            ...current,
                            [deposit._id]: event.target.value,
                          }))}
                          placeholder="Reason to claw back agent fee"
                          className="mt-2 min-h-16 w-56 rounded-lg border border-slate-700 bg-[#0B132B] p-2 text-xs text-white placeholder-slate-500"
                        />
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
                      {deposit.status === "Approved" &&
                        deposit.secondReviewRequired &&
                        !deposit.secondReviewAt && (
                          <button
                            type="button"
                            onClick={() => secondReview(deposit)}
                            disabled={savingSecondReviewId === deposit._id}
                            className="rounded-lg bg-amber-500/20 px-3 py-2 text-xs text-amber-200 disabled:opacity-50"
                          >
                            {savingSecondReviewId === deposit._id ? "Saving…" : "Complete second review"}
                          </button>
                        )}
                      {deposit.status === "Approved" &&
                        deposit.collectionStatus === "Settled" &&
                        deposit.agentFeeMinor > 0 &&
                        !deposit.agentFeeReversedAt && (
                          <button
                            type="button"
                            onClick={() => reverseAgentFee(deposit)}
                            disabled={savingSecondReviewId === deposit._id}
                            className="mt-2 rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300 disabled:opacity-50"
                          >
                            Claw back agent fee
                          </button>
                        )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!deposits.length && <p className="p-8 text-center text-slate-400">No recharge payments found.</p>}
          {pagination.pages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-700 p-3 text-sm">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPagination((current) => ({ ...current, page: current.page - 1 }))}
                className="rounded-lg border border-slate-600 px-3 py-2 font-semibold disabled:opacity-50"
              >
                Previous
              </button>
              <span>Page {pagination.page} of {pagination.pages} · {pagination.total} payments</span>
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
      </main>
    </>
  );
}
