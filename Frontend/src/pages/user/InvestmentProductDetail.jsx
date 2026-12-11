import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { useAuth } from "../../context/useAuth";
import { purchaseOrRechargeTaskPlan } from "../../utils/taskPlanPurchase";
import { 
  TrendingUp, Clock, DollarSign, AlertTriangle, 
  ArrowLeft, Loader2
} from "lucide-react";

export default function InvestmentProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [product, setProduct] = useState(null);
  const [activePlan, setActivePlan] = useState(null);
  const [purchasesEnabled, setPurchasesEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [investing, setInvesting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      API.get(`/products/${id}`),
      API.get("/products/status"),
      API.get("/products/user/my-plans"),
    ])
      .then(([productResponse, statusResponse, plansResponse]) => {
        setProduct(productResponse.data);
        setPurchasesEnabled(Boolean(statusResponse.data.purchasesEnabled));
        setActivePlan(plansResponse.data.activePlan || null);
      })
      .catch((err) => {
        setError(err.response?.data?.message || "Unable to load product.");
      })
      .finally(() => {
        setLoading(false);
      });
  }, [id]);

  const handleInvest = async () => {
    setError("");
    setInvesting(true);

    try {
      await purchaseOrRechargeTaskPlan(product, user?.balance, navigate);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to complete investment.");
    } finally {
      setInvesting(false);
    }
  };

  if (loading) {
    return (
      <>
        <Navbar />
        <div className="flex min-h-screen items-center justify-center bg-[#f2f8f4] pb-12 pt-6">
          <div className="text-center">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-green-500"></div>
            <p className="mt-4 text-slate-500">Loading product...</p>
          </div>
        </div>
      </>
    );
  }

  if (error) {
    return (
      <>
        <Navbar />
        <div className="min-h-screen bg-[#f2f8f4] pb-12 pt-6">
          <div className="max-w-4xl mx-auto px-4">
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center text-rose-800">
              {error}
            </div>
            <div className="text-center mt-6">
              <Link
                to="/investment-products"
                className="inline-flex items-center gap-2 text-emerald-800 hover:text-emerald-900"
              >
                <ArrowLeft className="w-5 h-5" />
                Back to Products
              </Link>
            </div>
          </div>
        </div>
      </>
    );
  }

  const hasEnoughBalance = user?.balance >= product.price;

  return (
    <>
      <Navbar />
      <div className="min-h-screen bg-[#f2f8f4] pb-12 pt-6">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Back Button */}
          <Link
            to="/investment-products"
            className="mb-5 inline-flex items-center gap-2 text-emerald-800 transition-colors hover:text-emerald-900"
          >
            <ArrowLeft className="w-5 h-5" />
            Back to Products
          </Link>

          {/* Product Detail Card */}
          <div className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-sm">
            {/* Product Image */}
            <div className="h-56 overflow-hidden bg-emerald-50">
              <img
                src={product.image}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="p-8">
              {/* Title & Description */}
              <h1 className="mb-3 text-2xl font-extrabold text-[#173c2d] sm:text-3xl">
                {product.name}
              </h1>
              <p className="mb-6 leading-relaxed text-slate-600">
                {product.description}
              </p>

              {/* Stats Grid */}
              <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <DollarSign className="h-5 w-5 text-emerald-700" />
                    <span className="text-sm text-slate-500">Purchase price</span>
                  </div>
                  <p className="text-xl font-bold text-emerald-800">
                    {product.price.toFixed(2)} ETB
                  </p>
                </div>

                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <TrendingUp className="h-5 w-5 text-emerald-700" />
                    <span className="text-sm text-slate-500">Daily task cap</span>
                  </div>
                  <p className="text-xl font-bold text-emerald-800">
                    {Number(product.dailyTaskCap || 0).toFixed(2)} ETB
                  </p>
                </div>

                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Clock className="h-5 w-5 text-emerald-700" />
                    <span className="text-sm text-slate-500">Plan duration</span>
                  </div>
                  <p className="text-xl font-bold text-emerald-800">
                    {product.durationDays} Days
                  </p>
                </div>

                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <DollarSign className="h-5 w-5 text-emerald-700" />
                  <span className="text-sm text-slate-500">Maximum task earnings</span>
                  </div>
                  <p className="text-xl font-bold text-emerald-800">
                  {Number(product.totalCap || 0).toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })} ETB
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                  <div className="mb-2 flex items-center gap-2">
                    <TrendingUp className="h-5 w-5 text-emerald-700" />
                    <span className="text-sm text-slate-500">Reward multiplier</span>
                  </div>
                  <p className="text-xl font-bold text-emerald-800">{Number(product.rewardMultiplier || 1)}×</p>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                  <div className="mb-2 flex items-center gap-2">
                    <Clock className="h-5 w-5 text-emerald-700" />
                    <span className="text-sm text-slate-500">Approved task limit</span>
                  </div>
                  <p className="text-xl font-bold text-emerald-800">{product.maxTasksPerDay || "No limit"}{product.maxTasksPerDay ? " / day" : ""}</p>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                  <div className="mb-2 flex items-center gap-2">
                    <DollarSign className="h-5 w-5 text-emerald-700" />
                    <span className="text-sm text-slate-500">Direct referral bonus</span>
                  </div>
                  <p className="text-xl font-bold text-emerald-800">
                    {product.referralBonusType === "percent"
                      ? `${Number(product.referralBonusValue || 0)}%`
                      : product.referralBonusType === "fixed"
                        ? `${Number(product.referralBonusValue || 0).toFixed(2)} ETB`
                        : "None"}
                  </p>
                </div>
              </div>

              {/* Balance & Warning */}
              <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-5">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-1 h-6 w-6 flex-shrink-0 text-amber-700" />
                  <div>
                    <p className="mb-2 font-semibold text-amber-900">Important Notice</p>
                    <p className="mb-3 text-sm text-slate-700">
                      Your wallet is charged immediately. Earnings are not automatic: you must complete tasks and receive admin approval.
                      Daily and total amounts are ceilings, not guaranteed outcomes.
                    </p>
                    <div className="mb-3 rounded-lg border border-amber-200 bg-white/70 p-3 text-sm">
                      <p className="font-semibold text-slate-900">Underlying activity</p>
                      <p className="mt-1 text-slate-700">
                        {product.businessActivity || "No underlying business activity is recorded for this cycle."}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-4">
                        {product.businessEvidenceUrl && (
                          <a href={product.businessEvidenceUrl} target="_blank" rel="noreferrer"                           className="text-emerald-800 underline">
                            View activity evidence
                          </a>
                        )}
                        {product.termsUrl && (
                          <a href={product.termsUrl} target="_blank" rel="noreferrer"                           className="text-emerald-800 underline">
                            Read product terms
                          </a>
                        )}
                      </div>
                      {!product.businessEvidenceUrl || !product.termsReviewedAt ? (
                        <p className="mt-2 text-amber-800">Due-diligence evidence or terms review is not recorded.</p>
                      ) : null}
                    </div>
                    <div className="rounded-lg border border-emerald-100 bg-white p-3">
                      <p className="mb-1 text-sm text-slate-500">Your Current Balance:</p>
                      <p className="text-2xl font-bold text-emerald-800">
                        {Number(user?.balance || 0).toFixed(2)} ETB
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Messages */}
              {error && (
                <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800">
                  {error}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex gap-4">
                {!purchasesEnabled ? (
                  <div role="status" className="w-full rounded-xl border border-slate-300 bg-slate-100 p-4 text-center text-sm text-slate-700">
                    New task-plan purchases are paused pending validation of the underlying activity and product terms.
                  </div>
                ) : activePlan ? (
                  <Link to="/my-plans" className="flex-1 rounded-xl bg-emerald-800 py-4 text-center font-bold text-white shadow-sm transition hover:bg-emerald-900">
                    View active plan
                  </Link>
                ) : hasEnoughBalance ? (
                  <button
                    onClick={handleInvest}
                    disabled={investing}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-800 py-4 font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:bg-slate-400"
                  >
                    {investing ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        Processing...
                      </>
                    ) : (
                      <>Purchase task plan</>
                    )}
                  </button>
                ) : (
                  <Link
                    to="/recharge"
                    className="flex-1 rounded-xl bg-emerald-800 py-4 text-center font-bold text-white shadow-sm transition hover:bg-emerald-900"
                  >
                    Recharge to Purchase
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
