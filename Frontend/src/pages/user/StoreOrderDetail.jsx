import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { ArrowLeft, CheckCircle2, Copy, MessageCircle, Package, Upload } from "lucide-react";

const money = (amount) => `ETB ${Number(amount || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const allowedTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export default function StoreOrderDetail() {
  const { id } = useParams();
  const location = useLocation();
  const [order, setOrder] = useState(null);
  const [reference, setReference] = useState("");
  const [evidence, setEvidence] = useState("");
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [complaintProductId, setComplaintProductId] = useState("");
  const [complaintMessage, setComplaintMessage] = useState("");
  const [complaintNotice, setComplaintNotice] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(location.state?.created ? "Order placed and paid from your wallet. The store will now prepare your items." : "");

  const loadOrder = useCallback(async () => {
    try {
      const { data } = await API.get(`/marketplace/orders/${id}`);
      setOrder(data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load order details.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { loadOrder(); }, [loadOrder]);

  const chooseEvidence = (event) => {
    const file = event.target.files?.[0];
    setError("");
    setEvidence("");
    setFileName("");
    if (!file) return;
    if (!allowedTypes.includes(file.type) || file.size > 1024 * 1024) {
      setError("Choose a JPG, PNG, WebP, or PDF receipt no larger than 1 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setEvidence(String(reader.result || ""));
      setFileName(file.name);
    };
    reader.onerror = () => setError("Unable to read the selected payment receipt.");
    reader.readAsDataURL(file);
  };

  const submitEvidence = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!reference.trim() || !evidence || !fileName) {
      setError("Enter the transfer reference and attach payment evidence.");
      return;
    }
    setSaving(true);
    try {
      const { data } = await API.post(`/marketplace/orders/${id}/payment-evidence`, {
        reference: reference.trim(),
        evidence,
        fileName,
      });
      setOrder(data.order);
      setNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to submit payment evidence.");
    } finally {
      setSaving(false);
    }
  };

  const cancelOrder = async () => {
    if (!window.confirm("Cancel this order? Its stock reservation will be released.")) return;
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const { data } = await API.post(`/marketplace/orders/${id}/cancel`);
      setOrder(data.order);
      setNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to cancel order.");
    } finally {
      setSaving(false);
    }
  };

  const submitProductIssue = async (event) => {
    event.preventDefault();
    const item = order.items.find((orderItem) => String(orderItem.productId) === complaintProductId);
    if (!item || !complaintMessage.trim()) {
      setError("Select an order item and describe the product issue.");
      return;
    }
    setError("");
    setComplaintNotice("");
    setSaving(true);
    try {
      const { data } = await API.post("/support/tickets", {
        orderId: order._id,
        subject: `Product issue: ${item.name}`,
        message: complaintMessage.trim(),
      });
      setComplaintMessage("");
      setComplaintNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to submit product issue.");
    } finally {
      setSaving(false);
    }
  };

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice("Copied to clipboard.");
    } catch {
      setError("Clipboard access is unavailable. Select and copy the displayed value.");
    }
  };

  if (loading) return <><Navbar /><main className="min-h-screen bg-[#f2f8f4] p-8 text-center text-slate-500">Loading order…</main></>;
  if (!order) return <><Navbar /><main className="min-h-screen bg-[#f2f8f4] p-8"><p role="alert" className="mx-auto max-w-xl rounded-xl bg-rose-50 p-4 text-rose-800">{error || "Order not found."}</p></main></>;

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] px-4 pb-28 pt-6 sm:px-6">
        <div className="mx-auto max-w-5xl">
          <Link to="/orders" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-900"><ArrowLeft className="h-4 w-4" /> My Orders</Link>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-emerald-800">Order {order.orderId}</p>
              <h1 className="mt-1 text-3xl font-extrabold text-slate-900">Order Details</h1>
              <p className="mt-2 text-sm text-slate-500">Placed {new Date(order.createdAt).toLocaleString()}</p>
            </div>
            <span className="rounded-full bg-emerald-100 px-4 py-2 text-sm font-bold text-emerald-900">{order.status}</span>
          </div>
          {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
          {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">{notice}</p>}
          <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_360px]">
            <div className="space-y-5">
              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Items</h2>
                <div className="mt-4 divide-y divide-slate-100">
                  {order.items.map((item) => (
                    <div key={`${item.productId}-${item.sku}`} className="flex items-center gap-3 py-3">
                      <img src={item.image} alt="" className="h-14 w-16 rounded-lg bg-emerald-50 object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900">{item.name}</p>
                        <p className="text-sm text-slate-500">SKU {item.sku} · Qty {item.quantity} · {money(item.unitPrice)}</p>
                        {item.terms && <p className="mt-1 text-xs text-slate-500">Terms at purchase: {item.terms}</p>}
                        {item.deliveryInfo && <p className="mt-1 text-xs text-slate-500">Fulfillment terms: {item.deliveryInfo}</p>}
                      </div>
                      <strong className="text-sm text-slate-900">{money(item.lineTotal)}</strong>
                    </div>
                  ))}
                </div>
                <div className="mt-3 space-y-2 border-t border-slate-100 pt-4 text-sm">
                  <p className="flex justify-between text-slate-600"><span>Subtotal</span><span>{money(order.subtotal)}</span></p>
                  <p className="flex justify-between font-extrabold text-slate-900"><span>Total</span><span>{money(order.total)}</span></p>
                  {Number(order.vipCommissionAmountMinor || 0) > 0 && (
                    <p className="flex justify-between text-amber-800">
                      <span>VIP store cashback{order.vipCommissionReversedAt ? " (reversed)" : ""}</span>
                      <span>{money(Number(order.vipCommissionAmountMinor) / 100)}</span>
                    </p>
                  )}
                </div>
              </section>
              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Progress</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Payment: {order.paymentMethod === "wallet" ? "Wallet · " : ""}
                  {order.paymentStatus} · Fulfillment: {order.fulfillmentMethod}
                </p>
                <ol className="mt-4 space-y-4 border-l-2 border-emerald-100 pl-5">
                  {order.statusHistory.map((entry, index) => (
                    <li key={`${entry.status}-${entry.createdAt}-${index}`} className="relative">
                      <span className="absolute -left-[1.65rem] top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-100 text-emerald-800"><CheckCircle2 className="h-3 w-3" /></span>
                      <p className="font-semibold text-slate-900">{entry.status}</p>
                      <p className="text-xs text-slate-500">{new Date(entry.createdAt).toLocaleString()} · {entry.actorRole}</p>
                      {entry.note && <p className="mt-1 text-sm text-slate-600">{entry.note}</p>}
                    </li>
                  ))}
                </ol>
              </section>
              {order.paymentEvidence && (
                <section className="rounded-2xl bg-white p-5 shadow-sm">
                  <h2 className="font-bold text-slate-900">Submitted payment evidence</h2>
                  <p className="mt-1 text-sm text-slate-500">Reference: {order.paymentReference} · {order.paymentEvidenceName}</p>
                  {order.paymentEvidence.startsWith("data:application/pdf") ? (
                    <a href={order.paymentEvidence} target="_blank" rel="noreferrer" className="mt-3 inline-block font-semibold text-emerald-800 underline">View PDF receipt</a>
                  ) : (
                    <img src={order.paymentEvidence} alt="Submitted payment receipt" className="mt-3 max-h-80 rounded-xl border border-slate-100 object-contain" />
                  )}
                </section>
              )}
            </div>
            <aside className="space-y-5">
              {order.paymentMethod === "wallet" && order.paymentStatus === "Refunded" && (
                <section className="rounded-2xl border border-sky-200 bg-sky-50 p-5 text-sm text-sky-950">
                  <h2 className="font-bold">Wallet refund recorded</h2>
                  <p className="mt-1">{money(Number(order.refund?.amountMinor || 0) / 100)} was credited to your wallet.</p>
                </section>
              )}
              {order.paymentMethod === "wallet" && order.paymentStatus === "Verified" && (
                <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">
                  <h2 className="font-bold">Wallet payment complete</h2>
                  <p className="mt-1">{money(order.total)} was debited when you placed this order.</p>
                </section>
              )}
              {order.status === "Payment Pending" && order.paymentStatus === "Pending" && (
                <form onSubmit={submitEvidence} className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
                  <h2 className="text-lg font-bold text-slate-900">Manual payment</h2>
                  <p className="mt-1 text-sm text-slate-600">Transfer exactly {money(order.total)} using your selected method. This order remains unpaid until an administrator checks the receipt.</p>
                  <div className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm">
                    <p className="font-bold text-emerald-950">{order.paymentMethod === "bank" ? "CBE Bank Transfer" : "Telebirr"}</p>
                    <p className="mt-2 text-slate-600">Recipient</p>
                    <p className="font-semibold text-slate-900">{order.paymentRecipient.accountName}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <code className="flex-1 select-all break-all text-slate-900">{order.paymentRecipient.accountNumber}</code>
                      <button type="button" onClick={() => copyText(order.paymentRecipient.accountNumber)} aria-label="Copy recipient account number" className="rounded-lg bg-white p-2 text-emerald-900"><Copy className="h-4 w-4" /></button>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <span className="text-slate-600">Order ID</span>
                      <code className="select-all font-semibold text-slate-900">{order.orderId}</code>
                      <button type="button" onClick={() => copyText(order.orderId)} aria-label="Copy order ID" className="rounded-lg bg-white p-2 text-emerald-900"><Copy className="h-4 w-4" /></button>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">Use the order ID as your transfer note/reference when supported.</p>
                  </div>
                  <label className="mt-4 block text-sm font-medium text-slate-700">Payment transaction reference
                    <input required maxLength={120} value={reference} onChange={(event) => setReference(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
                  </label>
                  <label className="mt-3 block text-sm font-medium text-slate-700">Receipt image or PDF (max 1 MB)
                    <input required type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={chooseEvidence} className="mt-1 block w-full text-sm" />
                    {fileName && <span className="mt-1 block text-xs text-emerald-800">{fileName}</span>}
                  </label>
                  <button disabled={saving} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 font-bold text-white disabled:opacity-50">
                    <Upload className="h-4 w-4" /> {saving ? "Submitting…" : "Submit for verification"}
                  </button>
                  <button type="button" disabled={saving} onClick={cancelOrder} className="mt-2 w-full rounded-xl border border-rose-200 px-4 py-3 text-sm font-semibold text-rose-700 disabled:opacity-50">Cancel order</button>
                </form>
              )}
              {order.fulfillmentMethod === "delivery" && order.deliveryAddress && (
                <section className="rounded-2xl bg-white p-5 shadow-sm">
                  <h2 className="font-bold text-slate-900">Delivery details</h2>
                  <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{order.deliveryAddress}</p>
                </section>
              )}
              <form onSubmit={submitProductIssue} className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
                <h2 className="flex items-center gap-2 font-bold text-slate-900"><MessageCircle className="h-4 w-4 text-amber-700" /> Report a product issue</h2>
                <p className="mt-1 text-sm text-slate-600">Your report will be linked to order {order.orderId} and sent to the support team.</p>
                <label className="mt-3 block text-sm font-medium text-slate-700">Order item
                  <select required value={complaintProductId} onChange={(event) => setComplaintProductId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                    <option value="">Select a product</option>
                    {order.items.map((item) => <option key={String(item.productId)} value={String(item.productId)}>{item.name}</option>)}
                  </select>
                </label>
                <label className="mt-3 block text-sm font-medium text-slate-700">Describe the issue
                  <textarea required maxLength={4000} rows={3} value={complaintMessage} onChange={(event) => setComplaintMessage(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
                </label>
                {complaintNotice && <p role="status" className="mt-2 text-sm text-emerald-800">{complaintNotice}</p>}
                <button disabled={saving} className="mt-3 w-full rounded-xl bg-amber-700 px-4 py-3 font-bold text-white disabled:opacity-50">
                  {saving ? "Sending…" : "Send issue to support"}
                </button>
              </form>
              <Link to="/products" className="flex items-center justify-center gap-2 rounded-xl border border-emerald-800/20 bg-white px-4 py-3 font-semibold text-emerald-900"><Package className="h-4 w-4" /> Continue shopping</Link>
            </aside>
          </div>
        </div>
      </main>
    </>
  );
}
