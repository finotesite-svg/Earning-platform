import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { useStoreCart } from "../../context/StoreCartContext";
import { ArrowLeft, Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";

const money = (minor) => `ETB ${(Number(minor || 0) / 100).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

export default function Cart() {
  const { items, setQuantity, removeItem } = useStoreCart();
  const [products, setProducts] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!items.length) {
      setProducts({});
      setError("");
      return undefined;
    }
    setLoading(true);
    Promise.all(items.map(async (item) => {
      try {
        const { data } = await API.get(`/marketplace/products/${item.productId}`);
        return { productId: item.productId, product: data };
      } catch (requestError) {
        return {
          productId: item.productId,
          product: null,
          error: requestError.response?.data?.message || "A product could not be verified.",
        };
      }
    }))
      .then((results) => {
        if (!active) return;
        setProducts(Object.fromEntries(results.map(({ productId, product }) => [productId, product])));
        setError(results.find((result) => result.error)?.error || "");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [items]);

  const lines = items.map((item) => ({
    ...item,
    product: products[item.productId],
    unitMinor: Math.round(Number(products[item.productId]?.price || 0) * 100),
  }));
  const totalQuantity = items.reduce((total, item) => total + item.quantity, 0);
  const subtotalMinor = lines.reduce((total, item) => total + item.unitMinor * item.quantity, 0);
  const hasInvalidStock = lines.some((line) =>
    !line.product ||
    line.product.availableStock != null && line.quantity > line.product.availableStock,
  );
  const changeQuantity = (line, value) => {
    if (line.product && line.product.availableStock != null && value > line.product.availableStock) {
      setError(`Only ${line.product.availableStock} units of ${line.product.name} are available.`);
      return;
    }
    setError("");
    setQuantity(line.productId, value);
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] px-4 pb-28 pt-6 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <Link to="/products" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-900"><ArrowLeft className="h-4 w-4" /> Continue Shopping</Link>
          <h1 className="mt-4 text-3xl font-extrabold text-slate-900">Shopping Cart</h1>
          {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
          {loading && <p className="mt-4 text-sm text-slate-500">Checking product availability…</p>}
          {!items.length ? (
            <section className="mt-6 rounded-2xl bg-white p-10 text-center shadow-sm">
              <ShoppingCart className="mx-auto h-10 w-10 text-emerald-700" />
              <h2 className="mt-3 font-bold">Your cart is empty</h2>
              <Link to="/products" className="mt-4 inline-flex rounded-xl bg-emerald-800 px-5 py-3 font-bold text-white">Browse products</Link>
            </section>
          ) : (
            <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
              <section className="space-y-3">
                {lines.map((line) => (
                  <article key={line.productId} className="flex flex-col gap-4 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm sm:flex-row">
                    <div className="h-28 w-full overflow-hidden rounded-xl bg-emerald-50 sm:w-36">
                      {line.product?.image && <img src={line.product.image} alt={line.product.name} className="h-full w-full object-cover" />}
                    </div>
                    <div className="flex flex-1 flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div>
                        <p className="text-xs font-semibold uppercase text-emerald-800">{line.product?.category || "Unavailable"}</p>
                        <h2 className="font-bold text-slate-900">{line.product?.name || "Product unavailable"}</h2>
                        <p className="mt-1 text-sm text-slate-500">{money(line.unitMinor)} each</p>
                        {line.product && <p className="mt-1 text-xs text-slate-500">{line.product.availableStock == null ? "Unlimited stock" : `${line.product.availableStock} currently available`}</p>}
                      </div>
                      <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                        <div className="flex items-center rounded-lg border border-slate-200">
                          <button type="button" onClick={() => changeQuantity(line, line.quantity - 1)} className="p-2" aria-label="Decrease quantity"><Minus className="h-4 w-4" /></button>
                          <span className="min-w-8 text-center text-sm font-bold">{line.quantity}</span>
                          <button type="button" disabled={!line.product || line.product.availableStock != null && line.quantity >= line.product.availableStock} onClick={() => changeQuantity(line, line.quantity + 1)} className="p-2 disabled:opacity-40" aria-label="Increase quantity"><Plus className="h-4 w-4" /></button>
                        </div>
                        <div className="flex items-center gap-3">
                          <strong className="text-emerald-900">{money(line.unitMinor * line.quantity)}</strong>
                          <button type="button" onClick={() => removeItem(line.productId)} aria-label="Remove item" className="rounded-lg p-2 text-rose-700 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </section>
              <aside className="h-fit rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Order Summary</h2>
                <p className="mt-4 flex justify-between text-sm text-slate-600"><span>Items</span><span>{totalQuantity}</span></p>
                <p className="mt-2 flex justify-between text-sm text-slate-600"><span>Subtotal</span><span>{money(subtotalMinor)}</span></p>
                <p className="mt-2 flex justify-between text-sm text-slate-600"><span>Additional charges</span><span>None configured</span></p>
                <div className="my-4 border-t border-slate-100 pt-4">
                  <p className="flex justify-between font-bold text-slate-900"><span>Total</span><span>{money(subtotalMinor)}</span></p>
                </div>
                <p className="mb-4 text-xs leading-5 text-slate-500">Stock and current prices will be checked again when the order is submitted.</p>
                <Link
                  to="/checkout"
                  aria-disabled={hasInvalidStock || loading}
                  onClick={(event) => {
                    if (hasInvalidStock || loading) {
                      event.preventDefault();
                      setError("Update unavailable items or quantities before checkout.");
                    }
                  }}
                  className={`block rounded-xl px-4 py-3 text-center font-bold text-white ${hasInvalidStock || loading ? "pointer-events-none bg-slate-400" : "bg-emerald-800 hover:bg-emerald-900"}`}
                >
                  Proceed to Checkout
                </Link>
              </aside>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
