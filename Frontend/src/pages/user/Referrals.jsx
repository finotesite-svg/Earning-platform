import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import { useAuth } from "../../context/useAuth";
import API from "../../services/api";
import {
  CalendarDays,
  CheckCircle2,
  Copy,
  Share2,
  UserCheck,
} from "lucide-react";

const filters = [
  { value: "all", label: "All members" },
  { value: "verified", label: "Verified" },
  { value: "unverified", label: "Needs verification" },
  { value: "flagged", label: "Flagged" },
];

const money = (value) => `ETB ${Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

export default function Referrals() {
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);
  const [referredUsers, setReferredUsers] = useState([]);
  const [rewardHistory, setRewardHistory] = useState([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    API.get("/users/referrals")
      .then(({ data }) => {
        if (!active) return;
        setReferredUsers(data.referrals || []);
        setRewardHistory(data.rewards || []);
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.message || "Unable to load your team report.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const referralCode = user?.referralCode || "";
  const referralLink = `${window.location.origin}/register?ref=${referralCode}`;
  const visibleMembers = useMemo(() => {
    return referredUsers.filter((member) => {
      if (filter === "verified" && !member.referredUserId?.telegramVerifiedAt) return false;
      if (filter === "unverified" && member.referredUserId?.telegramVerifiedAt) return false;
      if (filter === "flagged" && member.status !== "Flagged") return false;
      return true;
    });
  }, [filter, referredUsers]);

  const handleCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Unable to copy the referral link.");
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Join me", url: referralLink });
      } catch (shareError) {
        if (shareError.name !== "AbortError") setError("Unable to share the referral link.");
      }
    } else {
      handleCopy();
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] px-4 pb-28 pt-6 text-slate-900 sm:px-6 lg:px-10">
        <div className="mx-auto max-w-7xl space-y-6">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-800">Mine / Referrals</p>
                  <h1 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">My Referrals</h1>
              <p className="mt-2 max-w-2xl text-sm text-slate-600">
                    Track people who joined directly with your referral link and any purchase bonuses credited to your wallet.
              </p>
            </div>
            <Link to="/mine" className="text-sm font-semibold text-emerald-800 underline underline-offset-4">Back to Mine</Link>
          </header>

          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}

          <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  <Share2 className="h-5 w-5 text-emerald-800" /> Invite members
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  A bonus may be credited when your direct referral purchases a plan with a referral bonus configured.
                </p>
              </div>
              {referralCode && (
                <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900">
                  Code: {referralCode}
                </span>
              )}
            </div>
            {referralCode ? (
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  readOnly
                  aria-label="Your referral link"
                  value={referralLink}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-700"
                />
                <div className="flex gap-2">
                  <button type="button" onClick={handleCopy} className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-900">
                    <Copy className="h-4 w-4" /> {copied ? "Copied" : "Copy"}
                  </button>
                  <button type="button" onClick={handleShare} className="inline-flex items-center gap-2 rounded-xl border border-emerald-800/20 px-4 py-3 text-sm font-bold text-emerald-900 hover:bg-emerald-50">
                    <Share2 className="h-4 w-4" /> Share
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-500">Your referral code is not available yet.</p>
            )}
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
            <div className="space-y-4 border-b border-slate-100 p-4 sm:p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-bold">
                    <UserCheck className="h-5 w-5 text-emerald-800" /> Direct referral report
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    This report contains only members who registered directly using your referral code.
                  </p>
                </div>
                <span className="text-sm text-slate-500">
                  Showing {loading ? "…" : visibleMembers.length} of {loading ? "…" : referredUsers.length}
                </span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Filter team report">
                {filters.map((item) => (
                  <button
                    type="button"
                    key={item.value}
                    aria-pressed={filter === item.value}
                    onClick={() => setFilter(item.value)}
                    className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                      filter === item.value
                        ? "bg-emerald-800 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-900"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <p className="p-8 text-center text-sm text-slate-500">Loading team report…</p>
            ) : visibleMembers.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Member</th>
                      <th className="px-4 py-3">Joined</th>
                      <th className="px-4 py-3">Verification</th>
                      <th className="px-4 py-3">Referral status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleMembers.map((member, index) => {
                      const verified = Boolean(member.referredUserId?.telegramVerifiedAt);
                      return (
                        <tr key={member._id || member.id} className="hover:bg-emerald-50/40">
                          <td className="px-4 py-4">
                            <span className="font-semibold text-slate-900">{member.referredUserId?.name || "Member"}</span>
                            <span className="ml-2 text-xs text-slate-400">#{index + 1}</span>
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap text-slate-600">
                            <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" />{new Date(member.createdAt).toLocaleDateString()}</span>
                          </td>
                          <td className="px-4 py-4">
                            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${verified ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                              {verified ? "Verified" : "Unverified"}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${member.status === "Flagged" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
                              {member.status === "Flagged" ? "Flagged for review" : "Active"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="p-10 text-center text-sm text-slate-500">
                {referredUsers.length ? "No team members match these filters." : "No referrals yet. Share your link to build your team."}
              </p>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <CheckCircle2 className="h-5 w-5 text-emerald-700" /> Referral commission history
              </h2>
              <p className="mt-1 text-sm text-slate-500">Direct purchase bonuses already recorded in your wallet ledger.</p>
            </div>
            {rewardHistory.length ? rewardHistory.map((entry) => (
              <div key={entry._id} className="flex flex-wrap justify-between gap-3 rounded-xl bg-slate-50 p-4 text-sm">
                <span className="text-slate-600">
                  {entry.reference?.source === "task_plan_purchase"
                    ? `Direct plan purchase bonus · ${entry.reference.productName || "Task plan"}`
                    : entry.reference?.source === "investment_purchase"
                    ? `Legacy investment referral commission${entry.amount < 0 ? " reversed" : ""} · ${entry.reference.productName || "Investment product"}`
                    : "Legacy referral reward"}
                  {" · "}{new Date(entry.createdAt).toLocaleString()}
                </span>
                <strong className={entry.amount < 0 ? "text-rose-700" : "text-emerald-800"}>{money(entry.amount)}</strong>
              </div>
            )) : <p className="text-sm text-slate-500">No referral rewards have been credited yet.</p>}
          </section>
          <p className="text-center text-xs text-slate-500">
            Referral rewards are direct-only. Flagged referral relationships are excluded from task-plan purchase bonuses.
          </p>
        </div>
      </main>
    </>
  );
}
