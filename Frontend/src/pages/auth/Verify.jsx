import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import API from "../../services/api";
import Navbar from "../../components/Navbar";
import { ExternalLink, Loader2, RefreshCw, ShieldCheck, Unlink } from "lucide-react";

export default function Verify() {
  const [status, setStatus] = useState(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refreshStatus = useCallback(async () => {
    try {
      const { data } = await API.get("/support/telegram/status");
      setStatus(data);
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load Telegram verification status.");
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const createLink = async () => {
    setLoading(true);
    setError("");
    setMessage("");
    try {
      await API.get("/auth/csrf");
      const { data } = await API.post("/support/telegram/verification-link");
      setLinkUrl(data.linkUrl);
      setMessage("Open the link, press Start in Telegram, then share your own phone contact with the bot.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to create a Telegram verification link.");
    } finally {
      setLoading(false);
    }
  };

  const unlinkTelegram = async () => {
    setLoading(true);
    setError("");
    setMessage("");
    try {
      await API.get("/auth/csrf");
      const { data } = await API.post("/support/telegram/unlink");
      setLinkUrl("");
      setMessage(data.message);
      await refreshStatus();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to disconnect Telegram.");
    } finally {
      setLoading(false);
    }
  };

  const telegram = status?.telegram;

  return (
    <div className="min-h-screen bg-[#0B132B] text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <section className="space-y-6 rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6 shadow-2xl md:p-8">
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/10 text-[#00A86B]">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-white">Verify with Telegram (optional)</h1>
            <p className="mt-2 text-sm text-slate-400">
              Verification can provide higher withdrawal limits when required by platform settings and enables password recovery through Telegram. If you skip it, withdrawals remain available unless administrators require verification.
            </p>
          </div>

          {error && <p role="alert" className="rounded-xl border border-red-500/50 bg-red-500/10 p-3 text-center text-sm text-red-300">{error}</p>}
          {message && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-center text-sm text-emerald-200">{message}</p>}

          {telegram?.connected ? (
            <div className="rounded-xl border border-slate-700 bg-[#0B132B] p-4 text-sm">
              <p className="font-semibold text-white">
                Telegram {telegram.verified ? "verified" : "connected but not verified"}
                {telegram.username ? ` as @${telegram.username}` : ""}
              </p>
              <p className="mt-1 text-slate-400">
                {telegram.verified
                  ? `Verified ${new Date(telegram.verifiedAt).toLocaleString()}`
                  : "A support link alone does not verify your account. Complete the contact-sharing step below."}
              </p>
            </div>
          ) : (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
              No Telegram account is linked yet. The bot will only accept a phone contact shared from your own Telegram account that matches your registered phone.
            </p>
          )}

          {status && !status.configured && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
              Telegram verification is temporarily unavailable. Ask an administrator to configure the Telegram bot and webhook.
            </p>
          )}

          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={createLink}
              disabled={loading || !status?.configured}
              className="rounded-xl bg-[#00A86B] px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : telegram?.connected ? "Verify or relink Telegram" : "Start Telegram verification"}
            </button>
            {telegram?.connected && (
              <button
                type="button"
                onClick={unlinkTelegram}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-600 px-4 py-3 text-sm font-semibold text-slate-200 disabled:opacity-50"
              >
                <Unlink className="h-4 w-4" /> Disconnect
              </button>
            )}
            <button
              type="button"
              onClick={refreshStatus}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-600 px-4 py-3 text-sm font-semibold text-slate-200 disabled:opacity-50"
            >
              <RefreshCw className="h-4 w-4" /> Refresh status
            </button>
          </div>

          {linkUrl && (
            <a
              href={linkUrl}
              target="_blank"
              rel="noreferrer"
              className="mx-auto inline-flex items-center gap-2 rounded-lg bg-sky-500/10 px-4 py-3 text-sm font-bold text-sky-200 underline"
            >
              Open Telegram bot <ExternalLink className="h-4 w-4" />
            </a>
          )}

          <p className="text-center text-sm text-slate-400">
            Need to recover your password? <Link to="/reset-password" className="text-[#00A86B] hover:underline">Telegram or admin recovery</Link>
          </p>
        </section>
      </main>
    </div>
  );
}
