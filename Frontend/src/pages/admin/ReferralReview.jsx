import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, Flag, RefreshCw, ShieldAlert } from "lucide-react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";

export default function ReferralReview() {
  const [referrals, setReferrals] = useState([]);
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadReferrals = useCallback(async () => {
    try {
      const { data } = await API.get("/admin/referrals/flagged");
      setReferrals(data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load flagged referrals.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isCurrent = true;

    API.get("/admin/referrals/flagged")
      .then(({ data }) => {
        if (isCurrent) setReferrals(data);
      })
      .catch((requestError) => {
        if (isCurrent) {
          setError(requestError.response?.data?.message || "Unable to load flagged referrals.");
        }
      })
      .finally(() => {
        if (isCurrent) setLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  const reviewReferral = async (referral, status) => {
    const reviewNote = (notes[referral._id] || "").trim();
    if (!reviewNote) {
      setError("Enter a review note before updating this referral.");
      return;
    }
    setSavingId(referral._id);
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/admin/referrals/${referral._id}`, {
        status,
        reviewNote,
      });
      setNotice(data.message);
      setNotes((current) => ({ ...current, [referral._id]: "" }));
      setLoading(true);
      await loadReferrals();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to review this referral.");
    } finally {
      setSavingId("");
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-6">
        <div className="mx-auto max-w-5xl">
          <Link to="/admin" className="mb-6 inline-flex items-center gap-2 text-sm text-emerald-300 hover:text-emerald-200">
            <ArrowLeft className="h-4 w-4" />
            Admin dashboard
          </Link>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="mb-2 flex items-center gap-2 text-amber-300">
                <ShieldAlert className="h-5 w-5" />
                <span className="text-sm font-semibold">Fraud review</span>
              </div>
              <h1 className="text-2xl font-bold">Flagged referrals</h1>
              <p className="mt-1 text-sm text-slate-400">
                A matching IP or browser signal pauses referral rewards until an admin reviews it.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setError("");
                setLoading(true);
                loadReferrals();
              }}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {error && <p role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
          {notice && <p role="status" className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{notice}</p>}

          {loading ? (
            <p className="py-12 text-center text-slate-400">Loading referrals…</p>
          ) : referrals.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-8 text-center text-slate-400">
              No flagged referrals need review.
            </div>
          ) : (
            <div className="space-y-4">
              {referrals.map((referral) => (
                <article key={referral._id} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-slate-500">Referrer</p>
                      <p className="mt-1 font-semibold">{referral.referrerId?.name || "Unknown"} · {referral.referrerId?.phone || "No phone"}</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-wide text-slate-500">Referred account</p>
                      <p className="mt-1 font-semibold">{referral.referredUserId?.name || "Unknown"} · {referral.referredUserId?.phone || "No phone"}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(referral.fraudFlags || []).map((flag) => (
                      <span key={flag} className="rounded-full bg-amber-500/10 px-3 py-1 text-xs text-amber-200">
                        {flag.replaceAll("_", " ")}
                      </span>
                    ))}
                    <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">
                      Registered {new Date(referral.createdAt).toLocaleString()}
                    </span>
                  </div>
                  {referral.reviewNote && (
                    <p className="mt-3 text-sm text-slate-400">
                      Previous review: {referral.reviewNote}
                      {referral.reviewedBy?.name ? ` · ${referral.reviewedBy.name}` : ""}
                    </p>
                  )}
                  <label className="mt-4 block text-sm font-medium text-slate-300">
                    Review note
                    <textarea
                      value={notes[referral._id] || ""}
                      onChange={(event) => setNotes((current) => ({ ...current, [referral._id]: event.target.value }))}
                      maxLength={500}
                      rows={2}
                      className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-white outline-none focus:border-emerald-500"
                    />
                  </label>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={savingId === referral._id}
                      onClick={() => reviewReferral(referral, "Active")}
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold hover:bg-emerald-600 disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                      Mark legitimate
                    </button>
                    <button
                      type="button"
                      disabled={savingId === referral._id}
                      onClick={() => reviewReferral(referral, "Flagged")}
                      className="inline-flex items-center gap-2 rounded-lg border border-amber-700 px-4 py-2 text-sm font-semibold text-amber-200 hover:bg-amber-950 disabled:opacity-50"
                    >
                      <Flag className="h-4 w-4" />
                      Keep flagged
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
    </>
  );
}
