import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import {
  LifeBuoy,
  Bell,
  Send,
  CheckCircle2,
  Loader2,
  Clock,
  ExternalLink,
  RefreshCw,
} from "lucide-react";

export default function Support() {
  const [activeTab, setActiveTab] = useState("notifications");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const [notifications, setNotifications] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [telegramStatus, setTelegramStatus] = useState(null);
  const [telegramLink, setTelegramLink] = useState("");
  const [telegramLoading, setTelegramLoading] = useState(false);
  const [supportCategories, setSupportCategories] = useState([]);
  const [ticketCategory, setTicketCategory] = useState("General");

  useEffect(() => {
    Promise.all([
      API.get("/support/notifications"),
      API.get("/support/tickets"),
      API.get("/support/telegram/status"),
      API.get("/support/config"),
    ])
      .then(([notificationResponse, ticketResponse, telegramResponse, configResponse]) => {
        setNotifications(notificationResponse.data);
        setTickets(ticketResponse.data);
        setTelegramStatus(telegramResponse.data);
        const categories = configResponse.data.categories || [];
        setSupportCategories(categories);
        if (categories.length) setTicketCategory(categories[0].name);
      })
      .catch((err) =>
        setError(
          err.response?.data?.message || "Unable to load support information.",
        ),
      );
  }, []);

  const createTelegramLink = async () => {
    setTelegramLoading(true);
    setError("");
    setSuccess("");
    try {
      const { data } = await API.post("/support/telegram/link");
      setTelegramLink(data.linkUrl);
      setSuccess("Secure Telegram link created. Open the bot link before it expires.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to create the Telegram link.");
    } finally {
      setTelegramLoading(false);
    }
  };

  const refreshTelegramStatus = async () => {
    setTelegramLoading(true);
    setError("");
    try {
      const { data } = await API.get("/support/telegram/status");
      setTelegramStatus(data);
      if (data.telegram.connected) {
        setTelegramLink("");
        setSuccess("Telegram account connected.");
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to refresh Telegram status.");
    } finally {
      setTelegramLoading(false);
    }
  };

  const unlinkTelegram = async () => {
    setTelegramLoading(true);
    setError("");
    try {
      await API.get("/auth/csrf");
      const { data } = await API.post("/support/telegram/unlink");
      setSuccess(data.message);
      setTelegramLink("");
      await refreshTelegramStatus();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to disconnect Telegram.");
    } finally {
      setTelegramLoading(false);
    }
  };

  const handleMarkAsRead = async (item) => {
    if (item.isRead) return;
    try {
      const { data } = await API.patch(
        `/support/notifications/${item._id || item.id}/read`,
      );
      setNotifications((current) =>
        current.map((notification) =>
          (notification._id || notification.id) === (item._id || item.id)
            ? data
            : notification,
        ),
      );
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update notification.");
    }
  };

  const handleSendTicket = async (e) => {
    e.preventDefault();
    if (!subject || !message) return;

    setLoading(true);
    setError("");
    try {
      const { data } = await API.post("/support/tickets", {
        subject,
        message,
        category: ticketCategory,
      });
      setTickets((current) => [data.ticket, ...current]);
      setSuccess(
        "Support ticket submitted successfully. Our team will contact you soon.",
      );
      setSubject("");
      setMessage("");
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to submit support ticket.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B132B] text-slate-100">
      <Navbar />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {error && (
          <div
            className="bg-red-500/10 border border-red-500/50 text-red-400 p-4 rounded-xl text-sm"
            role="alert"
          >
            {error}
          </div>
        )}
        <div className="flex bg-[#1C2541] p-1.5 rounded-2xl border border-slate-700/50 max-w-xs shadow-lg">
          <button
            onClick={() => setActiveTab("notifications")}
            className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition flex items-center justify-center cursor-pointer ${
              activeTab === "notifications"
                ? "bg-[#00A86B] text-white shadow-md"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Bell className="w-4 h-4 mr-2" />
            Notifications
          </button>
          <button
            onClick={() => setActiveTab("support")}
            className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition flex items-center justify-center cursor-pointer ${
              activeTab === "support"
                ? "bg-[#00A86B] text-white shadow-md"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <LifeBuoy className="w-4 h-4 mr-2" />
            Support
          </button>
        </div>

        {activeTab === "notifications" ? (
          <div className="space-y-4">
            <h1 className="text-xl font-bold text-white flex items-center">
              <Bell className="w-5 h-5 text-[#00A86B] mr-2" />
              Platform Notifications
            </h1>

            <div className="space-y-3">
              {notifications.map((item) => (
                <div
                  key={item._id || item.id}
                  onClick={() => handleMarkAsRead(item)}
                  className={`p-5 rounded-2xl border transition cursor-pointer ${
                    item.isRead
                      ? "bg-[#1C2541]/50 border-slate-800 text-slate-400"
                      : "bg-[#1C2541] border-slate-700/60 text-slate-100 shadow-md"
                  }`}
                >
                  <div className="flex justify-between items-start mb-1">
                    <div className="flex items-center space-x-2">
                      <h2 className="font-bold text-white">{item.title}</h2>
                      {!item.isRead && (
                        <span className="w-2 h-2 rounded-full bg-[#00A86B]"></span>
                      )}
                    </div>
                    <span className="text-xs text-slate-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-sm">{item.message}</p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            <section className="space-y-4 rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6 shadow-xl md:p-8">
              <div>
                <h2 className="text-xl font-bold text-white">Telegram support</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Connect your Telegram account so your assigned support agent can contact you directly. Manual Telegram conversations are not synced to platform tickets; connecting Telegram does not verify your account.
                </p>
              </div>
              {telegramStatus?.telegram?.connected ? (
                <div className="rounded-xl bg-emerald-500/10 p-4 text-sm text-emerald-200">
                  <p>
                    Connected{telegramStatus.telegram.username ? ` as @${telegramStatus.telegram.username}` : ""}
                    {telegramStatus.telegram.verified
                      ? ` · verified ${new Date(telegramStatus.telegram.verifiedAt).toLocaleString()}`
                      : " · not verified"}
                  </p>
                  {telegramStatus.telegram.username ? (
                    <a
                      href={`https://t.me/${encodeURIComponent(telegramStatus.telegram.username.replace(/^@/, ""))}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1 font-semibold underline"
                    >
                      Open your Telegram profile <ExternalLink className="h-4 w-4" />
                    </a>
                  ) : (
                    <p className="mt-2 text-xs text-amber-200">Set a public Telegram @username, then relink, so your support agent can find you.</p>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-3">
                  <button type="button" onClick={createTelegramLink} disabled={telegramLoading || !telegramStatus?.configured} className="rounded-xl bg-[#00A86B] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                    {telegramLoading ? "Please wait…" : "Connect Telegram"}
                  </button>
                  <button type="button" onClick={refreshTelegramStatus} disabled={telegramLoading} className="inline-flex items-center gap-2 rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-semibold text-slate-200 disabled:opacity-50">
                    <RefreshCw className="h-4 w-4" /> Check connection
                  </button>
                </div>
              )}
              {telegramStatus?.telegram?.connected && (
                <button type="button" onClick={unlinkTelegram} disabled={telegramLoading} className="rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-semibold text-slate-200 disabled:opacity-50">
                  Disconnect Telegram
                </button>
              )}
              <p className="text-sm text-slate-400">
                Account verification is optional. <Link to="/verify" className="font-semibold text-[#00A86B] underline">Verify with Telegram</Link>
              </p>
              {telegramLink && (
                <a href={telegramLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-sky-500/10 px-4 py-3 text-sm font-bold text-sky-200 underline">
                  Open official Telegram bot <ExternalLink className="h-4 w-4" />
                </a>
              )}
              {telegramStatus && !telegramStatus.configured && (
                <p className="text-sm text-amber-300">Telegram linking is not configured yet. Ask an administrator to configure the bot token and webhook secret.</p>
              )}
              {telegramStatus?.agent ? (
                <div className="rounded-xl bg-[#0B132B] p-4 text-sm">
                  <p className="font-bold text-white">Assigned support agent: {telegramStatus.agent.name}</p>
                  <p className="mt-1 text-slate-400">{telegramStatus.agent.phone}</p>
                  {telegramStatus.agent.telegramUsername ? (
                    <a
                      href={`https://t.me/${encodeURIComponent(telegramStatus.agent.telegramUsername.replace(/^@/, ""))}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1 font-semibold text-sky-300 underline"
                    >
                      Message @{telegramStatus.agent.telegramUsername.replace(/^@/, "")} on Telegram <ExternalLink className="h-4 w-4" />
                    </a>
                  ) : (
                    <p className="mt-2 text-xs text-slate-400">This agent has not linked a public Telegram username yet.</p>
                  )}
                  {telegramStatus.agent.collectionAccount && (
                    <p className="mt-2 text-emerald-200">
                      Approved collection account: {telegramStatus.agent.collectionAccount.method} · {telegramStatus.agent.collectionAccount.accountName} · {telegramStatus.agent.collectionAccount.accountNumber}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-400">No support agent has been assigned to your account yet.</p>
              )}
            </section>

            <div className="bg-[#1C2541] rounded-2xl p-6 md:p-8 border border-slate-700/50 space-y-6 shadow-xl">
              <div className="space-y-1">
                <h1 className="text-xl font-bold text-white flex items-center">
                  <LifeBuoy className="w-5 h-5 text-[#00A86B] mr-2" />
                  Customer Support
                </h1>
                <p className="text-sm text-slate-400">
                  Having trouble? Send us a message and our support team will
                  assist you.
                </p>
              </div>

              {success && (
                <div className="bg-emerald-500/10 border border-emerald-500/50 text-emerald-400 p-4 rounded-xl text-sm flex items-center">
                  <CheckCircle2 className="w-5 h-5 mr-2 shrink-0" />
                  {success}
                </div>
              )}

              <form onSubmit={handleSendTicket} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">
                    Subject
                  </label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Payout delay issue or task approval"
                    className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white placeholder-slate-600 focus:outline-none focus:border-[#00A86B]"
                  />
                </div>
                {supportCategories.length > 0 && (
                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2">
                      Category
                    </label>
                    <select
                      value={ticketCategory}
                      onChange={(event) => setTicketCategory(event.target.value)}
                      className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white"
                    >
                      {supportCategories.map((category) => (
                        <option key={category.name} value={category.name}>{category.name}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">
                    Message
                  </label>
                  <textarea
                    rows="4"
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Describe your issue or question in detail..."
                    className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white placeholder-slate-600 focus:outline-none focus:border-[#00A86B]"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={loading}
                    className="bg-[#00A86B] hover:bg-[#00915c] text-white font-bold px-6 py-3.5 rounded-xl transition flex items-center shadow-lg shadow-[#00A86B]/20 cursor-pointer"
                  >
                    {loading ? (
                      <Loader2 className="animate-spin h-5 w-5 mr-2" />
                    ) : (
                      <Send className="w-4 h-4 mr-2" />
                    )}
                    Submit
                  </button>
                </div>
              </form>
            </div>

            <div className="bg-[#1C2541] rounded-2xl p-6 md:p-8 border border-slate-700/50 space-y-4 shadow-xl">
              <h2 className="text-lg font-bold text-white">
                Your Submitted Support Tickets
              </h2>

              <div className="space-y-3">
                {tickets.map((t) => (
                  <div
                    key={t._id || t.id}
                    className="bg-[#0B132B] p-4 rounded-xl border border-slate-700/50 flex flex-col md:flex-row justify-between items-start md:items-center gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-white">
                          {t.subject}
                        </span>
                        <span className="text-xs text-slate-500">
                          ({new Date(t.createdAt).toLocaleDateString()})
                        </span>
                      </div>
                      <p className="text-sm text-slate-400">{t.message}</p>
                      {t.orderId?.orderId && <p className="text-xs font-semibold text-amber-300">Related store order: {t.orderId.orderId}</p>}
                      {t.adminReply && <p className="mt-2 whitespace-pre-line rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-200">Support reply: {t.adminReply}</p>}
                    </div>
                    <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center shrink-0">
                      <Clock className="w-3 h-3 mr-1" /> {t.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
