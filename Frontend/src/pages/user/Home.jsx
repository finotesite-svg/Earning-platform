import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  CircleDollarSign,
  Loader2,
  Wallet,
} from "lucide-react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { useAuth } from "../../context/useAuth";
import { purchaseOrRechargeTaskPlan } from "../../utils/taskPlanPurchase";
import heroImage from "../../assets/silk-road-hero.jpg";

const money = (value) => `ETB ${Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const defaultSiteContent = {
  heroEyebrow: "Earn and invest",
  heroTitle: "Connecting Markets",
  heroHighlight: "Creating Opportunities",
  heroDescription: "Explore products, complete tasks, and manage your wallet from one place.",
  heroButtonLabel: "Browse the marketplace",
  heroImageUrl: "",
  marketplaceEyebrow: "Earn and invest",
  marketplaceTitle: "Shop with products",
  marketplaceDescription: "Browse the store catalog and track orders ",
};

export default function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [taskPlans, setTaskPlans] = useState([]);
  const [activePlan, setActivePlan] = useState(null);
  const [storeProducts, setStoreProducts] = useState([]);
  const [purchasesEnabled, setPurchasesEnabled] = useState(false);
  const [siteContent, setSiteContent] = useState(defaultSiteContent);
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [contentError, setContentError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyProductId, setBusyProductId] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      API.get("/products"),
      API.get("/marketplace/products"),
      API.get("/products/status"),
      API.get("/products/user/my-plans"),
    ])
      .then(([planResponse, storeResponse, statusResponse, userPlansResponse]) => {
        if (!active) return;
        setTaskPlans(Array.isArray(planResponse.data) ? planResponse.data : []);
        setStoreProducts(Array.isArray(storeResponse.data) ? storeResponse.data : []);
        setPurchasesEnabled(Boolean(statusResponse.data.purchasesEnabled));
        setActivePlan(userPlansResponse.data.activePlan || null);
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.message || "Unable to load marketplace products.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    API.get("/users/site-content")
      .then(({ data }) => {
        if (!active) return;
        setSiteContent({ ...defaultSiteContent, ...data.siteContent });
        setAnnouncements(Array.isArray(data.announcements) ? data.announcements : []);
      })
      .catch((requestError) => {
        if (active) {
          setContentError(requestError.response?.data?.message || "Unable to load home page announcements.");
        }
      });
    return () => { active = false; };
  }, []);

  const handleBuyProduct = async (product) => {
    if (activePlan) {
      navigate("/my-plans");
      return;
    }
    if (!purchasesEnabled || busyProductId) return;
    setActionError("");
    setBusyProductId(product._id);
    try {
      await purchaseOrRechargeTaskPlan(product, user?.balance, navigate);
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || "Unable to purchase this product.");
    } finally {
      setBusyProductId("");
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] pb-28 text-[#173c2d]">
        <section className="relative mx-auto flex min-h-[360px] w-full max-w-screen-2xl items-end overflow-hidden px-5 pb-12 pt-16 sm:min-h-[430px] sm:px-10">
          <img
            src={siteContent.heroImageUrl || heroImage}
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-emerald-950/80 to-emerald-950/15" />
          <div className="relative max-w-3xl text-white">
            <p className="text-sm font-bold uppercase tracking-[0.3em] text-emerald-100">{siteContent.heroEyebrow}</p>
            <h1 className="mt-3 text-4xl font-black leading-tight sm:text-6xl">
              {siteContent.heroTitle}
              {siteContent.heroHighlight && <span className="block text-emerald-200">{siteContent.heroHighlight}</span>}
            </h1>
            <p className="mt-4 max-w-xl text-sm text-white/90 sm:text-base">
              {siteContent.heroDescription}
            </p>
            <Link to="/products" className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-emerald-900 shadow-lg transition hover:bg-emerald-50">
              {siteContent.heroButtonLabel} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        <div className="mx-auto -mt-8 w-full max-w-screen-2xl px-3 sm:px-6 lg:px-10">
          {contentError && <p role="alert" className="mb-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{contentError}</p>}
          {announcements.length > 0 && (
            <section aria-label="Announcements" className="mb-5 space-y-3">
              {announcements.map((announcement) => (
                <article key={announcement._id || announcement.title} className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
                  <h2 className="font-bold text-emerald-900">{announcement.title}</h2>
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{announcement.message}</p>
                </article>
              ))}
            </section>
          )}
          <section className="grid overflow-hidden rounded-[2rem] bg-white shadow-[0_12px_36px_rgba(15,80,54,.10)] sm:grid-cols-2">
            <Link to="/recharge" className="group flex items-center gap-4 border-b border-emerald-100 p-6 transition hover:bg-emerald-50 sm:border-b-0 sm:border-r sm:p-8">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-800">
                <CircleDollarSign className="h-8 w-8" />
              </span>
              <span>
                <span className="block text-sm text-slate-500">Recharge Wallet</span>
                <span className="mt-1 block text-xl font-extrabold text-[#173c2d]">Add funds</span>
              </span>
              <ArrowUpRight className="ml-auto h-5 w-5 text-emerald-800 transition group-hover:-translate-y-1 group-hover:translate-x-1" />
            </Link>
            <Link to="/wallet" className="group flex items-center gap-4 p-6 transition hover:bg-emerald-50 sm:p-8">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-800">
                <Wallet className="h-8 w-8" />
              </span>
              <span>
                <span className="block text-sm text-slate-500">Available balance</span>
                <span className="mt-1 block text-xl font-extrabold text-[#173c2d]">{money(user?.balance)}</span>
              </span>
              <ArrowUpRight className="ml-auto h-5 w-5 text-emerald-800 transition group-hover:-translate-y-1 group-hover:translate-x-1" />
            </Link>
          </section>

          {error && <p role="alert" className="mt-8 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}

          <section className="mt-10">
            <div className="mb-4 flex items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-700">{siteContent.heroEyebrow}</p>
                <h2 className="mt-1 text-2xl font-extrabold">Products</h2>
                <p className="mt-1 text-sm text-slate-600">Explore available task earning plans.</p>
              </div>
              <Link to="/investment-products" className="shrink-0 text-sm font-bold text-emerald-800 underline underline-offset-4">All products</Link>
            </div>
            <p className="mb-4 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
              <span className="font-bold">Important:</span>
              Maximum earnings are caps, not automatic credits or guaranteed outcomes. Approved task work is required.
            </p>
            {!loading && !error && !purchasesEnabled && (
              <p role="status" className="mb-4 rounded-xl border border-slate-300 bg-slate-100 p-3 text-xs leading-5 text-slate-700">
                New task-plan purchases are temporarily paused while the platform validates the underlying activity.
              </p>
            )}
            {!loading && !error && activePlan && (
              <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-900">
                You already have an active plan, {activePlan.productName}. New plans can be purchased after it completes.
                <Link to="/my-plans" className="ml-1 font-bold underline">View plan</Link>
              </p>
            )}
            {actionError && (
              <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                {actionError}
              </p>
            )}
            {loading ? (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {[0, 1].map((item) => <div key={item} className="h-44 animate-pulse rounded-2xl bg-white" />)}
              </div>
            ) : taskPlans.length ? (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {taskPlans.slice(0, 4).map((product) => (
                  <article key={product._id} className="flex gap-3 rounded-2xl border border-emerald-900/10 bg-white p-3 shadow-sm">
                    <img src={product.image} alt={product.name} className="h-28 w-28 shrink-0 rounded-xl bg-emerald-50 object-cover" loading="lazy" />
                    <div className="min-w-0 flex-1">
                      <h3 className="line-clamp-2 font-bold leading-snug">{product.name}</h3>
                      <p className="mt-1 text-lg font-extrabold text-emerald-800">{money(product.price)}</p>
                      <p className="mt-1 text-xs text-slate-600">Daily task cap: {money(product.dailyTaskCap)}</p>
                      <p className="text-xs text-slate-600">Total cap: {money(product.totalCap)} · {product.durationDays} days</p>
                      <button
                        type="button"
                        onClick={() => handleBuyProduct(product)}
                        disabled={!activePlan && (!purchasesEnabled || Boolean(busyProductId))}
                        className="mt-2 inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:bg-slate-400"
                      >
                        {busyProductId === product._id ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Processing...
                          </>
                        ) : (
                          activePlan ? "View active plan" : purchasesEnabled ? "Buy task plan" : "Purchases paused"
                        )}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-emerald-900/20 bg-white p-8 text-center text-sm text-slate-600">
                No task plans are currently available.
              </div>
            )}
          </section>

          <section className="mt-10 rounded-3xl bg-gradient-to-r from-emerald-800 to-emerald-600 p-6 text-white sm:flex sm:items-center sm:justify-between sm:p-8">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-100">{siteContent.marketplaceEyebrow}</p>
              <h2 className="mt-2 text-2xl font-extrabold">{siteContent.marketplaceTitle}</h2>
              <p className="mt-1 max-w-xl text-sm text-emerald-50">{siteContent.marketplaceDescription}</p>
            </div>
            <div className="mt-5 flex flex-wrap gap-3 sm:mt-0">
              <Link to="/orders" className="rounded-xl border border-white/50 px-4 py-3 text-sm font-bold text-white hover:bg-white/10">
                My orders
              </Link>
              <Link to="/products" className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 font-bold text-emerald-900">
                Open marketplace <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </section>

          {loading && storeProducts.length === 0 ? null : storeProducts.length > 0 && (
            <p className="mt-4 text-xs text-slate-500">
              {storeProducts.length} physical products currently available in the store.
            </p>
          )}
        </div>
      </main>
    </>
  );
}
