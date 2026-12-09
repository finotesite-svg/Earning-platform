import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import { useAuth } from "../../context/useAuth";
import {
  CircleDollarSign,
  Users,
  Wallet,
} from "lucide-react";

const money = (value) => `${Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})} ETB`;

export default function Dashboard() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#f2f8f4] text-[#173c2d]">
      <Navbar />
      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 pb-24 sm:px-6 md:pb-8">
        <section className="overflow-hidden rounded-3xl bg-gradient-to-r from-[#006846] to-[#008b60] p-6 text-white shadow-lg sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-100">My wealth</p>
              <h1 className="mt-2 text-3xl font-extrabold">Welcome, {user?.name || "Member"}</h1>
              <p className="mt-2 max-w-xl text-sm text-emerald-50">
                Review your wallet and earnings. Deposited funds are not counted as income.
              </p>
            </div>
            <div className="rounded-2xl border border-white/20 bg-white/10 px-5 py-4 sm:min-w-56">
              <p className="text-xs text-emerald-100">Available balance</p>
              <p className="mt-1 text-2xl font-extrabold">{money(user?.balance)}</p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/recharge" className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-emerald-900">
              Recharge wallet <CircleDollarSign className="h-4 w-4" />
            </Link>
            <Link to="/wallet" className="inline-flex items-center gap-2 rounded-xl border border-white/40 px-4 py-2.5 text-sm font-semibold text-white">
              Withdraw <Wallet className="h-4 w-4" />
            </Link>
            <Link to="/referrals" className="inline-flex items-center gap-2 rounded-xl border border-white/40 px-4 py-2.5 text-sm font-semibold text-white">
              My team <Users className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
