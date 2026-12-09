import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { useAuth } from "../../context/useAuth";
import heroImage from "../../assets/silk-road-hero.jpg";
import {
  ArrowRight,
  CalendarDays,
  CheckSquare,
  CircleDollarSign,
  Clock3,
  Crown,
  Gift,
  History,
  MessageCircle,
  Settings,
  Users,
  Wallet,
} from "lucide-react";

const periods = ["today", "yesterday", "this_week", "this_month", "all_time"];
const money = (value) => `ETB ${Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

function maskPhone(phone) {
  if (!phone) return "Phone not provided";
  return `${phone.slice(0, 4)}${"*".repeat(Math.max(3, phone.length - 7))}${phone.slice(-3)}`;
}

export default function Mine() {
  const { user } = useAuth();
  const [reports, setReports] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [vip, setVip] = useState(null);
  const [vipLoading, setVipLoading] = useState(true);
  const [vipApplying, setVipApplying] = useState(false);
  const [vipError, setVipError] = useState("");
  const [vipMessage, setVipMessage] = useState("");
  const [vipRefreshKey, setVipRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all(periods.map(async (period) => {
      const { data } = await API.get("/users/wealth-summary", { params: { period } });
      return [period, data];
    }))
      .then((results) => {
        if (active) setReports(Object.fromEntries(results));
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load your account summary.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    API.get("/users/vip")
      .then(({ data }) => {
        if (active) setVip(data);
      })
      .catch((requestError) => {
        if (active) setVipError(requestError.response?.data?.message || "Unable to load VIP membership.");
      })
      .finally(() => {
        if (active) setVipLoading(false);
      });
    return () => { active = false; };
  }, [vipRefreshKey]);

  const applyForVip = async () => {
    setVipApplying(true);
    setVipError("");
    setVipMessage("");
    try {
      const { data } = await API.post("/users/vip/apply");
      setVipMessage(data.message);
      setVipRefreshKey((key) => key + 1);
    } catch (requestError) {
      setVipError(requestError.response?.data?.message || "Unable to submit your VIP application.");
    } finally {
      setVipApplying(false);
    }
  };

  const allTime = reports.all_time;
  const metrics = [
    { label: "Yesterday's credits", value: reports.yesterday?.historicalEarnings, icon: Clock3, color: "bg-violet-100 text-violet-800" },
    { label: "Today's credits", value: reports.today?.historicalEarnings, icon: Clock3, color: "bg-rose-100 text-rose-800" },
    { label: "This week's credits", value: reports.this_week?.historicalEarnings, icon: CalendarDays, color: "bg-orange-100 text-orange-800" },
    { label: "This month's credits", value: reports.this_month?.historicalEarnings, icon: CalendarDays, color: "bg-emerald-100 text-emerald-800" },
    { label: "Total recorded credits", value: allTime?.historicalEarnings, icon: History, color: "bg-violet-100 text-violet-800" },
  ];
  const earningsSources = [
    { label: "Task rewards", value: allTime?.taskEarnings, icon: CheckSquare },
    { label: "Referral commissions", value: allTime?.referralRewards, icon: Users },
    { label: "Daily rewards", value: allTime?.dailyRewards, icon: Gift },
    { label: "VIP benefit credits", value: allTime?.vipCommissions, icon: CircleDollarSign },
    { label: "Investment-cycle credits", value: allTime?.investmentCycleCredits, icon: Wallet },
    { label: "Recharge bonuses", value: allTime?.rechargeBonuses, icon: CircleDollarSign },
  ];

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] pb-28 text-slate-900">
        <div className="mx-auto max-w-5xl space-y-4 px-3 py-4 sm:px-6 sm:py-6">
          <section
            className="relative min-h-36 overflow-hidden rounded-2xl bg-cover bg-center p-5 text-white sm:min-h-44 sm:p-7"
            style={{ backgroundImage: `linear-gradient(90deg, rgba(4, 69, 49, .88), rgba(4, 69, 49, .18)), url(${heroImage})` }}
          >
            <div className="relative flex items-center gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-white/70 bg-white/15 text-xl font-extrabold uppercase">
                {user?.name?.trim()?.[0] || "S"}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold tracking-[0.22em] text-emerald-100">SILK ROAD</p>
                <h1 className="mt-1 truncate text-xl font-extrabold sm:text-2xl">{user?.name || "Member"}</h1>
                <p className="mt-1 text-sm text-white/90">{maskPhone(user?.phone)}</p>
              </div>
              <span className="ml-auto hidden shrink-0 rounded-full bg-emerald-700/90 px-3 py-1.5 text-xs font-bold uppercase tracking-wide sm:inline-flex">
                Account active
              </span>
            </div>
            <span className="relative mt-4 inline-flex rounded-full bg-emerald-700 px-3 py-1 text-xs font-bold sm:hidden">
              Account active
            </span>
          </section>

          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

          <section className="grid overflow-hidden rounded-2xl bg-emerald-800 text-white shadow-sm sm:grid-cols-2">
            <Link to="/recharge" className="flex items-center justify-between gap-3 border-b border-white/20 p-4 transition hover:bg-white/5 sm:border-b-0 sm:border-r sm:p-5">
              <span className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10"><CircleDollarSign className="h-5 w-5" /></span>
                <span>
                  <span className="block text-xs text-emerald-100">Recharge wallet</span>
                  <span className="mt-1 block font-bold">Add funds</span>
                </span>
              </span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/wallet" className="flex items-center justify-between gap-3 p-4 transition hover:bg-white/5 sm:p-5">
              <span className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10"><Wallet className="h-5 w-5" /></span>
                <span>
                  <span className="block text-xs text-emerald-100">Available balance</span>
                  <span className="mt-1 block font-extrabold">{loading ? "Loading…" : money(allTime?.availableBalance ?? user?.balance)}</span>
                </span>
              </span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </section>

          <section className="rounded-2xl bg-gradient-to-r from-emerald-950 to-emerald-800 p-4 text-white shadow-sm sm:p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-amber-200">
                  <Crown className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-100">Membership</p>
                  <h2 className="mt-1 text-xl font-extrabold">
                    {vipLoading ? "Loading VIP status…" : vip?.membership?.status === "Approved" ? "VIP member" : "VIP Group"}
                  </h2>
                  <p className="mt-1 text-sm text-emerald-50">
                    Qualifying purchases include verified store orders and recorded cycle purchases. Wallet deposits do not count.
                  </p>
                </div>
              </div>
              <Link to="/wealth" className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/50 px-4 py-3 text-sm font-bold hover:bg-white/10">
                View wealth details <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {vipError && <p role="alert" className="mt-3 rounded-lg bg-rose-950/40 p-3 text-sm text-rose-100">{vipError}</p>}
            {vipMessage && <p role="status" className="mt-3 rounded-lg bg-white/10 p-3 text-sm text-white">{vipMessage}</p>}

            {!vipLoading && vip?.enabled && (
              <>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-semibold">{money(vip.totalSpend)} / {money(vip.minimumSpend)}</span>
                  <span className="text-emerald-100">
                    {vip.membership?.status === "Approved"
                      ? "Approved"
                      : vip.membership?.status === "Pending"
                        ? "Application under review"
                        : vip.remainingSpend > 0
                          ? `${money(vip.remainingSpend)} remaining`
                          : "Eligible to apply"}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full rounded-full bg-amber-300 transition-all" style={{ width: `${vip.progressPercent}%` }} />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-emerald-50 sm:grid-cols-4">
                  <span>Referral +{vip.commissionRates?.referralUpliftPercent || 0}%</span>
                  <span>Task +{vip.commissionRates?.taskUpliftPercent || 0}%</span>
                  <span>Store cashback {vip.commissionRates?.storeOrderCommissionPercent || 0}%</span>
                  <span>Cycle uplift +{vip.commissionRates?.investmentReturnUpliftPercent || 0}%</span>
                </div>
                {vip.membership?.status !== "Approved" && vip.membership?.status !== "Pending" && vip.remainingSpend <= 0 && (
                  <button
                    type="button"
                    onClick={applyForVip}
                    disabled={vipApplying}
                    className="mt-4 rounded-xl bg-amber-300 px-4 py-2.5 text-sm font-extrabold text-emerald-950 transition hover:bg-amber-200 disabled:opacity-60"
                  >
                    {vipApplying ? "Submitting…" : "Apply for VIP review"}
                  </button>
                )}
              </>
            )}
            {!vipLoading && !vip?.enabled && (
              <p className="mt-3 text-sm text-emerald-100">VIP applications are not currently available.</p>
            )}
            <p className="mt-3 text-xs text-emerald-100/80">Benefits are applied after administrator approval. Cycle-related credits are posted by the scheduled job and depend on configured product terms.</p>
          </section>

          <section aria-label="Earnings summary" className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {metrics.map(({ label, value, icon: Icon, color }) => (
              <article key={label} className="min-w-0 rounded-2xl border border-slate-100 bg-white p-3 shadow-sm sm:p-4">
                <span className={`flex h-8 w-8 items-center justify-center rounded-full ${color}`}><Icon className="h-4 w-4" /></span>
                <p className="mt-2 truncate text-xs text-slate-500">{label}</p>
                <p className="mt-1 truncate text-base font-extrabold text-slate-900 sm:text-lg">{loading || value == null ? "—" : money(value)}</p>
              </article>
            ))}
          </section>

          <section className="rounded-2xl bg-white px-4 py-4 shadow-sm">
            <div className="mb-3">
              <h2 className="font-bold text-slate-900">Earnings by source</h2>
              <p className="mt-1 text-xs text-slate-500">
                Cycle credits are separate from task rewards and referral commissions. VIP benefits are separated from the base task, referral, and cycle amounts.
              </p>
            </div>
            <div className="divide-y divide-emerald-100">
            {earningsSources.map(({ label, value, icon: Icon }) => (
              <div key={label} className="flex items-center justify-between gap-4 py-3">
                <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-700">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-800"><Icon className="h-4 w-4" /></span>
                  <span className="truncate">{label}</span>
                </span>
                <span className="shrink-0 text-sm font-extrabold text-emerald-800">{loading || value == null ? "—" : money(value)}</span>
              </div>
            ))}
            </div>
          </section>

          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["My orders", "/orders", History],
              ["My team", "/referrals", Users],
              ["Account settings", "/profile", Settings],
              ["Support", "/support", MessageCircle],
            ].map(([label, to, Icon]) => (
              <Link key={to} to={to} className="flex items-center gap-2 rounded-xl border border-emerald-900/10 bg-white p-3 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-emerald-300 hover:text-emerald-800">
                <Icon className="h-4 w-4 shrink-0 text-emerald-800" />
                <span className="truncate">{label}</span>
              </Link>
            ))}
          </section>
          <p className="pb-2 text-center text-xs text-slate-500">Income figures come from recorded ledger credits. Deposited capital is excluded.</p>
        </div>
      </main>
    </>
  );
}
