import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { 
  TrendingUp, Clock, DollarSign, Package, 
  CheckCircle, Loader2, Calendar 
} from "lucide-react";

export default function MyInvestments() {
  const [investments, setInvestments] = useState([]);
  const [stats, setStats] = useState({
    totalInvested: 0,
    totalEarned: 0,
    activeCount: 0,
    completedCount: 0
  });
  const [activeTab, setActiveTab] = useState('active');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadInvestments();
  }, [activeTab]);

  const loadInvestments = () => {
    setLoading(true);
    API.get(`/products/user/my-investments?status=${activeTab}`)
      .then((response) => {
        setInvestments(response.data.investments);
        setStats(response.data.stats);
      })
      .catch((err) => {
        setError(err.response?.data?.message || "Unable to load investments.");
      })
      .finally(() => {
        setLoading(false);
      });
  };

  const formatDate = (date) => {
    return new Date(date).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const filteredInvestments = investments.filter(inv => {
    if (activeTab === 'active') return inv.status === 'Active';
    if (activeTab === 'completed') return inv.status === 'Completed';
    return true;
  });

  return (
    <>
      <Navbar />
      <div className="min-h-screen bg-gradient-to-br from-[#0B132B] via-[#1a2942] to-[#0B132B] pt-20 pb-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Header */}
          <div className="text-center mb-8">
            <h1 className="text-4xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-green-400 to-emerald-600 mb-4">
              My Investments
            </h1>
            <p className="text-slate-300 text-lg">
              Track your investment cycles and actual ledger credits.
            </p>
          </div>

          {/* Statistics Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <div className="bg-gradient-to-br from-green-900/20 to-emerald-900/20 backdrop-blur-lg border border-green-500/30 rounded-xl p-5">
              <div className="flex items-center gap-2 mb-2">
                <DollarSign className="w-5 h-5 text-green-400" />
                <span className="text-sm text-slate-400">Total Invested</span>
              </div>
              <p className="text-2xl font-bold text-green-400">
                {stats.totalInvested.toFixed(2)} ETB
              </p>
            </div>

            <div className="bg-gradient-to-br from-emerald-900/20 to-green-900/20 backdrop-blur-lg border border-emerald-500/30 rounded-xl p-5">
              <div className="flex items-center gap-2 mb-2">
                <TrendingUp className="w-5 h-5 text-emerald-400" />
                <span className="text-sm text-slate-400">Total Earned</span>
              </div>
              <p className="text-2xl font-bold text-emerald-400">
                {stats.totalEarned.toFixed(2)} ETB
              </p>
            </div>

            <div className="bg-gradient-to-br from-green-900/20 to-emerald-900/20 backdrop-blur-lg border border-green-500/30 rounded-xl p-5">
              <div className="flex items-center gap-2 mb-2">
                <Package className="w-5 h-5 text-green-400" />
                <span className="text-sm text-slate-400">Active</span>
              </div>
              <p className="text-2xl font-bold text-green-400">
                {stats.activeCount}
              </p>
            </div>

            <div className="bg-gradient-to-br from-emerald-900/20 to-green-900/20 backdrop-blur-lg border border-emerald-500/30 rounded-xl p-5">
              <div className="flex items-center gap-2 mb-2">
                <CheckCircle className="w-5 h-5 text-emerald-400" />
                <span className="text-sm text-slate-400">Completed</span>
              </div>
              <p className="text-2xl font-bold text-emerald-400">
                {stats.completedCount}
              </p>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-2 mb-6 bg-slate-900/50 p-1 rounded-xl border border-slate-700/50 inline-flex">
            <button
              onClick={() => setActiveTab('active')}
              className={`px-6 py-2 rounded-lg font-semibold transition-all duration-200 ${
                activeTab === 'active'
                  ? 'bg-gradient-to-r from-green-600 to-emerald-600 text-white shadow-lg'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Active ({stats.activeCount})
            </button>
            <button
              onClick={() => setActiveTab('completed')}
              className={`px-6 py-2 rounded-lg font-semibold transition-all duration-200 ${
                activeTab === 'completed'
                  ? 'bg-gradient-to-r from-green-600 to-emerald-600 text-white shadow-lg'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Completed ({stats.completedCount})
            </button>
          </div>

          {/* Investments List */}
          {loading ? (
            <div className="text-center py-20">
              <Loader2 className="w-12 h-12 text-green-500 animate-spin mx-auto mb-4" />
              <p className="text-slate-400">Loading investments...</p>
            </div>
          ) : error ? (
            <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-6 rounded-xl text-center">
              {error}
            </div>
          ) : filteredInvestments.length === 0 ? (
            <div className="text-center py-20">
              <Package className="w-16 h-16 text-slate-500 mx-auto mb-4" />
              <p className="text-slate-400 text-lg mb-6">
                No {activeTab} investments yet
              </p>
              <Link
                to="/investment-products"
                className="inline-block bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-500 hover:to-emerald-500 text-white font-bold py-3 px-8 rounded-xl transition-all duration-200 shadow-lg shadow-green-500/30"
              >
                Browse Products
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredInvestments.map((investment) => (
                <div
                  key={investment._id}
                  className="bg-gradient-to-br from-green-900/20 to-emerald-900/20 backdrop-blur-lg border border-green-500/30 rounded-2xl overflow-hidden hover:border-green-400/60 transition-all duration-300 hover:shadow-2xl hover:shadow-green-500/20"
                >
                  {/* Product Image */}
                  <div className="h-40 overflow-hidden bg-gradient-to-br from-green-800/30 to-emerald-800/30">
                    <img
                      src={investment.productImage}
                      alt={investment.productName}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="p-5">
                    {/* Product Name */}
                    <h3 className="text-lg font-bold text-white mb-3">
                      {investment.productName}
                    </h3>

                    {/* Investment Details */}
                    <div className="space-y-3 mb-4">
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-slate-400">Investment</span>
                        <span className="text-sm font-semibold text-green-400">
                          {investment.investmentAmount.toFixed(2)} ETB
                        </span>
                      </div>
                      
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-slate-400">Daily Return</span>
                        <span className="text-sm font-semibold text-emerald-400">
                          {investment.dailyReturn.toFixed(2)} ETB
                        </span>
                      </div>

                      <div className="flex justify-between items-center">
                        <span className="text-sm text-slate-400">Total Earned</span>
                        <span className="text-sm font-semibold text-green-400">
                          {investment.totalEarned.toFixed(2)} ETB
                        </span>
                      </div>
                      {Number(investment.vipEarned || 0) > 0 && (
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-slate-400">VIP cycle commission</span>
                          <span className="text-sm font-semibold text-amber-300">
                            {Number(investment.vipEarned).toFixed(2)} ETB
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Progress */}
                    <div className="mb-4">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-sm text-slate-400">Progress</span>
                        <span className="text-sm font-semibold text-white">
                          Day {investment.daysCompleted} of {investment.cycleDays}
                        </span>
                      </div>
                      <div className="w-full bg-slate-800/50 rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-gradient-to-r from-green-500 to-emerald-500 h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${(investment.daysCompleted / investment.cycleDays) * 100}%`
                          }}
                        />
                      </div>
                    </div>

                    {/* Status Badge */}
                    <div className="flex items-center justify-between pt-3 border-t border-green-500/20">
                      <div className="flex items-center gap-2">
                        {investment.status === 'Active' ? (
                          <>
                            <Clock className="w-4 h-4 text-green-400" />
                            <span className="text-sm text-green-400 font-semibold">Active</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle className="w-4 h-4 text-emerald-400" />
                            <span className="text-sm text-emerald-400 font-semibold">Completed</span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1 text-xs text-slate-400">
                        <Calendar className="w-3 h-3" />
                        {formatDate(investment.purchasedAt)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Back to Products Link */}
          <div className="text-center mt-12">
            <Link
              to="/investment-products"
              className="inline-flex items-center gap-2 text-green-400 hover:text-green-300 font-semibold transition-colors"
            >
              <Package className="w-5 h-5" />
              Browse More Products
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
