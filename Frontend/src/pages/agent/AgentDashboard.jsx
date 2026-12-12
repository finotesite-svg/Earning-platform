import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import Navbar from "../../components/Navbar";
import { useAuth } from "../../context/useAuth";
import API from "../../services/api";

const receiptTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

function readReceipt(event, onRead, onError) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!receiptTypes.includes(file.type) || file.size > 1024 * 1024) {
    event.target.value = "";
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
  const [telegramStatus, setTelegramStatus] = useState(null);
  const [telegramLink, setTelegramLink] = useState("");
  const [agentCapacity, setAgentCapacity] = useState(null);
  const [accountForm, setAccountForm] = useState({ method: "bank", accountNumber: "", accountName: "" });
  const [ticketReplies, setTicketReplies] = useState({});
  const [cannedReplies, setCannedReplies] = useState([]);
  const [collectionForms, setCollectionForms] = useState({});
  const [selectedDepositIds, setSelectedDepositIds] = useState([]);
  const [settlementForm, setSettlementForm] = useState({ transferReference: "", transferEvidence: "" });
  const [payoutForms, setPayoutForms] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [telegramLoading, setTelegramLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      if (isSupportAgent) {
        const [ticketResponse, depositResponse, settlementResponse, accountResponse, capacityResponse, supportConfigResponse, telegramResponse] = await Promise.all([
          API.get("/agent/support/tickets"),
          API.get(`/agent/deposits?page=${depositPagination.page}&limit=${depositPagination.limit}`),
          API.get("/agent/settlements"),
          API.get("/agent/collection-account"),
          API.get("/agent/capacity"),
          API.get("/support/config"),
          API.get("/support/telegram/status"),
        ]);
        setTickets(ticketResponse.data || []);
        setCannedReplies(supportConfigResponse.data.cannedReplies || []);
        setTelegramStatus(telegramResponse.data);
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

  const createSupportTelegramLink = async () => {
    setTelegramLoading(true);
    setError("");
    setNotice("");
    try {
      const { data } = await API.post("/support/telegram/link");
      setTelegramLink(data.linkUrl);
      setNotice("Open the bot link and press Start to connect your Telegram account.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to create a Telegram link.");
    } finally {
      setTelegramLoading(false);
    }
  };

  const refreshSupportTelegram = async () => {
    setTelegramLoading(true);
    setError("");
    setNotice("");
    try {
      const { data } = await API.get("/support/telegram/status");
      setTelegramStatus(data);
      setTelegramLink("");
      setNotice(data.telegram.connected
        ? "Telegram account connection refreshed."
        : "Telegram is not connected yet. Open the bot link and try again.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to refresh Telegram status.");
    } finally {
      setTelegramLoading(false);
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
    const amount = Number(form.amount ?? deposit.amount);
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      Math.abs(amount - Number(amount.toFixed(2))) > 0.000001
    ) {
      setError("Enter a valid amount received, with no more than two decimal places.");
      return;
    }
    if (!form.evidence) {
      setError("Choose agent receipt evidence before recording the collection.");
      return;
    }
    const formElement = event.currentTarget;
    setSavingId(deposit._id);
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/agent/deposits/${deposit._id}/collect`, {
        amount,
        reference: form.reference,
        evidence: form.evidence,
      });
      setNotice(data.message);
      formElement.querySelector('input[type="file"]').value = "";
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
    if (!selectedDeposits.length || !settlementForm.transferReference.trim() || !settlementForm.transferEvidence) {
      setError("Select collected orders and provide the transfer reference and evidence.");
      return;
    }
    const formElement = event.currentTarget;
    setSavingId("settlement");
    setError("");
    setNotice("");
    try {
      const { data } = await API.post("/agent/settlements", {
        depositIds: selectedDepositIds,
        ...settlementForm,
      });
      setNotice(data.message);
      formElement.querySelector('input[type="file"]').value = "";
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
    if (!form.paymentReference?.trim() || !form.payoutEvidence) {
      setError("Enter the actual transfer reference and choose payout evidence.");
      return;
    }
    const formElement = event.currentTarget;
    setSavingId(withdrawal._id);
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/agent/withdrawals/${withdrawal._id}/payout`, {
        paymentReference: form.paymentReference,
        payoutEvidence: form.payoutEvidence,
      });
      setNotice(data.message);
      formElement.querySelector('input[type="file"]').value = "";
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
      <main className="min-h-screen space-y-6 bg-[#f2f8f4] px-4 py-8 text-slate-900 md:px-8">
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
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold">Collection holding limit</h2>
                <span className="text-sm font-semibold capitalize text-slate-600">{profile.status || "limited"} · {profile.trustLevel || "new"}</span>
              </div>
              <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={holdingPercent} aria-valuemin={0} aria-valuemax={100} aria-label="Agent holding capacity">
                <div className={`h-full rounded-full ${holdingPercent >= 90 ? "bg-rose-500" : "bg-emerald-600"}`} style={{ width: `${holdingPercent}%` }} />
              </div>
              <div className="overflow-x-auto rounded-xl bg-white shadow-sm">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="p-3">Capacity metric</th>
                      <th className="p-3">Current value</th>
                      <th className="p-3">Activity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <th scope="row" className="p-3 font-medium">Reserved / unsettled / limit</th>
                      <td className="p-3">{(reservedMinor / 100).toFixed(2)} / {(unsettledMinor / 100).toFixed(2)} / {(holdingLimitMinor / 100).toFixed(2)} ETB</td>
                      <td className="p-3">Today: {agentCapacity?.todayCollections || 0} collections</td>
                    </tr>
                    <tr>
                      <th scope="row" className="p-3 font-medium">Oldest collection</th>
                      <td className="p-3">{oldestDueAt ? oldestDueAt.toLocaleString() : "—"}</td>
                      <td className="p-3">{oldestTimeLeft}</td>
                    </tr>
                    <tr>
                      <th scope="row" className="p-3 font-medium">Pending settlements</th>
                      <td className="p-3">{agentCapacity?.pendingVerifications || 0}</td>
                      <td className="p-3">Fees earned: {((agentCapacity?.feesEarnedMinor || 0) / 100).toFixed(2)} ETB</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
            <section className="space-y-3">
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
              <form onSubmit={saveCollectionAccount}>
                <div className="overflow-x-auto rounded-xl bg-white shadow-sm">
                  <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <th className="p-3">Method</th>
                        <th className="p-3">Account / phone</th>
                        <th className="p-3">Account owner</th>
                        <th className="p-3">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="p-3">
                          <select aria-label="Collection account method" value={accountForm.method} onChange={(event) => setAccountForm((current) => ({ ...current, method: event.target.value }))} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                            <option value="bank">Bank</option>
                            <option value="telebirr">Telebirr</option>
                          </select>
                        </td>
                        <td className="p-3">
                          <input aria-label="Account or phone" required maxLength={64} value={accountForm.accountNumber} onChange={(event) => setAccountForm((current) => ({ ...current, accountNumber: event.target.value }))} className="w-full rounded-lg border border-slate-200 px-3 py-2" />
                        </td>
                        <td className="p-3">
                          <input aria-label="Account owner" required maxLength={120} value={accountForm.accountName} onChange={(event) => setAccountForm((current) => ({ ...current, accountName: event.target.value }))} className="w-full rounded-lg border border-slate-200 px-3 py-2" />
                        </td>
                        <td className="p-3">
                          <button type="submit" disabled={savingId === "account"} className="whitespace-nowrap rounded-lg bg-emerald-800 px-4 py-2.5 font-bold text-white disabled:opacity-50">
                            {savingId === "account" ? "Submitting…" : "Submit for approval"}
                          </button>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </form>
            </section>

            <section className="space-y-3">
              <div>
                <h2 className="text-lg font-bold">Telegram contact</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Link your public Telegram username so assigned customers can contact you directly. Telegram messages are not synced to support tickets.
                </p>
              </div>
              <div className="overflow-x-auto rounded-xl bg-white shadow-sm">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="p-3">Connection status</th>
                      <th className="p-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="p-3">
                        {telegramStatus?.telegram?.connected
                          ? `Connected${telegramStatus.telegram.username ? ` as @${telegramStatus.telegram.username}` : " · set a public Telegram username and relink to be contactable"}`
                          : "Not connected"}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={telegramLoading || !telegramStatus?.configured}
                            onClick={createSupportTelegramLink}
                            className="rounded-lg bg-emerald-800 px-3 py-2 font-bold text-white disabled:opacity-50"
                          >
                            {telegramStatus?.configured
                              ? telegramStatus?.telegram?.connected ? "Relink Telegram" : "Link Telegram"
                              : "Bot not configured"}
                          </button>
                          <button
                            type="button"
                            disabled={telegramLoading}
                            onClick={refreshSupportTelegram}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 font-semibold text-slate-700 disabled:opacity-50"
                          >
                            <RefreshCw className="h-4 w-4" /> Check connection
                          </button>
                          {telegramStatus?.telegram?.username && (
                            <a
                              href={`https://t.me/${encodeURIComponent(telegramStatus.telegram.username.replace(/^@/, ""))}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Open my Telegram <ExternalLink className="h-4 w-4" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {telegramLink && (
                <a href={telegramLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-sky-800 underline">
                  Open the official bot to link your account <ExternalLink className="h-4 w-4" />
                </a>
              )}
              {telegramStatus && !telegramStatus.configured && (
                <p className="text-xs text-amber-800">Ask a platform administrator to configure the Telegram bot before linking is enabled.</p>
              )}
            </section>

            <section className="space-y-4">
              <h2 className="text-xl font-bold">Assigned support tickets ({tickets.length})</h2>
              {tickets.length ? (
                <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
                  <table className="w-full min-w-[1120px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <th className="p-3">Ticket / customer</th>
                        <th className="p-3">Request</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">Reply</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tickets.map((ticket) => (
                        <tr key={ticket._id} className="align-top">
                          <td className="w-56 p-3">
                            <p className="font-bold">{ticket.subject}</p>
                            <p className="mt-1 text-xs text-slate-500">{ticket.userId?.name} · {ticket.userId?.phone}</p>
                            <p className="mt-1 text-xs text-slate-500">{new Date(ticket.createdAt).toLocaleString()}</p>
                            {ticket.userId?.telegramUsername ? (
                              <a
                                href={`https://t.me/${encodeURIComponent(ticket.userId.telegramUsername.replace(/^@/, ""))}`}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-sky-800 underline"
                              >
                                Open Telegram (@{ticket.userId.telegramUsername.replace(/^@/, "")}) <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <p className="mt-2 text-xs text-slate-500">No Telegram username linked.</p>
                            )}
                          </td>
                          <td className="w-[30rem] p-3">
                            <p className="whitespace-pre-line rounded-lg bg-slate-50 p-3 text-slate-700">{ticket.message}</p>
                            {ticket.orderId?.orderId && <p className="mt-2 text-xs font-semibold text-amber-800">Related order: {ticket.orderId.orderId}</p>}
                            {ticket.adminReply && <p className="mt-2 whitespace-pre-line rounded-lg bg-emerald-50 p-3 text-emerald-950">Latest reply: {ticket.adminReply}</p>}
                          </td>
                          <td className="w-44 p-3">
                            <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{ticket.status}</span>
                            <div className="mt-3 flex flex-col gap-2">
                              <button type="button" disabled={savingId === ticket._id} onClick={() => updateTicketStatus(ticket, "in-progress")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold disabled:opacity-50">In progress</button>
                              <button type="button" disabled={savingId === ticket._id} onClick={() => updateTicketStatus(ticket, "resolved")} className="rounded-lg border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800 disabled:opacity-50">Resolve</button>
                            </div>
                          </td>
                          <td className="w-[22rem] p-3">
                            <textarea rows={3} maxLength={4000} value={ticketReplies[ticket._id] || ""} onChange={(event) => setTicketReplies((current) => ({ ...current, [ticket._id]: event.target.value }))} placeholder="Write an in-app reply…" className="w-full rounded-lg border border-slate-200 p-3 text-sm" />
                            {cannedReplies.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-2">
                                {cannedReplies.map((reply) => (
                                  <button
                                    type="button"
                                    key={`${reply.title}-${reply.message}`}
                                    onClick={() => setTicketReplies((current) => ({
                                      ...current,
                                      [ticket._id]: reply.message,
                                    }))}
                                    className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-700"
                                  >
                                    Use: {reply.title}
                                  </button>
                                ))}
                              </div>
                            )}
                            <button type="button" disabled={savingId === ticket._id || !(ticketReplies[ticket._id] || "").trim()} onClick={() => replyToTicket(ticket)} className="mt-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Send in-app reply</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="rounded-2xl bg-white p-5 text-sm text-slate-500">No support tickets are assigned to you.</p>
              )}
            </section>

            <section className="space-y-4">
              <h2 className="text-xl font-bold">Assigned deposit collections ({depositPagination.total})</h2>
              {deposits.length ? (
                <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
                  <table className="w-full min-w-[1120px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <th className="p-3">Customer / order</th>
                        <th className="p-3">Payment reference / status</th>
                        <th className="p-3">Amount / receipt</th>
                        <th className="p-3">Collection action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {deposits.map((deposit) => {
                        const form = collectionForms[deposit._id] || {};
                        const receivedAmount = Number(form.amount ?? deposit.amount);
                        const canRecordCollection = Boolean(
                          form.evidence &&
                          form.reference?.trim() &&
                          Number.isFinite(receivedAmount) &&
                          receivedAmount > 0,
                        );
                        return (
                          <tr key={deposit._id} className="align-top">
                            <td className="w-56 p-3">
                              <p className="font-bold">{deposit.userId?.name}</p>
                              <p className="text-xs text-slate-500">{deposit.userId?.phone}</p>
                              <p className="mt-2 break-all font-mono text-xs text-slate-500">{deposit.orderId}</p>
                            </td>
                            <td className="w-56 p-3">
                              <p className="break-all text-xs text-slate-600">Customer reference: {deposit.reference}</p>
                              <p className="mt-2 text-xs font-semibold text-slate-700">{deposit.collectionStatus}</p>
                            </td>
                            <td className="w-44 p-3">
                              <p className="font-extrabold text-emerald-800">{Number(deposit.amount).toFixed(2)} ETB</p>
                              <a className="mt-2 inline-block text-xs font-semibold text-emerald-800 underline" href={`${API.defaults.baseURL}/agent/deposits/${deposit._id}/evidence/payment`} target="_blank" rel="noreferrer">Open customer receipt</a>
                            </td>
                            <td className="min-w-[30rem] p-3">
                              {deposit.collectionStatus === "Awaiting Collection" ? (
                                <form onSubmit={(event) => recordCollection(event, deposit)} className="grid grid-cols-2 gap-3">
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
                                    <input
                                      required
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp,application/pdf"
                                      onChange={(event) => {
                                        setCollectionForms((current) => ({
                                          ...current,
                                          [deposit._id]: { ...current[deposit._id], evidence: "" },
                                        }));
                                        readReceipt(
                                          event,
                                          (evidence) => setCollectionForms((current) => ({
                                            ...current,
                                            [deposit._id]: { ...current[deposit._id], evidence },
                                          })),
                                          setError,
                                        );
                                      }}
                                      className="mt-1 block w-full text-sm"
                                    />
                                  </label>
                                  <p className="self-end text-xs text-amber-800">
                                    {!form.reference?.trim()
                                      ? "Enter the transfer reference."
                                      : !form.evidence
                                        ? "Choose a receipt to enable submission."
                                        : "Ready to record the collection."}
                                  </p>
                                  <button type="submit" disabled={savingId === deposit._id || !canRecordCollection} className="self-end rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                                    {savingId === deposit._id ? "Recording…" : "Record received payment"}
                                  </button>
                                </form>
                              ) : (
                                <div className="text-xs text-slate-700">
                                  <p>Collected reference: {deposit.collectionReference || "—"}</p>
                                  <p className="mt-1">Settlement: {deposit.settlementId?.status || "Not yet settled"}</p>
                                  <a className="mt-2 inline-block font-semibold text-emerald-800 underline" href={`${API.defaults.baseURL}/agent/deposits/${deposit._id}/evidence/collection`} target="_blank" rel="noreferrer">Open agent evidence</a>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="rounded-2xl bg-white p-5 text-sm text-slate-500">No deposit orders are assigned to you.</p>
              )}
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

            <section className="space-y-4">
              <h2 className="text-xl font-bold">Submit settlement to official account</h2>
              <p className="text-sm text-slate-600">Select only payments already recorded as collected. The backend totals them and prevents duplicate settlement.</p>
              <div className="overflow-x-auto rounded-xl border border-slate-100">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="p-3">Select</th>
                      <th className="p-3">Order</th>
                      <th className="p-3">Customer</th>
                      <th className="p-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {deposits.filter((deposit) => deposit.collectionStatus === "Collected").map((deposit) => (
                      <tr key={deposit._id}>
                        <td className="p-3">
                          <input aria-label={`Select order ${deposit.orderId}`} type="checkbox" checked={selectedDepositIds.includes(deposit._id)} onChange={(event) => setSelectedDepositIds((current) => event.target.checked ? [...current, deposit._id] : current.filter((id) => id !== deposit._id))} />
                        </td>
                        <td className="p-3 font-mono text-xs">{deposit.orderId}</td>
                        <td className="p-3">{deposit.userId?.name || "Customer"}</td>
                        <td className="p-3 text-right font-semibold">{Number(deposit.amount).toFixed(2)} ETB</td>
                      </tr>
                    ))}
                    {!deposits.some((deposit) => deposit.collectionStatus === "Collected") && (
                      <tr>
                        <td colSpan={4} className="p-3 text-sm text-slate-500">No collected orders are ready for settlement.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <form onSubmit={submitSettlement} className="grid gap-3 md:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">
                  Official-account transfer reference
                  <input required maxLength={120} value={settlementForm.transferReference} onChange={(event) => setSettlementForm((current) => ({ ...current, transferReference: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Settlement transfer evidence (image or PDF, up to 1 MB)
                  <input
                    required
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(event) => {
                      setSettlementForm((current) => ({ ...current, transferEvidence: "" }));
                      readReceipt(
                        event,
                        (transferEvidence) => setSettlementForm((current) => ({ ...current, transferEvidence })),
                        setError,
                      );
                    }}
                    className="mt-1 block w-full text-sm"
                  />
                </label>
                <p className="self-center text-sm font-bold text-slate-700">Selected total: {settlementTotal.toFixed(2)} ETB</p>
                <p className="self-center text-xs text-amber-800">
                  {!selectedDeposits.length
                    ? "Select at least one collected order above."
                    : !settlementForm.transferReference.trim()
                      ? "Enter the official-account transfer reference."
                      : !settlementForm.transferEvidence
                        ? "Choose transfer evidence."
                        : "Ready to submit settlement."}
                </p>
                <button type="submit" disabled={savingId === "settlement" || !selectedDeposits.length || !settlementForm.transferReference.trim() || !settlementForm.transferEvidence} className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                  {savingId === "settlement" ? "Submitting…" : "Submit settlement"}
                </button>
              </form>
              {settlements.length > 0 && (
                <div className="overflow-x-auto border-t border-slate-100 pt-4">
                  <h3 className="font-bold">Settlement history</h3>
                  <table className="mt-2 w-full min-w-[640px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                        <th className="p-2">Amount</th>
                        <th className="p-2">Transfer reference</th>
                        <th className="p-2">Status</th>
                        <th className="p-2">Review note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {settlements.map((settlement) => (
                        <tr key={settlement._id}>
                          <td className="p-2 font-semibold">{Number(settlement.amount).toFixed(2)} ETB</td>
                          <td className="p-2 break-all">{settlement.transferReference}</td>
                          <td className="p-2">{settlement.status}</td>
                          <td className="p-2">{settlement.verificationNote || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        ) : (
          <section className="space-y-4">
            <h2 className="text-xl font-bold">Assigned withdrawal orders ({withdrawals.length})</h2>
            {withdrawals.length ? (
              <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
                <table className="w-full min-w-[1120px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="p-3">Customer / payout</th>
                      <th className="p-3">Destination / risk</th>
                      <th className="p-3">Transfer evidence / status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {withdrawals.map((withdrawal) => {
                      const form = payoutForms[withdrawal._id] || {};
                      return (
                        <tr key={withdrawal._id} className="align-top">
                          <td className="w-56 p-3">
                            <p className="font-bold">{withdrawal.userId?.name}</p>
                            <p className="text-xs text-slate-500">{withdrawal.userId?.phone}</p>
                            <p className="mt-2 font-semibold text-emerald-800">{Number(withdrawal.amount).toFixed(2)} ETB payout</p>
                            <p className="text-xs text-slate-500">Fee: {Number(withdrawal.feeAmount || 0).toFixed(2)} ETB</p>
                          </td>
                          <td className="w-64 p-3">
                            <p>{withdrawal.paymentMethod}</p>
                            <p className="break-all text-xs text-slate-600">{withdrawal.accountName} · {withdrawal.accountNumber}</p>
                            {withdrawal.riskFlags?.length > 0 && <p className="mt-2 text-xs font-semibold text-amber-800">Risk flags: {withdrawal.riskFlags.join(", ")}</p>}
                          </td>
                          <td className="min-w-[34rem] p-3">
                            {withdrawal.status === "Processing" ? (
                              <form onSubmit={(event) => submitPayout(event, withdrawal)} className="grid grid-cols-2 gap-3">
                                <label className="text-xs font-semibold text-slate-600">
                                  Actual transfer reference
                                  <input required maxLength={120} value={form.paymentReference || ""} onChange={(event) => setPayoutForms((current) => ({ ...current, [withdrawal._id]: { ...current[withdrawal._id], paymentReference: event.target.value } }))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                                </label>
                                <label className="text-xs font-semibold text-slate-600">
                                  Payout evidence (image or PDF, up to 1 MB)
                                  <input
                                    required
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,application/pdf"
                                    onChange={(event) => {
                                      setPayoutForms((current) => ({
                                        ...current,
                                        [withdrawal._id]: { ...current[withdrawal._id], payoutEvidence: "" },
                                      }));
                                      readReceipt(
                                        event,
                                        (payoutEvidence) => setPayoutForms((current) => ({
                                          ...current,
                                          [withdrawal._id]: { ...current[withdrawal._id], payoutEvidence },
                                        })),
                                        setError,
                                      );
                                    }}
                                    className="mt-1 block w-full text-sm"
                                  />
                                </label>
                                <p className="self-center text-xs text-amber-800">
                                  {!form.paymentReference?.trim()
                                    ? "Enter the actual transfer reference."
                                    : !form.payoutEvidence
                                      ? "Choose payout evidence."
                                      : "Ready to submit; an admin must verify the transfer."}
                                </p>
                                <button type="submit" disabled={savingId === withdrawal._id || !form.paymentReference?.trim() || !form.payoutEvidence} className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                                  {savingId === withdrawal._id ? "Submitting…" : "Submit payout evidence"}
                                </button>
                              </form>
                            ) : (
                              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Payment evidence submitted; awaiting an independent admin review.</p>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="rounded-2xl bg-white p-5 text-sm text-slate-500">No payouts are currently assigned to you.</p>
            )}
          </section>
        )}
      </main>
    </>
  );
}
