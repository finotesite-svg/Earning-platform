import { useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { CheckCircle2, Crown, RefreshCw, XCircle } from "lucide-react";

const filters = ["Pending", "Approved", "Rejected", "all"];
const money = (value) => `ETB ${Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

export default function VipMemberships() {
  const [status, setStatus] = useState("Pending");
  const [memberships, setMemberships] = useState([]);
  const [minimumSpend, setMinimumSpend] = useState(0);
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    API.get("/admin/vip-memberships", { params: { status } })
      .then(({ data }) => {
        if (active) {
          setMemberships(data.memberships || []);
          setMinimumSpend(Number(data.minimumSpend || 0));
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load VIP applications.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [status, refreshKey]);

  const review = async (membership, nextStatus) => {
    const note = notes[membership._id] || "";
    if (nextStatus === "Rejected" && note.trim().length < 5) {
      setError("Enter a rejection note of at least five characters.");
      return;
    }
    setSavingId(membership._id);
    setError("");
    setSuccess("");
    try {
      const { data } = await API.patch(`/admin/vip-memberships/${membership._id}`, {
        status: nextStatus,
        note,
      });
      setSuccess(data.message);
      setLoading(true);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to review this application.");
    } finally {
      setSavingId("");
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f3f5f1] px-4 py-6 text-[#18271f] sm:px-8">
        <div className="mx-auto max-w-5xl space-y-5">
          <header className="flex flex-col gap-4 border border-[#dfe5df] bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <Crown className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800">Membership review</p>
                <h1 className="mt-1 text-2xl font-bold">VIP applications</h1>
                <p className="mt-1 text-sm text-slate-500">
                  Threshold {money(minimumSpend)} · qualifying spend combines verified store orders and recorded cycle purchases.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setError("");
                setRefreshKey((key) => key + 1);
              }}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </header>

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="VIP membership status">
            {filters.map((filter) => (
              <button
                key={filter}
                type="button"
                role="tab"
                aria-selected={status === filter}
                onClick={() => {
                  if (status === filter) return;
                  setLoading(true);
                  setError("");
                  setStatus(filter);
                }}
                className={`rounded-full px-4 py-2 text-sm font-semibold ${
                  status === filter
                    ? "bg-emerald-800 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {filter === "all" ? "All" : filter}
              </button>
            ))}
          </div>

          {error && <p role="alert" className="border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
          {success && <p role="status" className="border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}

          {loading ? (
            <div className="border border-[#dfe5df] bg-white p-8 text-center text-sm text-slate-500">Loading applications…</div>
          ) : memberships.length ? (
            <div className="space-y-3">
              {memberships.map((membership) => {
                const spend = membership.currentSpend || {};
                const isPending = membership.status === "Pending";
                return (
                  <article key={membership._id} className="border border-[#dfe5df] bg-white p-5">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <h2 className="font-bold">{membership.userId?.name || "Unknown member"}</h2>
                        <p className="mt-1 text-sm text-slate-500">{membership.userId?.phone || "Phone unavailable"}</p>
                        <p className="mt-2 text-xs text-slate-500">
                          Applied {membership.appliedAt ? new Date(membership.appliedAt).toLocaleString() : "—"}
                        </p>
                      </div>
                      <span className={`w-fit rounded-full px-3 py-1 text-xs font-bold ${
                        membership.status === "Approved" ? "bg-emerald-50 text-emerald-800" :
                          membership.status === "Rejected" ? "bg-rose-50 text-rose-800" :
                            "bg-amber-50 text-amber-800"
                      }`}>{membership.status}</span>
                    </div>

                    <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
                      <div><dt className="text-xs text-slate-500">Verified store orders</dt><dd className="mt-1 font-bold">{money(spend.storeSpend)}</dd></div>
                      <div><dt className="text-xs text-slate-500">Recorded cycle purchases</dt><dd className="mt-1 font-bold">{money(spend.investmentSpend)}</dd></div>
                      <div><dt className="text-xs text-slate-500">Total qualifying spend</dt><dd className="mt-1 font-bold">{money(spend.totalSpend)}</dd></div>
                    </dl>

                    {membership.reviewNote && (
                      <p className="mt-3 text-sm text-slate-600">Review note: {membership.reviewNote}</p>
                    )}
                    {isPending && (
                      <div className="mt-4 space-y-3">
                        <textarea
                          value={notes[membership._id] || ""}
                          onChange={(event) => setNotes((current) => ({ ...current, [membership._id]: event.target.value }))}
                          maxLength={1000}
                          placeholder="Optional approval note; required for rejection"
                          className="min-h-20 w-full rounded-lg border border-slate-200 p-3 text-sm outline-none focus:border-emerald-700"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => review(membership, "Approved")}
                            disabled={savingId === membership._id}
                            className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {savingId === membership._id ? "Saving…" : "Approve"}
                          </button>
                          <button
                            type="button"
                            onClick={() => review(membership, "Rejected")}
                            disabled={savingId === membership._id}
                            className="inline-flex items-center gap-2 rounded-lg border border-rose-200 px-4 py-2 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                          >
                            <XCircle className="h-4 w-4" /> Reject
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="border border-[#dfe5df] bg-white p-10 text-center">
              <Crown className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-3 font-semibold text-slate-700">No {status === "all" ? "" : status.toLowerCase()} VIP applications</p>
              <p className="mt-1 text-sm text-slate-500">New applications will appear here after users meet the configured threshold.</p>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
