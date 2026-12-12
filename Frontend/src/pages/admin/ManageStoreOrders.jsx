import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { ArrowRight, ClipboardList, Search } from "lucide-react";

const statuses = ["All", "Payment Pending", "Payment Verification", "Confirmed", "Processing", "Ready for Delivery", "Completed", "Cancelled", "Refunded"];
const money = (amount) => `ETB ${Number(amount || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;
const dateInputValue = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const getDateRange = (days) => {
  if (!days) return { from: "", to: "" };
  const end = new Date();
  const start = new Date(end);
  start.setDate(end.getDate() - days + 1);
  return { from: dateInputValue(start), to: dateInputValue(end) };
};

export default function ManageStoreOrders({ embedded = false } = {}) {
  const [orders, setOrders] = useState([]);
  const [status, setStatus] = useState("All");
  const [paymentMethod, setPaymentMethod] = useState("All");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1, limit: 25 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    API.get("/marketplace/admin/orders", {
      params: {
        ...(status === "All" ? {} : { status }),
        ...(paymentMethod === "All" ? {} : { paymentMethod }),
        ...(query ? { search: query } : {}),
        ...(from ? { from: new Date(`${from}T00:00:00`).toISOString() } : {}),
        ...(to ? { to: new Date(`${to}T23:59:59.999`).toISOString() } : {}),
        page,
        limit: 25,
      },
    })
      .then(({ data }) => {
        if (active) {
          setOrders(data.orders);
          setPagination(data.pagination);
        }
      })
      .catch((requestError) => { if (active) setError(requestError.response?.data?.message || "Unable to load marketplace orders."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [status, paymentMethod, query, from, to, page]);

  const updateFilter = (setter, value) => {
    setLoading(true);
    setError("");
    setPage(1);
    setter(value);
  };

  const submitSearch = (event) => {
    event.preventDefault();
    updateFilter(setQuery, search.trim());
  };

  const applyDatePreset = (days) => {
    setLoading(true);
    setError("");
    setPage(1);
    const range = getDateRange(days);
    setFrom(range.from);
    setTo(range.to);
  };

  const changePage = (nextPage) => {
    setLoading(true);
    setError("");
    setPage(nextPage);
  };

  const firstVisibleOrder = pagination.total
    ? (pagination.page - 1) * pagination.limit + 1
    : 0;
  const lastVisibleOrder = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <>
      {!embedded && <Navbar />}
      <main className={embedded
        ? "space-y-6 rounded-2xl bg-[#f2f8f4] p-4 text-slate-900 md:p-6"
        : "min-h-screen space-y-6 bg-[#f2f8f4] px-4 py-8 text-slate-900 md:px-8"}>
        <header>
          {/* <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">Admin / Marketplace</p> */}
          <h1 className="mt-2 flex items-center gap-2 text-3xl font-extrabold"><ClipboardList className="h-7 w-7" /> Store Orders</h1>
          <p className="mt-2 text-sm text-slate-600">Review wallet-paid orders and record each fulfillment status change. Legacy manual-payment orders remain available for review.</p>
        </header>
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
        <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm">
          <div className="grid gap-3 md:grid-cols-[1fr_auto_auto]">
            <form onSubmit={submitSearch} className="flex gap-2">
              <label className="relative flex-1">
                <span className="sr-only">Search order ID, customer, phone, product, or SKU</span>
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Order ID, customer, product, SKU" className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3" />
              </label>
              <button className="rounded-lg bg-emerald-800 px-4 text-sm font-bold text-white">Search</button>
            </form>
            <label className="text-xs font-semibold text-slate-600">Payment
              <select value={paymentMethod} onChange={(event) => updateFilter(setPaymentMethod, event.target.value)} className="ml-2 rounded-lg border border-slate-200 px-2 py-2 text-sm">
                <option value="All">All methods</option>
                <option value="wallet">Wallet</option>
                <option value="telebirr">Telebirr</option>
                <option value="bank">Bank</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">From
              <input type="date" value={from} onChange={(event) => updateFilter(setFrom, event.target.value)} className="ml-2 rounded-lg border border-slate-200 px-2 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-600">To
              <input type="date" value={to} onChange={(event) => updateFilter(setTo, event.target.value)} className="ml-2 rounded-lg border border-slate-200 px-2 py-2 text-sm" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold text-slate-600">Quick dates:</span>
            {[
              ["Today", 1],
              ["Last 7 days", 7],
              ["Last 30 days", 30],
              ["All dates", 0],
            ].map(([label, days]) => (
              <button key={label} type="button" onClick={() => applyDatePreset(days)} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-emerald-50">
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-2">
            {statuses.map((item) => <button key={item} type="button" onClick={() => updateFilter(setStatus, item)} className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold ${status === item ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-600"}`}>{item}</button>)}
          </div>
          <p className="text-xs text-slate-500">
            {pagination.total
              ? `Showing ${firstVisibleOrder}–${lastVisibleOrder} of ${pagination.total} matching orders`
              : "No matching orders"}
          </p>
          {loading ? <p className="py-8 text-center text-sm text-slate-500">Loading orders…</p> : orders.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-slate-100 text-xs uppercase text-slate-500">
                  <tr><th className="px-3 py-3">Order ID</th><th className="px-3 py-3">Customer</th><th className="px-3 py-3">Order total</th><th className="px-3 py-3">Payment method / status</th><th className="px-3 py-3">Order status</th><th className="px-3 py-3">Order date</th><th className="px-3 py-3">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((order) => (
                    <tr key={order._id}>
                      <td className="px-3 py-3 font-semibold">{order.orderId}</td>
                      <td className="px-3 py-3">{order.buyer?.name}<span className="block text-xs text-slate-500">{order.buyer?.phone}</span></td>
                      <td className="px-3 py-3 font-semibold">{money(order.total)}</td>
                      <td className="px-3 py-3">{order.paymentMethod === "wallet" ? "Wallet · " : ""}{order.paymentStatus}</td>
                      <td className="px-3 py-3"><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">{order.status}</span></td>
                      <td className="px-3 py-3 text-xs text-slate-500">{new Date(order.createdAt).toLocaleDateString()}</td>
                      <td className="px-3 py-3"><Link to={`/admin/store-orders/${order._id}`} aria-label={`Review ${order.orderId}`} className="inline-flex items-center gap-1 font-semibold text-emerald-800">Review <ArrowRight className="h-4 w-4" /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="py-8 text-center text-sm text-slate-500">No matching orders.</p>}
          <div className="flex items-center justify-between border-t border-slate-100 pt-4">
            <button type="button" disabled={loading || pagination.page <= 1} onClick={() => changePage(pagination.page - 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50">
              Previous
            </button>
            <span className="text-xs text-slate-500">Page {pagination.page} of {pagination.totalPages}</span>
            <button type="button" disabled={loading || pagination.page >= pagination.totalPages} onClick={() => changePage(pagination.page + 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50">
              Next
            </button>
          </div>
        </section>
      </main>
    </>
  );
}
