import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../../components/Navbar";
import MarketplaceTypeTabs from "../../components/MarketplaceTypeTabs";
import API from "../../services/api";
import { useStoreCart } from "../../context/StoreCartContext";
import { ArrowRight, Package, Search, ShoppingCart } from "lucide-react";

const money = (amount) => `ETB ${Number(amount || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

export default function Products() {
  const navigate = useNavigate();
  const { addItem } = useStoreCart();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    API.get("/marketplace/products/categories")
      .then(({ data }) => setCategories(data))
      .catch((requestError) => setError(
        requestError.response?.data?.message || "Unable to load product categories.",
      ));
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    API.get("/marketplace/products", { params: { category, search: search.trim() || undefined } })
      .then(({ data }) => {
        if (active) {
          setProducts(data);
          setError("");
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load products.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [category, search]);

  const addAndCheckout = (product) => {
    if (product.availableStock != null && product.availableStock < 1) return;
    addItem(product._id, 1);
    navigate("/checkout");
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] px-4 pb-28 pt-6 text-[#173c2d] sm:px-6 lg:px-10">
        <div className="mx-auto max-w-7xl">
          <MarketplaceTypeTabs />
          <header className="mb-6 flex items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-emerald-800">Earning Platform / Marketplace</p>
              <h1 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">Our Products</h1>
              <p className="mt-2 text-sm text-slate-600">Browse available products. Prices and stock are provided by the store.</p>
            </div>
            <Link to="/cart" className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-emerald-800/20 bg-white px-3 py-2.5 text-sm font-semibold text-emerald-900 shadow-sm sm:px-4 sm:py-3 sm:text-base">
              <ShoppingCart className="h-5 w-5" /> Cart
            </Link>
          </header>
          <div className="mb-4 flex justify-end">
            <Link to="/orders" className="text-sm font-semibold text-emerald-800 underline underline-offset-4">View my orders</Link>
          </div>

          <label className="relative block">
            <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search products..."
              className="w-full rounded-2xl border border-slate-200 bg-white py-3.5 pl-12 pr-4 text-slate-900 shadow-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            />
          </label>

          <nav className="mt-5 flex gap-2 overflow-x-auto pb-2" aria-label="Product categories">
            {["all", ...categories].map((item) => (
              <button
                type="button"
                key={item}
                onClick={() => setCategory(item)}
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${
                  category === item
                    ? "bg-emerald-800 text-white"
                    : "border border-emerald-900/10 bg-white text-slate-600 hover:bg-emerald-50"
                }`}
              >
                {item === "all" ? "All Products" : item}
              </button>
            ))}
          </nav>

          {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
          {loading ? (
            <div className="grid gap-5 pt-5 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((item) => <div key={item} className="h-80 animate-pulse rounded-2xl bg-white" />)}
            </div>
          ) : products.length ? (
            <section className="grid gap-5 pt-5 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => (
                <article key={product._id} className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
                  <Link to={`/products/${product._id}`} className="block">
                    <div className="relative h-52 bg-emerald-50">
                      <img src={product.image} alt={product.name} className="h-full w-full object-cover" loading="lazy" />
                      <span className={`absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-bold ${
                        product.availableStock == null || product.availableStock > 0 ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
                      }`}>
                        {product.availableStock == null
                          ? "Unlimited stock"
                          : product.availableStock > 0 ? "In stock" : "Out of stock"}
                      </span>
                    </div>
                    <div className="p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">{product.category}</p>
                      <h2 className="mt-1 line-clamp-1 text-lg font-bold text-slate-900">{product.name}</h2>
                      <p className="mt-1 line-clamp-2 min-h-10 text-sm text-slate-500">{product.description}</p>
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <span className="text-lg font-extrabold text-emerald-800">{money(product.price)}</span>
                        <span className="text-xs text-slate-500">
                          {product.availableStock == null
                            ? "Unlimited"
                            : product.availableStock > 0 ? `${product.availableStock} available` : "Unavailable"}
                        </span>
                      </div>
                    </div>
                  </Link>
                  <div className="grid grid-cols-2 gap-2 px-4 pb-4">
                    <Link to={`/products/${product._id}`} className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-800/20 px-3 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50">
                      Details <ArrowRight className="h-4 w-4" />
                    </Link>
                    <button type="button" disabled={product.availableStock != null && product.availableStock < 1} onClick={() => addAndCheckout(product)}
                      className="rounded-lg bg-emerald-800 px-3 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:bg-slate-300">
                      Order now
                    </button>
                  </div>
                </article>
              ))}
            </section>
          ) : (
            <div className="mt-8 rounded-2xl border border-dashed border-emerald-900/20 bg-white p-10 text-center">
              <Package className="mx-auto h-10 w-10 text-emerald-700" />
              <h2 className="mt-3 font-bold">No products found</h2>
              <p className="mt-1 text-sm text-slate-500">Try another search or category.</p>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
