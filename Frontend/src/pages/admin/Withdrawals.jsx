import { useEffect, useState } from "react";
import API from "../../services/api";
import Navbar from "../../components/Navbar";
import {
  TrendingUp,
  CreditCard,
  Clock,
  AlertTriangle,
  X,
} from "lucide-react";

export default function Withdrawals({ embedded = false } = {}) {
  const [requests, setRequests] = useState([]);
  const [financeOperators, setFinanceOperators] = useState([]);
  const [operatorSelections, setOperatorSelections] = useState({});
  const [error, setError] = useState("");
  const [completionRequest, setCompletionRequest] = useState(null);
  const [verificationNote, setVerificationNote] = useState("");
  const [evidenceChecked, setEvidenceChecked] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const loadRequests = async () => {
      try {
        const response = await API.get("/admin/withdrawals");
        setRequests(response.data);
        const { data } = await API.get("/admin/agents");
        setFinanceOperators(data.financeOperators || []);
      } catch (err) {
        setError(err.response?.data?.message || "Unable to load withdrawals.");
      }
    };

    loadRequests();
  }, []);

  const handleUpdateStatus = async (id, status, extra = {}) => {
    setError("");
    try {
      const response = await API.patch(`/admin/withdrawals/${id}`, {
        status,
        ...extra,
      });
      const updated = response.data.withdrawal || response.data;
      setRequests((currentRequests) =>
        currentRequests.map((request) =>
          (request._id || request.id) === id
            ? { ...request, ...updated }
            : request,
        ),
      );
      return true;
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update withdrawal.");
      return false;
    }
  };

  const completePayout = async (event) => {
    event.preventDefault();
    if (!completionRequest || !verificationNote.trim() || !evidenceChecked) return;
    setSaving(true);
    const updated = await handleUpdateStatus(completionRequest._id || completionRequest.id, "Completed", {
      verificationNote: verificationNote.trim(),
      evidenceChecked,
    });
    if (updated) {
      setCompletionRequest(null);
      setVerificationNote("");
      setEvidenceChecked(false);
    }
    setSaving(false);
  };

  const rejectFailedPayout = async () => {
    if (!completionRequest || !verificationNote.trim() || !evidenceChecked) return;
    setSaving(true);
    const updated = await handleUpdateStatus(
      completionRequest._id || completionRequest.id,
      "Rejected",
      { verificationNote: verificationNote.trim(), evidenceChecked },
    );
    if (updated) {
      setCompletionRequest(null);
      setVerificationNote("");
      setEvidenceChecked(false);
    }
    setSaving(false);
  };

  const assignOperator = async (item) => {
    const payoutOperatorId = operatorSelections[item._id || item.id];
    if (!payoutOperatorId) {
      setError("Choose a finance operator before starting the payout.");
      return;
    }
    await handleUpdateStatus(item._id || item.id, "Processing", { payoutOperatorId });
  };

  const openPayoutReview = async (item) => {
    setError("");
    try {
      const { data } = await API.get(`/admin/withdrawals/${item._id || item.id}/payout-evidence`);
      setCompletionRequest({ ...item, ...data });
      setVerificationNote("");
      setEvidenceChecked(false);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load payout evidence.");
    }
  };

  return (
    <>
      {!embedded && <Navbar />}
      <main className={embedded
        ? "space-y-6 rounded-2xl bg-[#0B132B] p-4 text-slate-100 md:p-6"
        : "min-h-screen space-y-8 bg-[#0B132B] p-6 text-slate-100 md:p-8"}>
      {/* Header Banner */}
      <div className="bg-[#1C2541] rounded-2xl p-6 border border-slate-700/50 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center">
            <TrendingUp className="w-6 h-6 text-[#00A86B] mr-2" />
            Withdrawal Requests
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Review user payout requests and update their transfer statuses.
          </p>
        </div>
      </div>

      {/* Withdrawals Table Card */}
      <div className="bg-[#1C2541] rounded-2xl p-6 border border-slate-700/50 space-y-6">
        <h2 className="text-lg font-bold text-white flex items-center">
          <Clock className="w-5 h-5 text-[#00A86B] mr-2" />
          All Payout Requests ({requests.length})
        </h2>

        {error && (
          <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded-xl text-sm">
            {error}
          </div>
        )}

        {requests.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-700/60 text-slate-400 text-xs uppercase tracking-wider">
                  <th className="py-3 px-4 font-semibold">Customer</th>
                  <th className="py-3 px-4 font-semibold">Payout amount</th>
                  <th className="py-3 px-4 font-semibold">Fee and total deducted</th>
                  <th className="py-3 px-4 font-semibold">Payment method and destination</th>
                  <th className="py-3 px-4 font-semibold">Account owner</th>
                  <th className="py-3 px-4 font-semibold">Payout status</th>
                  <th className="py-3 px-4 font-semibold">Risk flags</th>
                  <th className="py-3 px-4 font-semibold">Request date</th>
                  <th className="py-3 px-4 font-semibold text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40 text-sm">
                {requests.map((item) => (
                  <tr
                    key={item._id || item.id}
                    className="hover:bg-slate-800/30 transition"
                  >
                    <td className="py-4 px-4 font-semibold text-white">
                      {item.userId?.name || "User"}
                      <span className="block text-xs text-slate-400 font-mono">
                        {item.userId?.phone}
                      </span>
                    </td>
                    <td className="py-4 px-4 font-bold text-[#00A86B]">
                      {Number(item.amount).toFixed(2)} ETB
                      <span className="block text-xs font-normal text-slate-400">payout</span>
                    </td>
                    <td className="py-4 px-4 text-slate-300">
                      <span>{Number(item.feeAmount || 0).toFixed(2)} ETB fee</span>
                      <span className="block text-xs text-slate-400">
                        {(Number(item.amount) + Number(item.feeAmount || 0)).toFixed(2)} ETB deducted
                      </span>
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex items-center text-slate-300">
                        <CreditCard className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
                        {item.paymentMethod}
                      </div>
                      <span className="text-xs text-slate-400 font-mono">
                        {item.accountNumber}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-slate-300">
                      {item.accountName || "—"}
                    </td>
                    <td className="py-4 px-4">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                          item.status === "Completed"
                            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                            : item.status === "Rejected"
                              ? "bg-red-500/10 text-red-400 border border-red-500/20"
                              : item.status === "Awaiting Verification"
                                ? "bg-sky-500/10 text-sky-300 border border-sky-500/20"
                              : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-xs text-amber-300">
                      {item.riskFlags?.length ? item.riskFlags.join(", ") : "—"}
                    </td>
                    <td className="py-4 px-4 text-slate-400 text-xs">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </td>
                    <td className="min-w-[220px] py-4 px-4 text-right">
                      {(item.status === "Pending" || item.status === "Processing") && !item.payoutSubmittedAt && (
                        <div className="space-y-2">
                          <select
                            value={operatorSelections[item._id || item.id] ?? item.payoutOperatorId?._id ?? ""}
                            onChange={(event) => setOperatorSelections((current) => ({ ...current, [item._id || item.id]: event.target.value }))}
                            aria-label={`Payout operator for ${item.userId?.name || "withdrawal"}`}
                            className="w-full rounded-lg border border-slate-600 bg-[#0B132B] px-2 py-2 text-xs text-white"
                          >
                            <option value="">Select finance operator</option>
                            {financeOperators.map((operator) => (
                              <option key={operator._id} value={operator._id}>{operator.name} · {operator.phone}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => assignOperator(item)}
                            disabled={!financeOperators.length}
                            className="w-full rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-300 disabled:opacity-40"
                          >
                            {item.status === "Pending" ? "Assign & start payout" : "Assign / reassign"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(item._id || item.id, "Rejected")}
                            className="w-full rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-400"
                          >
                            Reject & refund
                          </button>
                        </div>
                      )}
                      {item.status === "Processing" && item.payoutOperatorId && !item.payoutSubmittedAt && (
                        <p className="text-xs text-slate-400">Assigned to {item.payoutOperatorId.name}. Waiting for transfer evidence.</p>
                      )}
                      {item.status === "Awaiting Verification" && (
                        <button
                          type="button"
                          onClick={() => openPayoutReview(item)}
                          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300"
                        >
                          Review payout evidence
                        </button>
                      )}
                      {item.status === "Completed" && <span className="text-xs italic text-emerald-300">Verified paid · {item.paymentReference || "Reference recorded"}</span>}
                      {item.status === "Rejected" && <span className="text-xs italic text-slate-500">Rejected and refunded</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-12 text-slate-400">
            <TrendingUp className="w-12 h-12 mx-auto mb-3 text-slate-600" />
            <p>No withdrawal requests found.</p>
          </div>
        )}
      </div>
      </main>
      {completionRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={completePayout}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-[#1C2541] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-white">Review payout evidence</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Check the operator's proof against the official account before confirming the payout.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompletionRequest(null)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"
                aria-label="Close payout form"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="rounded-xl bg-[#0B132B] p-4 text-sm">
              <p className="text-slate-300">
                Payout: <strong className="text-white">{Number(completionRequest.amount).toFixed(2)} ETB</strong>
              </p>
              <p className="mt-1 text-slate-400">
                Wallet deduction: {(Number(completionRequest.amount) + Number(completionRequest.feeAmount || 0)).toFixed(2)} ETB
                (fee {Number(completionRequest.feeAmount || 0).toFixed(2)} ETB)
              </p>
              <p className="mt-2 text-slate-300">Transfer reference: <strong className="font-mono text-white">{completionRequest.paymentReference}</strong></p>
              <p className="mt-1 text-xs text-slate-400">Submitted by {completionRequest.payoutSubmittedBy?.name || "Finance operator"} · {completionRequest.payoutSubmittedBy?.phone || ""}</p>
              {completionRequest.payoutEvidence && (
                <a href={completionRequest.payoutEvidence} target="_blank" rel="noreferrer" className="mt-3 inline-block text-emerald-300 underline">
                  Open operator payout evidence
                </a>
              )}
              {completionRequest.riskFlags?.length > 0 && (
                <p className="mt-3 flex items-center gap-2 text-amber-300">
                  <AlertTriangle className="h-4 w-4" />
                  Risk flags: {completionRequest.riskFlags.join(", ")}
                </p>
              )}
            </div>
            <label className="block text-sm text-slate-300">
              Verification note
              <textarea
                required
                maxLength={500}
                rows={3}
                value={verificationNote}
                onChange={(event) => setVerificationNote(event.target.value)}
                placeholder="Record the official account transfer status and reference checked"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0B132B] px-4 py-3 text-white"
              />
            </label>
            <label className="flex items-start gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={evidenceChecked} onChange={(event) => setEvidenceChecked(event.target.checked)} />
              I checked the evidence against the official account and confirmed the outcome.
            </label>
            {error && <p className="text-sm text-red-300">{error}</p>}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setCompletionRequest(null)}
                className="rounded-xl border border-slate-600 px-4 py-2 text-sm text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !verificationNote.trim() || !evidenceChecked}
                onClick={rejectFailedPayout}
                className="rounded-xl bg-red-500/15 px-4 py-2 text-sm font-bold text-red-300 disabled:opacity-60"
              >
                {saving ? "Saving…" : "Confirm failed & refund"}
              </button>
              <button
                type="submit"
                disabled={saving || !verificationNote.trim() || !evidenceChecked}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
              >
                {saving ? "Verifying…" : "Verify paid"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
