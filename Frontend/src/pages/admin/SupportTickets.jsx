import { useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { ExternalLink, LifeBuoy, Send } from "lucide-react";

const statusActions = [
  ["open", "Reopen"],
  ["in-progress", "In progress"],
  ["resolved", "Resolve"],
];

export default function SupportTickets() {
  const [tickets, setTickets] = useState([]);
  const [replies, setReplies] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    API.get("/admin/support/tickets")
      .then(({ data }) => { if (active) setTickets(data); })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load support tickets.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const updateStatus = async (ticket, status) => {
    setSavingId(ticket._id);
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/admin/support/tickets/${ticket._id}`, { status });
      setTickets((current) => current.map((item) => item._id === ticket._id ? data.ticket : item));
      setNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to update ticket status.");
    } finally {
      setSavingId("");
    }
  };

  const sendReply = async (ticket) => {
    const reply = (replies[ticket._id] || "").trim();
    if (!reply) return;
    setSavingId(ticket._id);
    setError("");
    setNotice("");
    try {
      const { data } = await API.post(`/admin/support/tickets/${ticket._id}/reply`, { reply });
      setTickets((current) => current.map((item) => item._id === ticket._id ? data.ticket : item));
      setReplies((current) => ({ ...current, [ticket._id]: "" }));
      setNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to send reply.");
    } finally {
      setSavingId("");
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen space-y-5 bg-[#f2f8f4] px-4 py-8 text-slate-900 md:px-8">
        <header>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">Admin / Customer care</p>
          <h1 className="mt-2 flex items-center gap-2 text-3xl font-extrabold"><LifeBuoy className="h-7 w-7" /> Support tickets</h1>
          <p className="mt-2 text-sm text-slate-600">Review customer requests, open linked Telegram usernames for manual contact, and track ticket status. Telegram messages are not synced to tickets.</p>
        </header>
        {(error || notice) && <p role={error ? "alert" : "status"} className={`rounded-xl p-4 text-sm ${error ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-900"}`}>{error || notice}</p>}
        {loading ? <p className="rounded-2xl bg-white p-5 text-slate-500">Loading support tickets…</p> : (
          <section className="space-y-4">
            {tickets.map((ticket) => (
              <article key={ticket._id} className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold">{ticket.subject}</h2>
                    <p className="text-xs text-slate-500">
                      {ticket.userId?.name || "Customer"} · {ticket.userId?.phone || "No phone"} · {new Date(ticket.createdAt).toLocaleString()}
                    </p>
                    {ticket.userId?.telegramUsername ? (
                      <a
                        href={`https://t.me/${encodeURIComponent(ticket.userId.telegramUsername.replace(/^@/, ""))}`}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-sky-800 underline"
                      >
                        Open customer on Telegram (@{ticket.userId.telegramUsername.replace(/^@/, "")}) <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <p className="mt-1 text-xs text-slate-500">Customer has not linked a Telegram username.</p>
                    )}
                    {ticket.orderId && (
                      <p className="mt-1 text-xs font-semibold text-amber-800">
                        Related order: {ticket.orderId.orderId}
                        {ticket.orderId.items?.length ? ` · ${ticket.orderId.items.map((item) => item.name).join(", ")}` : ""}
                      </p>
                    )}
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{ticket.status}</span>
                </div>
                <p className="whitespace-pre-line rounded-xl bg-slate-50 p-4 text-sm text-slate-700">{ticket.message}</p>
                {ticket.adminReply && (
                  <p className="whitespace-pre-line rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-950">
                    <strong>Previous reply:</strong> {ticket.adminReply}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {statusActions.map(([status, label]) => (
                    <button key={status} type="button" disabled={savingId === ticket._id} onClick={() => updateStatus(ticket, status)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">{label}</button>
                  ))}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <textarea maxLength={4000} rows={2} value={replies[ticket._id] || ""} onChange={(event) => setReplies((current) => ({ ...current, [ticket._id]: event.target.value }))} placeholder="Write an in-app reply…" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  <button type="button" disabled={savingId === ticket._id || !(replies[ticket._id] || "").trim()} onClick={() => sendReply(ticket)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 font-bold text-white disabled:opacity-50"><Send className="h-4 w-4" /> Send in-app reply</button>
                </div>
              </article>
            ))}
            {!tickets.length && <p className="rounded-2xl bg-white p-5 text-sm text-slate-500">No support tickets have been submitted.</p>}
          </section>
        )}
      </main>
    </>
  );
}
