import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { CalendarDays, CheckCircle2, Clock, Package } from "lucide-react";

const moneyMinor = (value) => `ETB ${(Number(value || 0) / 100).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const formatDate = (value) => new Date(value).toLocaleDateString(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
});

function PlanCard({ plan }) {
  const dailyProgress = plan.dailyTaskCapMinor > 0
    ? Math.min(100, (plan.todayEarnedMinor / plan.dailyTaskCapMinor) * 100)
    : 0;
  const totalProgress = plan.totalCapMinor > 0
    ? Math.min(100, (plan.totalEarnedMinor / plan.totalCapMinor) * 100)
    : 0;
  const active = plan.status === "Active";

  return (
    <article className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          {plan.productImage ? (
            <img src={plan.productImage} alt="" className="h-16 w-16 rounded-xl object-cover" />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800">
              <Package className="h-7 w-7" />
            </div>
          )}
          <div>
            <h2 className="font-bold text-slate-900">{plan.productName}</h2>
            <p className="mt-1 text-xs text-slate-500">Purchased {formatDate(plan.startDate)}</p>
          </div>
        </div>
        <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
          {active ? <Clock className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          {plan.status}
        </span>
      </div>

      <div className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
        <p className="text-slate-600">Purchase price <strong className="float-right text-slate-900">{moneyMinor(plan.priceMinor)}</strong></p>
        <p className="text-slate-600">Duration <strong className="float-right text-slate-900">{plan.durationDays} days</strong></p>
        <p className="text-slate-600">Daily task cap <strong className="float-right text-slate-900">{moneyMinor(plan.dailyTaskCapMinor)}</strong></p>
        <p className="text-slate-600">Total task cap <strong className="float-right text-slate-900">{moneyMinor(plan.totalCapMinor)}</strong></p>
        <p className="text-slate-600">Reward multiplier <strong className="float-right text-slate-900">{Number(plan.rewardMultiplier || 1)}×</strong></p>
        <p className="text-slate-600">Direct referral bonus<strong className="float-right text-slate-900">
          {plan.referralBonusType === "percent"
            ? `${Number(plan.referralBonusRateBps || 0) / 100}%`
            : plan.referralBonusType === "fixed"
              ? moneyMinor(plan.referralBonusFixedMinor)
              : "None"}
        </strong></p>
      </div>

      <div className="mt-5 space-y-4">
        <div>
          <div className="mb-1 flex justify-between text-xs text-slate-600">
            <span>Today · {moneyMinor(plan.todayEarnedMinor)} / {moneyMinor(plan.dailyTaskCapMinor)}</span>
            <span>{plan.todayTaskCount} approved tasks</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-emerald-600" style={{ width: `${dailyProgress}%` }} />
          </div>
        </div>
        <div>
          <div className="mb-1 flex justify-between text-xs text-slate-600">
            <span>Total · {moneyMinor(plan.totalEarnedMinor)} / {moneyMinor(plan.totalCapMinor)}</span>
            <span>{totalProgress.toFixed(0)}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-teal-600" style={{ width: `${totalProgress}%` }} />
          </div>
        </div>
      </div>

      <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
        <CalendarDays className="h-4 w-4" />
        Ends {formatDate(plan.endDate)} · Earnings require task completion and admin approval.
      </p>
      {plan.maxTasksPerDay && (
        <p className="mt-2 text-xs text-slate-500">Maximum {plan.maxTasksPerDay} approved tasks per day.</p>
      )}
      {active && (
        <Link to="/tasks" className="mt-4 inline-flex rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-900">
          Browse tasks
        </Link>
      )}
    </article>
  );
}

export default function MyTaskPlans() {
  const [plans, setPlans] = useState([]);
  const [activePlan, setActivePlan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    API.get("/products/user/my-plans")
      .then(({ data }) => {
        if (!active) return;
        setPlans(data.plans || []);
        setActivePlan(data.activePlan || null);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load your task plans.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] px-4 py-8 text-slate-900 sm:px-6">
        <div className="mx-auto max-w-5xl space-y-6">
          <header>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">My account / Task plans</p>
            <h1 className="mt-2 text-3xl font-extrabold">My Task Plans</h1>
            <p className="mt-2 text-sm text-slate-600">
              Your purchase terms are saved as a snapshot. Later template changes do not change existing plans.
            </p>
          </header>

          {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
          {activePlan && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              Your active plan uses the configured daily cap and platform day boundary.
              Earnings are not automatic; only approved tasks are credited.
            </div>
          )}
          {loading ? (
            <p className="rounded-xl bg-white p-8 text-center text-slate-500">Loading task plans…</p>
          ) : plans.length ? (
            <div className="space-y-4">{plans.map((plan) => <PlanCard key={plan._id} plan={plan} />)}</div>
          ) : (
            <div className="rounded-2xl border border-dashed border-emerald-900/20 bg-white p-10 text-center">
              <Package className="mx-auto h-10 w-10 text-emerald-700" />
              <h2 className="mt-3 font-bold">No task plans yet</h2>
              <p className="mt-1 text-sm text-slate-500">Choose a plan to start earning from approved task work.</p>
              <Link to="/investment-products" className="mt-4 inline-flex rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white">
                Browse task plans
              </Link>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
