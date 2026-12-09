import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { useAuth } from "../../context/useAuth";
import { useStoreCart } from "../../context/StoreCartContext";
import { ArrowLeft, LoaderCircle, ShieldCheck } from "lucide-react";

const money = (minor) => `ETB ${(Number(minor || 0) / 100).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

export default function Checkout() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { items, clearCart } = useStoreCart();
  const [products, setProducts] = useState([]);
  const [walletBalance, setWalletBalance] = useState(Number(user?.balance || 0));
  const [fulfillmentMethod, setFulfillmentMethod] = useState("collection");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      API.get("/users/me"),
      Promise.all(items.map((item) => API.get(`/marketplace/products/${item.productId}`)
        .then(({ data }) => ({ ...data, quantity: item.quantity }))
        .catch(() => null))),
    ])
      .then(([profileResponse, productResults]) => {
        if (!active) return;
        const profile = profileResponse.data.user || profileResponse.data;
        setWalletBalance(Number(profile.balance || 0));
        setProducts(productResults.filter(Boolean));
        if (productResults.some((product) => !product)) {
          setError("Some products could not be verified or are no longer available. Return to the cart and update it.");
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load checkout details.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [items]);

  const lines = products.map((product) => ({
    ...product,
    lineMinor: Math.round(Number(product.price) * 100) * product.quantity,
  }));
  const subtotalMinor = lines.reduce((sum, item) => sum + item.lineMinor, 0);
  const walletCoversOrder = walletBalance >= subtotalMinor / 100;
  const stockInvalid = lines.some((product) =>
    product.availableStock != null && product.quantity > product.availableStock,
  );
  const canSubmit = !loading &&
    !submitting &&
    items.length > 0 &&
    products.length === items.length &&
    !stockInvalid &&
    walletCoversOrder &&
    acceptedTerms &&
    (fulfillmentMethod !== "delivery" || deliveryAddress.trim().length >= 8);

  const submitOrder = async (event) => {
    event.preventDefault();
    setError("");
    if (!canSubmit) {
      setError("Complete the required checkout details and confirm stock availability.");
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await API.post("/marketplace/orders", {
        items: items.map(({ productId, quantity }) => ({ productId, quantity })),
        fulfillmentMethod,
        deliveryAddress: fulfillmentMethod === "delivery" ? deliveryAddress.trim() : "",
        acceptedTerms,
      });
      clearCart();
      navigate(`/orders/${data.order._id}`, { state: { created: true } });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to create order.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <><Navbar /><main className="min-h-screen bg-[#f2f8f4] p-8 text-center text-slate-500">Loading checkout…</main></>;
  }

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] px-4 pb-28 pt-6 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <Link to="/cart" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-900"><ArrowLeft className="h-4 w-4" /> Back to Cart</Link>
          <h1 className="mt-4 text-3xl font-extrabold text-slate-900">Checkout</h1>
          {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
          <form onSubmit={submitOrder} className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
            <section className="space-y-5">
              <div className="rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Customer</h2>
                <p className="mt-2 text-sm text-slate-600">{user?.name || "Account holder"}</p>
                <p className="text-sm text-slate-600">{user?.phone || "Phone on file"}</p>
              </div>
              <div className="rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Fulfillment</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {[
                    ["collection", "Collection"],
                    ["delivery", "Delivery"],
                  ].map(([value, label]) => (
                    <label key={value} className={`cursor-pointer rounded-xl border p-4 ${fulfillmentMethod === value ? "border-emerald-700 bg-emerald-50" : "border-slate-200"}`}>
                      <input type="radio" name="fulfillment" value={value} checked={fulfillmentMethod === value} onChange={() => setFulfillmentMethod(value)} className="mr-2 accent-emerald-800" />
                      <span className="font-semibold">{label}</span>
                    </label>
                  ))}
                </div>
                {fulfillmentMethod === "delivery" && (
                  <label className="mt-4 block text-sm font-medium text-slate-700">
                    Delivery address and contact notes
                    <textarea required minLength={8} maxLength={1000} rows={3} value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-3" />
                    <span className="mt-1 block text-xs text-slate-500">Delivery availability and any additional costs will be confirmed by the store before fulfillment.</span>
                  </label>
                )}
              </div>
              <div className="rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Pay with your wallet</h2>
                <p className="mt-1 text-sm text-slate-600">The total is debited when you place the order, and the order is then sent to the store for fulfillment.</p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 p-4 text-sm">
                  <span className="text-slate-600">Available balance</span>
                  <strong className="text-lg text-emerald-900">{money(Math.round(walletBalance * 100))}</strong>
                </div>
                {!walletCoversOrder && (
                  <p className="mt-3 text-sm text-rose-700">
                    Your wallet is short by {money(Math.round((subtotalMinor / 100 - walletBalance) * 100))}.{" "}
                    <Link to="/recharge" className="font-bold underline">Recharge your wallet</Link> before checking out.
                  </p>
                )}
              </div>
              <label className="flex items-start gap-3 rounded-2xl bg-white p-5 text-sm text-slate-700 shadow-sm">
                <input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} className="mt-1 accent-emerald-800" />
                <span>I authorize payment from my wallet for this order. The store will handle delivery or collection according to the product terms.</span>
              </label>
            </section>
            <aside className="h-fit rounded-2xl bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">Order Summary</h2>
              <div className="mt-4 space-y-3">
                {lines.map((product) => (
                  <div key={product._id} className="flex gap-3 text-sm">
                    <img src={product.image} alt="" className="h-12 w-14 rounded-lg bg-emerald-50 object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-800">{product.name} × {product.quantity}</p>
                      <p className="text-slate-500">ETB {(product.lineMinor / 100).toFixed(2)}</p>
                      {product.terms && <p className="mt-1 line-clamp-2 text-xs text-slate-500">Terms: {product.terms}</p>}
                    </div>
                  </div>
                ))}
              </div>
              {stockInvalid && <p role="alert" className="mt-3 text-sm text-rose-700">One or more quantities exceed available stock.</p>}
              <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-sm">
                <p className="flex justify-between text-slate-600"><span>Subtotal</span><span>{money(subtotalMinor)}</span></p>
                <p className="flex justify-between text-slate-600"><span>Additional charges</span><span>None configured</span></p>
                <p className="flex justify-between text-base font-extrabold text-slate-900"><span>Total</span><span>{money(subtotalMinor)}</span></p>
              </div>
              <p className="mt-4 flex gap-2 text-xs leading-5 text-slate-500"><ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" /> Prices and stock are revalidated by the server before order creation.</p>
              <button type="submit" disabled={!canSubmit} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 font-bold text-white disabled:cursor-not-allowed disabled:bg-slate-300">
                {submitting && <LoaderCircle className="h-4 w-4 animate-spin" />}
                {submitting ? "Placing order…" : `Pay ${money(subtotalMinor)} and place order`}
              </button>
            </aside>
          </form>
        </div>
      </main>
    </>
  );
}
