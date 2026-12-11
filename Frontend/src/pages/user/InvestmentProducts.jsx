import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../../components/Navbar";
import MarketplaceTypeTabs from "../../components/MarketplaceTypeTabs";
import API from "../../services/api";
import { useAuth } from "../../context/useAuth";
import { purchaseOrRechargeTaskPlan } from "../../utils/taskPlanPurchase";
import { AlertTriangle, Clock, DollarSign, Loader2, Package, TrendingUp } from "lucide-react";

const money = (value) => `ETB ${Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

function ProductImage({ src, alt }) {
  const [failedSrc, setFailedSrc] = useState("");
  const failed = !src || failedSrc === src;

  if (failed) {
    return (
      <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 sm:h-28 sm:w-28">
        <Package className="h-8 w-8" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailedSrc(src)}
      className="h-24 w-24 shrink-0 rounded-xl border border-emerald-100 bg-white object-cover sm:h-28 sm:w-28"
    />
  );
}

export default function InvestmentProducts() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [products, setProducts] = useState([]);
  const [activePlan, setActivePlan] = useState(null);
  const [purchasesEnabled, setPurchasesEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyProductId, setBusyProductId] = useState("");
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    Promise.all([
      API.get("/products"),
      API.get("/products/status"),
      API.get("/products/user/my-plans"),
    ])
      .then(([productsResponse, statusResponse, plansResponse]) => {
        setProducts(productsResponse.data);
        setPurchasesEnabled(Boolean(statusResponse.data.purchasesEnabled));
        setActivePlan(plansResponse.data.activePlan || null);
      })
      .catch((err) => {
        setError(err.response?.data?.message || "Unable to load products.");
      })
      .finally(() => {
        setLoading(false);
      });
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
      const message = requestError.response?.data?.message || "Unable to purchase this product.";
      setActionError(message);
    } finally {
      setBusyProductId("");
    }
  };

  return (
    <>
      <Navbar />
      <div className="min-h-screen bg-[#f2f8f4] pb-12 pt-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <MarketplaceTypeTabs />
          {/* Header */}
          <div className="mb-8">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">Silk Road</p>
            <h1 className="mb-2 mt-1 text-3xl font-extrabold text-[#173c2d]">
              Products
            </h1>
            <p className="text-slate-600">
              Review the underlying activity and terms before purchasing a task plan.
            </p>
          </div>

          <div className="mb-6 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" />
            <p>
              Maximum task earnings are plan ceilings, not automatic credits or guaranteed outcomes.
              Earnings require completed tasks and admin approval; no cron job credits task income.
            </p>
          </div>
          {!loading && !error && !purchasesEnabled && (
            <div role="status" className="mb-6 rounded-xl border border-slate-300 bg-slate-100 p-4 text-sm text-slate-800">
              New task-plan purchases are temporarily disabled while the underlying business activity, funding sources, legal terms, and payout controls are validated. Existing investment records are unaffected.
            </div>
          )}
          {!loading && !error && activePlan && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <span>You already have an active plan: <strong>{activePlan.productName}</strong>.</span>
              <Link to="/my-plans" className="font-bold underline">View your plan</Link>
            </div>
          )}
          {actionError && (
            <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-center text-rose-800">
              {actionError}
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center">
              <div className="inline-block h-10 w-10 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-700"></div>
              <p className="mt-4 text-slate-500">Loading products...</p>
            </div>
          ) : error ? (
            <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-center text-rose-800">
              {error}
            </div>
          ) : null}
          {!loading && !error && products.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-emerald-900/20 bg-white py-16 text-center">
              <Package className="mx-auto mb-4 h-12 w-12 text-emerald-700" />
              <p className="text-lg text-slate-600">No products available yet</p>
            </div>
          ) : !loading && !error ? (
            <div className="space-y-3">
              {products.map((product) => (
                <article key={product._id} className="flex gap-3 rounded-2xl border border-emerald-900/10 bg-white p-3 shadow-sm transition hover:border-emerald-300 hover:shadow-md sm:gap-4 sm:p-4">
                  <ProductImage src={product.image} alt={product.name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-700">Silk Road Product</p>
                        <h2 className="mt-1 break-words text-sm font-extrabold leading-snug text-[#173c2d] sm:text-base">
                          {product.name}
                        </h2>
                      </div>
                      <p className="shrink-0 text-lg font-extrabold text-emerald-800 sm:text-xl">
                        {money(product.price)}
                      </p>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
                      {product.description}
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-slate-600 sm:grid-cols-3 sm:text-xs">
                      <p className="inline-flex items-center gap-1"><TrendingUp className="h-3.5 w-3.5 text-emerald-700" /> Daily cap: <strong className="text-slate-800">{money(product.dailyTaskCap)}</strong></p>
                      <p className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-emerald-700" /> Duration: <strong className="text-slate-800">{product.durationDays} days</strong></p>
                      <div className="col-span-2 rounded-lg bg-emerald-50 px-2 py-1.5 sm:col-span-1">
                        <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                          <DollarSign className="h-3.5 w-3.5" /> Maximum task earnings
                        </p>
                        <p className="mt-0.5 font-extrabold text-emerald-900">
                          {money(product.totalCap)}
                        </p>
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      {product.maxTasksPerDay
                        ? `Maximum ${product.maxTasksPerDay} approved tasks per day. `
                        : "No separate daily task-count limit. "}
                      {product.referralBonusType === "percent"
                        ? `Direct referral bonus: ${Number(product.referralBonusValue || 0)}% of purchase.`
                        : product.referralBonusType === "fixed"
                          ? `Direct referral bonus: ${money(product.referralBonusValue)}.`
                          : "No direct referral bonus."}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleBuyProduct(product)}
                        disabled={!activePlan && (!purchasesEnabled || Boolean(busyProductId))}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:bg-slate-400 sm:text-sm"
                      >
                        {busyProductId === product._id ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Processing...
                          </>
                        ) : (
                          activePlan ? "View active plan" : purchasesEnabled ? "Buy task plan" : "Purchases paused"
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : null}

          {/* My Investments Link */}
          <div className="mt-8 text-center">
            <Link
              to="/my-plans"
              className="inline-flex items-center gap-2 font-semibold text-emerald-800 transition-colors hover:text-emerald-900"
            >
              <Package className="w-5 h-5" />
              View My Task Plans
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
