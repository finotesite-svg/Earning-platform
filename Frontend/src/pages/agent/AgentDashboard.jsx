import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import Navbar from "../../components/Navbar";
import { useAuth } from "../../context/useAuth";
import API from "../../services/api";

const receiptTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

function readReceipt(event, onRead, onError) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  if (!receiptTypes.includes(file.type) || file.size > 1024 * 1024) {
    onError("Choose a PNG, JPG, WebP, or PDF file no larger than 1 MB.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => onRead(String(reader.result || ""));
  reader.onerror = () => onError("Unable to read the selected file.");
  reader.readAsDataURL(file);
}

export default function AgentDashboard() {
  const { user } = useAuth();
  const isSupportAgent = user?.role === "support_agent";
  const [tickets, setTickets] = useState([]);
  const [deposits, setDeposits] = useState([]);
  const [depositPagination, setDepositPagination] = useState({ page: 1, limit: 50, total: 0, pages: 1 });
  const [settlements, setSettlements] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [collectionAccount, setCollectionAccount] = useState(null);
  const [agentCapacity, setAgentCapacity] = useState(null);
  const [accountForm, setAccountForm] = useState({ method: "bank", accountNumber: "", accountName: "" });
  const [ticketReplies, setTicketReplies] = useState({});
  const [collectionForms, setCollectionForms] = useState({});
  const [selectedDepositIds, setSelectedDepositIds] = useState([]);
  const [settlementForm, setSettlementForm] = useState({ transferReference: "", transferEvidence: "" });
  const [payoutForms, setPayoutForms] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      if (isSupportAgent) {
        const [ticketResponse, depositResponse, settlementResponse, accountResponse, capacityResponse] = await Promise.all([
          API.get("/agent/support/tickets"),
          API.get(`/agent/deposits?page=${depositPagination.page}&limit=${depositPagination.limit}`),
          API.get("/agent/settlements"),
          API.get("/agent/collection-account"),
          API.get("/agent/capacity"),
        ]);
        setTickets(ticketResponse.data || []);
        setDeposits(depositResponse.data.deposits || []);
        setDepositPagination(depositResponse.data.pagination || {
          page: 1,
          limit: 50,
          total: 0,
          pages: 1,
        });
        setSettlements(settlementResponse.data || []);
        const account = accountResponse.data;
        setCollectionAccount(account);
        const capacity = capacityResponse.data;
        const oldestDueAtMs = capacity.oldestDueAt
          ? new Date(capacity.oldestDueAt).getTime()
          : null;
        setAgentCapacity({
          ...capacity,
          oldestTimeLeftMs: oldestDueAtMs === null ? null : oldestDueAtMs - Date.now(),
        });
        if (account) {
          setAccountForm({
            method: account.method || "bank",
            accountNumber: account.accountNumber || "",
            accountName: account.accountName || "",
          });
        }
      } else {
        const { data } = await API.get("/agent/withdrawals");
        setWithdrawals(data || []);
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load your assigned work.");
    } finally {
      setLoading(false);
    }
  }, [depositPagination.limit, depositPagination.page, isSupportAgent]);

  useEffect(() => {
    load();
  }, [load]);

  const selectedDeposits = useMemo(
    () => deposits.filter((deposit) => selectedDepositIds.includes(deposit._id) && deposit.collectionStatus === "Collected"),
    [deposits, selectedDepositIds],
  );
  const settlementTotal = selectedDeposits.reduce((sum, deposit) => sum + Number(deposit.amount || 0), 0);
  const profile = agentCapacity?.profile || {};
  const holdingLimitMinor = Number(profile.maxUnsettledAmountMinor || 0);
  const reservedMinor = Number(profile.pendingAmountMinor || 0);
  const unsettledMinor = Number(profile.unsettledAmountMinor || 0);
  const heldMinor = reservedMinor + unsettledMinor;
  const holdingPercent = holdingLimitMinor > 0
    ? Math.min(100, Math.round(heldMinor / holdingLimitMinor * 100))
    : 0;
  const oldestDueAt = agentCapacity?.oldestDueAt
    ? new Date(agentCapacity.oldestDueAt)
    : null;
  const timeLeftMs = agentCapacity?.oldestTimeLeftMs ?? null;
  const oldestTimeLeft = timeLeftMs === null
    ? "No unsettled collection deadlines"
    : timeLeftMs <= 0
      ? "Overdue"
      : `${Math.floor(timeLeftMs / 3_600_000)}h ${Math.floor((timeLeftMs % 3_600_000) / 60_000)}m`;

  const saveCollectionAccount = async (event) => {
    event.preventDefault();
    setSavingId("account");
    setError("");
    setNotice("");
    try {
      const { data } = await API.put("/agent/collection-account", accountForm);
      setCollectionAccount(data.collectionAccount);
      setNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to submit your collection account.");
    } finally {
      setSavingId("");
    }
  };

  const replyToTicket = async (ticket) => {
    const reply = (ticketReplies[ticket._id] || "").trim();
    if (!reply) return;
    setSavingId(ticket._id);
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/agent/support/tickets/${ticket._id}/reply`, { reply });
      setTickets((current) => current.map((item) => item._id === ticket._id ? data.ticket : item));
      setTicketReplies((current) => ({ ...current, [ticket._id]: "" }));
      setNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to send the support reply.");
    } finally {
      setSavingId("");
    }
  };

  const updateTicketStatus = async (ticket, status) => {
    setSavingId(ticket._id);
    setError("");
    try {
      const { data } = await API.patch(`/agent/support/tickets/${ticket._id}/status`, { status });
      setTickets((current) => current.map((item) => item._id === ticket._id ? data.ticket : item));
      setNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to update ticket status.");
    } finally {
      setSavingId("");
    }
  };

  const recordCollection = async (event, deposit) => {
    event.preventDefault();
    const form = collectionForms[deposit._id] || {};
    setSavingId(deposit._id);
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/agent/deposits/${deposit._id}/collect`, {
        amount: form.amount,
        reference: form.reference,
        evidence: form.evidence,
      });
      setNotice(data.message);
      setCollectionForms((current) => ({ ...current, [deposit._id]: {} }));
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to record the collection.");
    } finally {
      setSavingId("");
    }
  };

  const submitSettlement = async (event) => {
    event.preventDefault();
    setSavingId("settlement");
    setError("");
    setNotice("");
    try {
      const { data } = await API.post("/agent/settlements", {
        depositIds: selectedDepositIds,
        ...settlementForm,
      });
      setNotice(data.message);
      setSelectedDepositIds([]);
      setSettlementForm({ transferReference: "", transferEvidence: "" });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to submit the settlement.");
    } finally {
      setSavingId("");
    }
  };

  const submitPayout = async (event, withdrawal) => {
    event.preventDefault();
    const form = payoutForms[withdrawal._id] || {};
    setSavingId(withdrawal._id);
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/agent/withdrawals/${withdrawal._id}/payout`, {
        paymentReference: form.paymentReference,
        payoutEvidence: form.payoutEvidence,
      });
      setNotice(data.message);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to submit payout evidence.");
    } finally {
      setSavingId("");
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen space-y-6 bg-[#f2f8f4] px-4 py-8 text-slate-900 md:ml-64 md:px-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">Staff management</p>
            <h1 className="mt-2 text-3xl font-extrabold">{isSupportAgent ? "Support & collections" : "Assigned payouts"}</h1>
            <p className="mt-2 text-sm text-slate-600">
              {isSupportAgent
                ? "Work only on customers and deposit orders assigned to you. Finance admins verify settlements before any wallet credit."
                : "Submit transfer evidence for assigned withdrawals. An admin must independently verify each payout."}
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => { setLoading(true); load(); }}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-900 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" /> Refresh work
          </button>
        </header>
        {(error || notice) && (
          <p role={error ? "alert" : "status"} className={`rounded-xl p-4 text-sm ${error ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-900"}`}>
            {error || notice}
          </p>
        )}

        {loading ? (
          <p className="rounded-2xl bg-white p-5 text-slate-500">Loading assigned work…</p>
        ) : isSupportAgent ? (
          <>
            <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold">Collection holding limit</h2>
                <span className="text-sm font-semibold capitalize text-slate-600">{profile.status || "limited"} · {profile.trustLevel || "new"}</span>
              </div>
              <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={holdingPercent} aria-valuemin={0} aria-valuemax={100} aria-label="Agent holding capacity">
                <div className={`h-full rounded-full ${holdingPercent >= 90 ? "bg-rose-500" : "bg-emerald-600"}`} style={{ width: `${holdingPercent}%` }} />
              </div>
              <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
                <span>Reserved: {(reservedMinor / 100).toFixed(2)} ETB</span>
                <span>Unsettled: {(unsettledMinor / 100).toFixed(2)} ETB</span>
                <span>Limit: {(holdingLimitMinor / 100).toFixed(2)} ETB</span>
              </div>
              <p className="mt-3 text-sm text-slate-600">
                Oldest collection: {oldestDueAt
                  ? `${oldestDueAt.toLocaleString()} · ${oldestTimeLeft === "Overdue" ? oldestTimeLeft : `${oldestTimeLeft} remaining`}`
                  : oldestTimeLeft}
              </p>
            </section>
            <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold">Approved collection account</h2>
                  <p className="mt-1 text-sm text-slate-500">Customers can use this account only after an admin approves it.</p>
                  {collectionAccount?.status && (
                    <p className="mt-2 text-sm font-semibold">Current status: {collectionAccount.status}</p>
                  )}
                  {collectionAccount?.reviewNote && <p className="mt-1 text-xs text-slate-500">Review note: {collectionAccount.reviewNote}</p>}
                </div>
              </div>
              <form onSubmit={saveCollectionAccount} className="mt-4 grid gap-3 md:grid-cols-[180px_1fr_1fr_auto]">
                <label className="text-xs font-semibold text-slate-600">
                  Method
                  <select value={accountForm.method} onChange={(event) => setAccountForm((current) => ({ ...current, method: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                    <option value="bank">Bank</option>
                    <option value="telebirr">Telebirr</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Account / phone
                  <input required maxLength={64} value={accountForm.accountNumber} onChange={(event) => setAccountForm((current) => ({ ...current, accountNumber: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Account owner
                  <input required maxLength={120} value={accountForm.accountName} onChange={(event) => setAccountForm((current) => ({ ...current, accountName: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                </label>
                <button type="submit" disabled={savingId === "account"} className="self-end rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                  {savingId === "account" ? "Submitting…" : "Submit for approval"}
                </button>
              </form>
            </section>

            <section className="space-y-4">
              <h2 className="text-xl font-bold">Assigned support tickets ({tickets.length})</h2>
              {tickets.map((ticket) => (
                <article key={ticket._id} className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold">{ticket.subject}</h3>
                      <p className="text-xs text-slate-500">{ticket.userId?.name} · {ticket.userId?.phone} · {new Date(ticket.createdAt).toLocaleString()}</p>
                      {ticket.userId?.telegramUsername && <p className="mt-1 text-xs text-sky-800">Verified Telegram: @{ticket.userId.telegramUsername}</p>}
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{ticket.status}</span>
                  </div>
                  <p className="whitespace-pre-line rounded-xl bg-slate-50 p-4 text-sm text-slate-700">{ticket.message}</p>
                  {ticket.orderId?.orderId && <p className="text-xs font-semibold text-amber-800">Related order: {ticket.orderId.orderId}</p>}
                  {ticket.adminReply && <p className="whitespace-pre-line rounded-xl bg-emerald-50 p-3 text-sm text-emerald-950">Latest reply: {ticket.adminReply}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={savingId === ticket._id} onClick={() => updateTicketStatus(ticket, "in-progress")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">In progress</button>
                    <button type="button" disabled={savingId === ticket._id} onClick={() => updateTicketStatus(ticket, "resolved")} className="rounded-lg border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800">Resolve</button>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <textarea rows={2} maxLength={4000} value={ticketReplies[ticket._id] || ""} onChange={(event) => setTicketReplies((current) => ({ ...current, [ticket._id]: event.target.value }))} placeholder="Reply to this customer…" className="min-w-0 flex-1 rounded-lg border border-slate-200 p-3 text-sm" />
                    <button type="button" disabled={savingId === ticket._id || !(ticketReplies[ticket._id] || "").trim()} onClick={() => replyToTicket(ticket)} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Send reply</button>
                  </div>
                </article>
              ))}
              {!tickets.length && <p className="rounded-2xl bg-white p-5 text-sm text-slate-500">No support tickets are assigned to you.</p>}
            </section>

            <section className="space-y-4">
              <h2 className="text-xl font-bold">Assigned deposit collections ({depositPagination.total})</h2>
              {deposits.map((deposit) => {
                const form = collectionForms[deposit._id] || {};
                return (
                  <article key={deposit._id} className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap justify-between gap-3">
                      <div>
                        <h3 className="font-bold">{deposit.userId?.name} · {deposit.userId?.phone}</h3>
                        <p className="font-mono text-xs text-slate-500">{deposit.orderId}</p>
                        <p className="mt-1 text-xs text-slate-600">Customer transfer reference: {deposit.reference}</p>
                        <p className="text-xs text-slate-600">Collection: {deposit.collectionStatus}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-extrabold text-emerald-800">{Number(deposit.amount).toFixed(2)} ETB</p>
                        <a className="text-xs text-emerald-800 underline" href={`${API.defaults.baseURL}/agent/deposits/${deposit._id}/evidence/payment`} target="_blank" rel="noreferrer">Open customer receipt</a>
                      </div>
                    </div>
                    {deposit.collectionStatus === "Awaiting Collection" ? (
                      <form onSubmit={(event) => recordCollection(event, deposit)} className="grid gap-3 border-t border-slate-100 pt-4 md:grid-cols-2">
                        <label className="text-xs font-semibold text-slate-600">
                          Amount received (ETB)
                          <input required type="number" min="0.01" step="0.01" value={form.amount ?? deposit.amount} onChange={(event) => setCollectionForms((current) => ({ ...current, [deposit._id]: { ...current[deposit._id], amount: event.target.value } }))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                        </label>
                        <label className="text-xs font-semibold text-slate-600">
                          Collection transfer reference
                          <input required maxLength={120} value={form.reference || ""} onChange={(event) => setCollectionForms((current) => ({ ...current, [deposit._id]: { ...current[deposit._id], reference: event.target.value } }))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                        </label>
                        <label className="text-xs font-semibold text-slate-600">
                          Agent receipt evidence (image or PDF, up to 1 MB)
                          <input required type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => readReceipt(event, (evidence) => setCollectionForms((current) => ({ ...current, [deposit._id]: { ...current[deposit._id], evidence } })), setError)} className="mt-1 block w-full text-sm" />
                        </label>
                        <button type="submit" disabled={savingId === deposit._id || !form.evidence} className="self-end rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                          {savingId === deposit._id ? "Recording…" : "Record received payment"}
                        </button>
                      </form>
                    ) : (
                      <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                        Collected reference: {deposit.collectionReference || "—"} · {deposit.settlementId?.status || "Not yet settled"}
                        <a className="ml-2 underline" href={`${API.defaults.baseURL}/agent/deposits/${deposit._id}/evidence/collection`} target="_blank" rel="noreferrer">Open agent evidence</a>
                      </p>
                    )}
                  </article>
                );
              })}
              {!deposits.length && <p className="rounded-2xl bg-white p-5 text-sm text-slate-500">No deposit orders are assigned to you.</p>}
              {depositPagination.pages > 1 && (
                <div className="flex items-center justify-between rounded-xl bg-white p-3 text-sm">
                  <button
                    type="button"
                    disabled={depositPagination.page <= 1 || loading}
                    onClick={() => {
                      setSelectedDepositIds([]);
                      setDepositPagination((current) => ({ ...current, page: current.page - 1 }));
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-2 font-semibold disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <span>Page {depositPagination.page} of {depositPagination.pages}</span>
                  <button
                    type="button"
                    disabled={depositPagination.page >= depositPagination.pages || loading}
                    onClick={() => {
                      setSelectedDepositIds([]);
                      setDepositPagination((current) => ({ ...current, page: current.page + 1 }));
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-2 font-semibold disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              )}
            </section>

            <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
              <h2 className="text-xl font-bold">Submit settlement to official account</h2>
              <p className="text-sm text-slate-600">Select only payments already recorded as collected. The backend totals them and prevents duplicate settlement.</p>
              <div className="space-y-2">
                {deposits.filter((deposit) => deposit.collectionStatus === "Collected").map((deposit) => (
                  <label key={deposit._id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 text-sm">
                    <span className="flex items-center gap-2">
                      <input type="checkbox" checked={selectedDepositIds.includes(deposit._id)} onChange={(event) => setSelectedDepositIds((current) => event.target.checked ? [...current, deposit._id] : current.filter((id) => id !== deposit._id))} />
                      {deposit.orderId} · {deposit.userId?.name || "Customer"}
                    </span>
                    <strong>{Number(deposit.amount).toFixed(2)} ETB</strong>
                  </label>
                ))}
                {!deposits.some((deposit) => deposit.collectionStatus === "Collected") && <p className="text-sm text-slate-500">No collected orders are ready for settlement.</p>}
              </div>
              <form onSubmit={submitSettlement} className="grid gap-3 md:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">
                  Official-account transfer reference
                  <input required maxLength={120} value={settlementForm.transferReference} onChange={(event) => setSettlementForm((current) => ({ ...current, transferReference: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Settlement transfer evidence (image or PDF, up to 1 MB)
                  <input required type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => readReceipt(event, (transferEvidence) => setSettlementForm((current) => ({ ...current, transferEvidence })), setError)} className="mt-1 block w-full text-sm" />
                </label>
                <p className="self-center text-sm font-bold text-slate-700">Selected total: {settlementTotal.toFixed(2)} ETB</p>
                <button type="submit" disabled={savingId === "settlement" || !selectedDeposits.length || !settlementForm.transferEvidence} className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                  {savingId === "settlement" ? "Submitting…" : "Submit settlement"}
                </button>
              </form>
              {settlements.length > 0 && (
                <div className="border-t border-slate-100 pt-4">
                  <h3 className="font-bold">Settlement history</h3>
                  {settlements.map((settlement) => (
                    <p key={settlement._id} className="mt-2 text-sm text-slate-600">
                      {Number(settlement.amount).toFixed(2)} ETB · {settlement.transferReference} · {settlement.status}
                      {settlement.verificationNote ? ` · ${settlement.verificationNote}` : ""}
                    </p>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : (
          <section className="space-y-4">
            <h2 className="text-xl font-bold">Assigned withdrawal orders ({withdrawals.length})</h2>
            {withdrawals.map((withdrawal) => {
              const form = payoutForms[withdrawal._id] || {};
              return (
                <article key={withdrawal._id} className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap justify-between gap-3">
                    <div>
                      <h3 className="font-bold">{withdrawal.userId?.name} · {withdrawal.userId?.phone}</h3>
                      <p className="text-sm text-slate-600">{withdrawal.paymentMethod} · {withdrawal.accountName} · {withdrawal.accountNumber}</p>
                      {withdrawal.riskFlags?.length > 0 && <p className="mt-1 text-xs font-semibold text-amber-800">Risk flags: {withdrawal.riskFlags.join(", ")}</p>}
                    </div>
                    <p className="text-right text-lg font-extrabold text-emerald-800">
                      {Number(withdrawal.amount).toFixed(2)} ETB payout
                      <span className="block text-xs font-normal text-slate-500">Fee: {Number(withdrawal.feeAmount || 0).toFixed(2)} ETB</span>
                    </p>
                  </div>
                  {withdrawal.status === "Processing" ? (
                    <form onSubmit={(event) => submitPayout(event, withdrawal)} className="grid gap-3 border-t border-slate-100 pt-4 md:grid-cols-2">
                      <label className="text-xs font-semibold text-slate-600">
                        Actual transfer reference
                        <input required maxLength={120} value={form.paymentReference || ""} onChange={(event) => setPayoutForms((current) => ({ ...current, [withdrawal._id]: { ...current[withdrawal._id], paymentReference: event.target.value } }))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                      </label>
                      <label className="text-xs font-semibold text-slate-600">
                        Payout evidence (image or PDF, up to 1 MB)
                        <input required type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => readReceipt(event, (payoutEvidence) => setPayoutForms((current) => ({ ...current, [withdrawal._id]: { ...current[withdrawal._id], payoutEvidence } })), setError)} className="mt-1 block w-full text-sm" />
                      </label>
                      <p className="self-center text-xs text-slate-500">Submitting evidence does not complete the payout; an admin must verify it.</p>
                      <button type="submit" disabled={savingId === withdrawal._id || !form.payoutEvidence} className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                        {savingId === withdrawal._id ? "Submitting…" : "Submit payout evidence"}
                      </button>
                    </form>
                  ) : (
                    <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Payment evidence submitted; awaiting an independent admin review.</p>
                  )}
                </article>
              );
            })}
            {!withdrawals.length && <p className="rounded-2xl bg-white p-5 text-sm text-slate-500">No payouts are currently assigned to you.</p>}
          </section>
        )}
      </main>
    </>
  );
}
