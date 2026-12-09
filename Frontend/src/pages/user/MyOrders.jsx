import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { ArrowRight, ClipboardList, Package } from "lucide-react";

const money = (amount) => `ETB ${Number(amount || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const filters = ["All", "Payment Pending", "Payment Verification", "Confirmed", "Processing", "Ready for Delivery", "Completed", "Cancelled", "Refunded"];

export default function MyOrders() {
  const [orders, setOrders] = useState([]);
  const [status, setStatus] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    API.get("/marketplace/orders/my-orders", {
      params: status === "All" ? {} : { status },
    })
      .then(({ data }) => { if (active) setOrders(data); })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load your orders.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [status]);
  const changeStatus = (nextStatus) => {
    setLoading(true);
    setError("");
    setStatus(nextStatus);
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] px-4 pb-28 pt-6 sm:px-6">
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-emerald-800">Marketplace</p>
              <h1 className="mt-1 text-3xl font-extrabold text-slate-900">My Orders</h1>
              <p className="mt-2 text-sm text-slate-600">View payment verification and fulfillment progress.</p>
            </div>
            <Link to="/products" className="rounded-xl bg-emerald-800 px-4 py-3 text-sm font-bold text-white">Browse Products</Link>
          </div>
          <div className="mt-6 flex gap-2 overflow-x-auto pb-2" aria-label="Filter orders">
            {filters.map((filter) => (
              <button key={filter} type="button" onClick={() => changeStatus(filter)}
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${status === filter ? "bg-emerald-800 text-white" : "bg-white text-slate-600"}`}>
                {filter}
              </button>
            ))}
          </div>
          {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
          {loading ? (
            <p className="mt-6 text-sm text-slate-500">Loading orders…</p>
          ) : orders.length ? (
            <section className="mt-4 space-y-3">
              {orders.map((order) => (
                <article key={order._id} className="rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800"><Package className="h-5 w-5" /></div>
                      <div>
                        <h2 className="font-bold text-slate-900">{order.orderId}</h2>
                        <p className="mt-1 text-xs text-slate-500">{new Date(order.createdAt).toLocaleString()}</p>
                      </div>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">{order.status}</span>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <div className="text-sm text-slate-600">
                      <p>{order.items?.length || 0} product line{order.items?.length === 1 ? "" : "s"} · {order.paymentStatus}</p>
                      <p className="mt-1 font-bold text-slate-900">{money(order.total)}</p>
                    </div>
                    <Link to={`/orders/${order._id}`} className="inline-flex items-center gap-2 rounded-lg border border-emerald-800/20 px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50">
                      View order <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </article>
              ))}
            </section>
          ) : (
            <section className="mt-6 rounded-2xl bg-white p-10 text-center shadow-sm">
              <ClipboardList className="mx-auto h-10 w-10 text-emerald-700" />
              <h2 className="mt-3 font-bold text-slate-900">No orders found</h2>
              <p className="mt-1 text-sm text-slate-500">Orders you place in the marketplace will appear here.</p>
            </section>
          )}
        </div>
      </main>
    </>
  );
}
