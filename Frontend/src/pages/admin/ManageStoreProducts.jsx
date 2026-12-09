import { useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import AdminProductTabs from "../../components/AdminProductTabs";
import API from "../../services/api";
import { Archive, Package, Pencil, Plus, Power, Save, Trash2 } from "lucide-react";

const emptyForm = {
  name: "",
  category: "",
  description: "",
  images: [],
  price: "",
  stock: "0",
  sku: "",
  deliveryInfo: "",
  terms: "",
  status: "Draft",
};

const money = (amount) => `ETB ${Number(amount || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

export default function ManageStoreProducts() {
  const [products, setProducts] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadProducts = async () => {
    try {
      const { data } = await API.get("/marketplace/admin/products");
      setProducts(data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load store products.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { loadProducts(); }, []);
  useEffect(() => {
    let active = true;
    API.get("/admin/product-reviews")
      .then(({ data }) => { if (active) setReviews(data); })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load product reviews.");
      });
    return () => { active = false; };
  }, []);

  const setField = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const reset = () => { setEditingId(""); setForm(emptyForm); };

  const editProduct = (product) => {
    setEditingId(product._id);
    setForm({
      name: product.name || "",
      category: product.category || "",
      description: product.description || "",
      images: product.images || [],
      price: String(product.price ?? ""),
      stock: String(product.stock ?? 0),
      sku: product.sku || "",
      deliveryInfo: product.deliveryInfo || "",
      terms: product.terms || "",
      status: product.status || "Draft",
    });
    setError("");
    setNotice("");
  };

  const addImages = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    if (files.some((file) => !["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 1024 * 1024)) {
      setError("Choose only PNG, JPG, or WebP images no larger than 1 MB each.");
      return;
    }
    if (form.images.length + files.length > 5) {
      setError("A product can have up to five images.");
      return;
    }
    try {
      const encoded = await Promise.all(files.map((file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Unable to read one of the selected images."));
        reader.readAsDataURL(file);
      })));
      setError("");
      setField("images", [...form.images, ...encoded]);
    } catch (readError) {
      setError(readError.message);
    }
  };

  const saveProduct = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!form.images.length || form.images.length > 5) {
      setError("Upload one to five product images.");
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      category: form.category.trim(),
      description: form.description.trim(),
      images: form.images,
      price: form.price,
      stock: Number(form.stock),
      sku: form.sku.trim(),
      deliveryInfo: form.deliveryInfo.trim(),
      terms: form.terms.trim(),
      status: form.status,
    };
    try {
      const { data } = editingId
        ? await API.put(`/marketplace/admin/products/${editingId}`, payload)
        : await API.post("/marketplace/admin/products", payload);
      setProducts((current) => editingId
        ? current.map((product) => product._id === editingId ? data.product : product)
        : [data.product, ...current]);
      setNotice(data.message);
      reset();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to save product.");
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (product, status) => {
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/marketplace/admin/products/${product._id}/status`, { status });
      setProducts((current) => current.map((item) => item._id === product._id ? data.product : item));
      setNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to update product status.");
    }
  };

  const deleteProduct = async (product) => {
    if (!window.confirm(`Delete or archive "${product.name}"?`)) return;
    setError("");
    setNotice("");
    try {
      const { data } = await API.delete(`/marketplace/admin/products/${product._id}`);
      setProducts((current) => current.filter((item) => item._id !== product._id));
      setNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to delete product.");
    }
  };

  const moderateReview = async (review, status) => {
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/admin/product-reviews/${review._id}/status`, { status });
      setReviews((current) => current.filter((item) => item._id !== review._id));
      setNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to moderate product review.");
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen space-y-6 bg-[#f2f8f4] px-4 py-8 text-slate-900 md:ml-64 md:px-8">
        <AdminProductTabs />
        <header>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">Admin / Marketplace</p>
          <h1 className="mt-2 flex items-center gap-2 text-3xl font-extrabold"><Package className="h-7 w-7" /> Store Products</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">Manage physical products separately from investment cycles. Stock and prices are checked again by the server when a customer creates an order.</p>
        </header>
        {(error || notice) && <p role={error ? "alert" : "status"} className={`rounded-xl p-4 text-sm ${error ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-900"}`}>{error || notice}</p>}
        <div className="grid gap-6 xl:grid-cols-[minmax(320px,0.9fr)_1.1fr]">
          <form onSubmit={saveProduct} className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-lg font-bold">{editingId ? <Pencil className="h-5 w-5" /> : <Plus className="h-5 w-5" />}{editingId ? "Edit store product" : "Create store product"}</h2>
            <label className="block text-sm font-medium">Product name
              <input required maxLength={160} value={form.name} onChange={(event) => setField("name", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">Category
                <input required maxLength={80} value={form.category} onChange={(event) => setField("category", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </label>
              <label className="block text-sm font-medium">SKU
                <input required maxLength={40} value={form.sku} onChange={(event) => setField("sku", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </label>
              <label className="block text-sm font-medium">Price (ETB)
                <input type="number" required min="0.01" step="0.01" value={form.price} onChange={(event) => setField("price", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </label>
              <label className="block text-sm font-medium">Stock quantity
                <input type="number" required min="0" step="1" value={form.stock} onChange={(event) => setField("stock", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
              </label>
            </div>
            <label className="block text-sm font-medium">Description
              <textarea required maxLength={4000} rows={4} value={form.description} onChange={(event) => setField("description", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
            </label>
            <label className="block text-sm font-medium">Product images
              <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={addImages} className="mt-2 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-emerald-800 file:px-3 file:py-2 file:font-semibold file:text-white" />
              <span className="mt-1 block text-xs text-slate-500">Upload one to five PNG, JPG, or WebP files (up to 1 MB each). The first image is used as the cover.</span>
              {form.images.length > 0 && (
                <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {form.images.map((image, index) => (
                    <div key={index} className="relative overflow-hidden rounded-lg border border-slate-200">
                      <img src={image} alt={`Product image ${index + 1}`} className="h-20 w-full object-cover" />
                      <span className="block truncate px-1 py-1 text-[10px] text-slate-600">
                        {index === 0 ? "Cover image" : `Image ${index + 1}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setField("images", form.images.filter((_, imageIndex) => imageIndex !== index))}
                        aria-label={`Remove product image ${index + 1}`}
                        className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-rose-700 shadow"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </label>
            <label className="block text-sm font-medium">Delivery information
              <textarea maxLength={1000} rows={2} value={form.deliveryInfo} onChange={(event) => setField("deliveryInfo", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
            </label>
            <label className="block text-sm font-medium">Product terms
              <textarea maxLength={2000} rows={2} value={form.terms} onChange={(event) => setField("terms", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
            </label>
            <label className="block text-sm font-medium">Visibility
              <select value={form.status} onChange={(event) => setField("status", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                {["Draft", "Published", "Inactive"].map((status) => <option key={status}>{status}</option>)}
              </select>
            </label>
            <div className="flex gap-2">
              <button disabled={saving} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 font-bold text-white disabled:opacity-50"><Save className="h-4 w-4" />{saving ? "Saving…" : editingId ? "Save Changes" : "Create Product"}</button>
              {editingId && <button type="button" onClick={reset} className="rounded-xl border border-slate-200 px-4">Cancel</button>}
            </div>
          </form>

          <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold">Products ({products.length})</h2>
            {loading ? <p className="text-sm text-slate-500">Loading…</p> : products.map((product) => (
              <article key={product._id} className="flex flex-col gap-3 rounded-xl border border-slate-100 p-4 sm:flex-row sm:items-center">
                <img src={product.image} alt="" className="h-20 w-24 rounded-lg bg-emerald-50 object-cover" />
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold">{product.name}</h3>
                  <p className="text-xs text-slate-500">{product.category} · SKU {product.sku} · {money(product.price)} · {product.availableStock} available</p>
                  <p className={`mt-1 text-xs font-bold ${product.status === "Published" ? "text-emerald-700" : "text-amber-700"}`}>{product.status}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={() => editProduct(product)} aria-label="Edit store product" className="rounded-lg border border-slate-200 p-2"><Pencil className="h-4 w-4" /></button>
                  <button type="button" onClick={() => updateStatus(product, product.status === "Published" ? "Inactive" : "Published")} aria-label={product.status === "Published" ? "Unpublish product" : "Publish product"} className="rounded-lg border border-slate-200 p-2"><Power className="h-4 w-4" /></button>
                  {product.status !== "Archived" && <button type="button" onClick={() => updateStatus(product, "Archived")} aria-label="Archive product" className="rounded-lg border border-slate-200 p-2"><Archive className="h-4 w-4" /></button>}
                  <button type="button" onClick={() => deleteProduct(product)} aria-label="Delete product" className="rounded-lg border border-rose-100 p-2 text-rose-700"><Trash2 className="h-4 w-4" /></button>
                </div>
              </article>
            ))}
            {!loading && !products.length && <p className="text-sm text-slate-500">No store products have been created.</p>}
          </section>
        </div>
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold">Reviews awaiting moderation ({reviews.length})</h2>
          {reviews.map((review) => (
            <article key={review._id} className="rounded-xl border border-slate-100 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold">{review.productId?.name || "Product removed"}</h3>
                  <p className="text-xs text-slate-500">
                    {review.userId?.name || "Customer"} · Order {review.orderId?.orderId || review.orderId?._id || "—"} · {new Date(review.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <p className="font-bold text-amber-600" aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</p>
              </div>
              <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{review.comment}</p>
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" onClick={() => moderateReview(review, "Rejected")} className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-bold text-rose-700">Reject</button>
                <button type="button" onClick={() => moderateReview(review, "Published")} className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-bold text-white">Publish</button>
              </div>
            </article>
          ))}
          {!reviews.length && <p className="text-sm text-slate-500">No reviews are waiting for moderation.</p>}
        </section>
      </main>
    </>
  );
}
