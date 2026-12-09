import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { ArrowLeft, CheckCheck, Package, ReceiptText } from "lucide-react";

const transitions = {
  "Payment Pending": ["Confirmed", "Cancelled"],
  "Payment Verification": ["Confirmed", "Cancelled"],
  Confirmed: ["Processing", "Refunded"],
  Processing: ["Ready for Delivery", "Refunded"],
  "Ready for Delivery": ["Completed", "Refunded"],
  Completed: ["Refunded"],
  Cancelled: [],
  Refunded: [],
};
const money = (amount) => `ETB ${Number(amount || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

export default function StoreOrderAdminDetail() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [nextStatus, setNextStatus] = useState("");
  const [note, setNote] = useState("");
  const [refundReference, setRefundReference] = useState("");
  const [restock, setRestock] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadOrder = useCallback(async () => {
    try {
      const { data } = await API.get(`/marketplace/admin/orders/${id}`);
      setOrder(data);
      setNextStatus(transitions[data.status]?.[0] || "");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load order.");
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => { loadOrder(); }, [loadOrder]);

  const allowedNextStatuses = useMemo(() => transitions[order?.status] || [], [order?.status]);

  const updateStatus = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!nextStatus) return;
    setSaving(true);
    try {
      const { data } = await API.patch(`/marketplace/admin/orders/${id}/status`, {
        status: nextStatus,
        note: note.trim(),
        ...(nextStatus === "Refunded" ? { refundReference: refundReference.trim(), restock } : {}),
      });
      setOrder(data.order);
      setNextStatus(transitions[data.order.status]?.[0] || "");
      setNote("");
      setRefundReference("");
      setNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to update order.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <><Navbar /><main className="min-h-screen bg-[#f2f8f4] p-8 text-center text-slate-500">Loading order…</main></>;
  if (!order) return <><Navbar /><main className="min-h-screen bg-[#f2f8f4] p-8"><p role="alert" className="mx-auto max-w-xl rounded-xl bg-rose-50 p-4 text-rose-800">{error || "Order not found."}</p></main></>;

  const requiresEvidence = order.paymentStatus === "Verification" || Boolean(order.paymentEvidence);

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] px-4 py-8 text-slate-900 md:ml-64 md:px-8">
        <div className="mx-auto max-w-6xl">
          <Link to="/admin/store-orders" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-900"><ArrowLeft className="h-4 w-4" /> Store Orders</Link>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-emerald-800">{order.orderId}</p>
              <h1 className="mt-1 text-3xl font-extrabold">Order Review</h1>
              <p className="mt-2 text-sm text-slate-500">Placed {new Date(order.createdAt).toLocaleString()}</p>
            </div>
            <div className="text-right">
              <span className="rounded-full bg-emerald-100 px-4 py-2 text-sm font-bold text-emerald-900">{order.status}</span>
              <p className="mt-3 text-sm text-slate-600">Payment: {order.paymentStatus}</p>
            </div>
          </div>
          {(error || notice) && <p role={error ? "alert" : "status"} className={`mt-4 rounded-xl p-4 text-sm ${error ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-900"}`}>{error || notice}</p>}

          <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_390px]">
            <div className="space-y-5">
              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="flex items-center gap-2 text-lg font-bold"><Package className="h-5 w-5 text-emerald-800" /> Customer and items</h2>
                <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  <p><span className="text-slate-500">Name:</span> {order.buyer?.name}</p>
                  <p><span className="text-slate-500">Phone:</span> {order.buyer?.phone}</p>
                  <p><span className="text-slate-500">Method:</span> {order.paymentMethod === "wallet" ? "Platform wallet" : order.paymentMethod === "bank" ? "CBE Bank" : "Telebirr"}</p>
                  <p><span className="text-slate-500">Fulfillment:</span> {order.fulfillmentMethod}</p>
                </div>
                {order.deliveryAddress && <p className="mt-3 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm"><strong>Delivery address:</strong> {order.deliveryAddress}</p>}
                <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
                  {order.items.map((item) => (
                    <div key={`${item.productId}-${item.sku}`} className="flex items-center gap-3 py-3">
                      <img src={item.image} alt="" className="h-14 w-16 rounded-lg bg-emerald-50 object-cover" />
                      <div className="flex-1"><p className="font-semibold">{item.name}</p><p className="text-xs text-slate-500">SKU {item.sku} · Qty {item.quantity} · {money(item.unitPrice)}</p>{item.terms && <p className="mt-1 text-xs text-slate-500">Terms snapshot: {item.terms}</p>}{item.deliveryInfo && <p className="mt-1 text-xs text-slate-500">Fulfillment: {item.deliveryInfo}</p>}</div>
                      <strong>{money(item.lineTotal)}</strong>
                    </div>
                  ))}
                </div>
                <p className="mt-3 flex justify-between border-t border-slate-100 pt-4 font-extrabold"><span>Total</span><span>{money(order.total)}</span></p>
              </section>

              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="flex items-center gap-2 text-lg font-bold"><ReceiptText className="h-5 w-5 text-emerald-800" /> Payment evidence</h2>
                <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  <p><span className="text-slate-500">Reference:</span> {order.paymentReference || "Not submitted"}</p>
                  <p><span className="text-slate-500">Evidence:</span> {order.paymentEvidenceName || "Not submitted"}</p>
                </div>
                {order.paymentMethod === "wallet" ? (
                  <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                    Wallet payment was debited and recorded in the ledger when the order was placed.
                  </p>
                ) : order.paymentEvidence ? (
                  order.paymentEvidence.startsWith("data:application/pdf") ? (
                    <a href={order.paymentEvidence} target="_blank" rel="noreferrer" className="mt-3 inline-block font-semibold text-emerald-800 underline">Open payment PDF</a>
                  ) : <img src={order.paymentEvidence} alt="Customer payment evidence" className="mt-3 max-h-96 rounded-xl border border-slate-100 object-contain" />
                ) : <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">No receipt has been submitted. Do not confirm payment without independently verifying the transfer.</p>}
                {order.paymentVerificationNote && <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm"><strong>Verification record:</strong> {order.paymentVerificationNote}</p>}
              </section>

              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="flex items-center gap-2 text-lg font-bold"><CheckCheck className="h-5 w-5 text-emerald-800" /> Status history</h2>
                <ol className="mt-4 space-y-4 border-l-2 border-emerald-100 pl-5">
                  {order.statusHistory.map((entry, index) => (
                    <li key={`${entry.status}-${entry.createdAt}-${index}`} className="relative">
                      <span className="absolute -left-[1.65rem] top-1 h-3 w-3 rounded-full bg-emerald-600" />
                      <p className="font-semibold">{entry.status} <span className="text-xs font-normal text-slate-500">by {entry.actorRole}</span></p>
                      <p className="text-xs text-slate-500">{new Date(entry.createdAt).toLocaleString()}</p>
                      {entry.note && <p className="mt-1 text-sm text-slate-600">{entry.note}</p>}
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            <aside className="h-fit space-y-4">
              {allowedNextStatuses.length > 0 ? (
                <form onSubmit={updateStatus} className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
                  <h2 className="text-lg font-bold">Record order action</h2>
                  <label className="block text-sm font-medium">Next status
                    <select value={nextStatus} onChange={(event) => setNextStatus(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                      {allowedNextStatuses.map((status) => <option key={status}>{status}</option>)}
                    </select>
                  </label>
                  {nextStatus === "Confirmed" && (
                    <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                      Confirm only after checking the payment reference and recipient account in the external payment channel. The customer-uploaded receipt is not proof of settlement.
                    </p>
                  )}
                  {nextStatus === "Refunded" && (
                    <>
                      {order.paymentMethod === "wallet" ? (
                        <p className="rounded-lg bg-emerald-50 p-3 text-xs leading-5 text-emerald-900">
                          The refund will be credited to the customer’s wallet and recorded once in the ledger.
                        </p>
                      ) : (
                        <label className="block text-sm font-medium">External refund reference
                          <input required maxLength={120} value={refundReference} onChange={(event) => setRefundReference(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
                        </label>
                      )}
                      <label className="flex items-start gap-2 text-sm text-slate-700">
                        <input type="checkbox" checked={restock} onChange={(event) => setRestock(event.target.checked)} className="mt-1 accent-emerald-800" />
                        Restock returned/cancelled merchandise
                      </label>
                    </>
                  )}
                  <label className="block text-sm font-medium">Decision / audit note{["Confirmed", "Refunded"].includes(nextStatus) || (nextStatus === "Cancelled" && requiresEvidence) ? " (required)" : ""}
                    <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} rows={4} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" placeholder={nextStatus === "Confirmed" ? "Record how external payment was verified." : "Add relevant handling details."} />
                  </label>
                  <button disabled={saving} className="w-full rounded-xl bg-emerald-800 px-4 py-3 font-bold text-white disabled:opacity-50">{saving ? "Saving…" : `Set ${nextStatus}`}</button>
                </form>
              ) : (
                <div className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">No further status changes are available.</div>
              )}
              {order.refund?.reference && <section className="rounded-2xl bg-white p-5 text-sm shadow-sm"><h2 className="font-bold">Refund record</h2><p className="mt-2">Method: {order.refund.method === "wallet" ? "Wallet credit" : "External transfer"}</p><p>Reference: {order.refund.reference}</p><p>Amount: {money(order.refund.amountMinor / 100)}</p><p>Stock restocked: {order.refund.restocked ? "Yes" : "No"}</p><p className="mt-2 text-slate-500">{order.refund.note}</p></section>}
            </aside>
          </div>
        </div>
      </main>
    </>
  );
}
