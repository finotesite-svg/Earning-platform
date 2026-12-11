import { useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import AdminProductTabs from "../../components/AdminProductTabs";
import API from "../../services/api";
import { AlertTriangle, Package, Pencil, Plus, Power } from "lucide-react";

const money = (value) => `ETB ${Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const emptyForm = {
  name: "",
  description: "",
  image: "",
  price: "",
  dailyTaskCap: "",
  totalCap: "",
  durationDays: "",
  maxTasksPerDay: "",
  rewardMultiplier: "1",
  referralBonusType: "none",
  referralBonusValue: "0",
  minimumRechargeBalance: "0",
  category: "general",
  businessActivity: "",
  businessEvidenceUrl: "",
  termsUrl: "",
  termsReviewed: false,
  isActive: false,
};

const diligenceFileTypes = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
const maxDiligenceFileSize = 2 * 1024 * 1024;
const reviewSensitiveFields = [
  "price",
  "dailyTaskCap",
  "totalCap",
  "durationDays",
  "maxTasksPerDay",
  "rewardMultiplier",
  "referralBonusType",
  "referralBonusValue",
  "minimumRechargeBalance",
  "businessActivity",
  "businessEvidenceUrl",
  "termsUrl",
];

export default function ManageInvestmentProducts() {
  const [products, setProducts] = useState([]);
  const [productFilter, setProductFilter] = useState("all");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [imagePreviewFailed, setImagePreviewFailed] = useState(false);

  useEffect(() => {
    let active = true;
    API.get("/products/admin/products")
      .then(({ data }) => {
        if (active) setProducts(data);
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.message || "Unable to load investment products.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const setField = (field, value) => {
    if (field === "image") setImagePreviewFailed(false);
    setForm((current) => {
      const updated = { ...current, [field]: value };
      if (
        reviewSensitiveFields.includes(field) &&
        String(current[field]) !== String(value)
      ) {
        updated.termsReviewed = false;
        updated.isActive = false;
      }
      if (field === "termsReviewed" && !value) updated.isActive = false;
      return updated;
    });
  };

  const reset = () => {
    setEditingId("");
    setForm(emptyForm);
    setImagePreviewFailed(false);
  };

  const editProduct = (product) => {
    setEditingId(product._id);
    setImagePreviewFailed(false);
    setForm({
      name: product.name || "",
      description: product.description || "",
      image: product.image || "",
      price: String((product.taskPlanPriceMinor ?? Math.round(Number(product.price || 0) * 100)) / 100),
      dailyTaskCap: String(Number(product.dailyTaskCapMinor || 0) / 100 || ""),
      totalCap: product.totalCapIsDerived
        ? ""
        : String(Number(product.totalCapMinor || 0) / 100 || ""),
      durationDays: String(product.durationDays ?? ""),
      maxTasksPerDay: product.maxTasksPerDay == null ? "" : String(product.maxTasksPerDay),
      rewardMultiplier: String(product.rewardMultiplier ?? 1),
      referralBonusType: product.referralBonusType || "none",
      referralBonusValue: String(product.referralBonusType === "percent"
        ? Number(product.referralBonusRateBps || 0) / 100
        : Number(product.referralBonusFixedMinor || 0) / 100),
      minimumRechargeBalance: String(product.minimumRechargeBalance ?? 0),
      category: product.category || "general",
      businessActivity: product.businessActivity || "",
      businessEvidenceUrl: product.businessEvidenceUrl || "",
      termsUrl: product.termsUrl || "",
      termsReviewed: Boolean(product.termsReviewedAt),
      isActive: Boolean(product.isActive),
    });
  };

  const uploadDiligenceFile = (field, event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!diligenceFileTypes.includes(file.type) || file.size > maxDiligenceFileSize) {
      setError("Choose a PDF, PNG, JPG, or WebP file no larger than 2 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setError("");
      setForm((current) => ({
        ...current,
        [field]: String(reader.result || ""),
        termsReviewed: false,
        isActive: false,
      }));
    };
    reader.onerror = () => setError("Unable to read the selected review document.");
    reader.readAsDataURL(file);
  };

  const clearDiligenceFile = (field) => {
    setForm((current) => ({
      ...current,
      [field]: "",
      termsReviewed: false,
      isActive: false,
    }));
  };

  const saveProduct = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    const payload = {
      ...form,
      price: Number(form.price),
      minimumRechargeBalance: Number(form.minimumRechargeBalance || 0),
      isActive: form.isActive,
    };
    try {
      const { data } = editingId
        ? await API.patch(`/products/admin/products/${editingId}`, payload)
        : await API.post("/products/admin/products", payload);
      setProducts((current) => editingId
        ? current.map((product) => product._id === editingId ? data.product : product)
        : [data.product, ...current]);
      setNotice(data.product.isActive
        ? "Task plan saved and active."
        : "Task plan saved as inactive. Complete its review and explicitly activate it when ready.");
      reset();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to save product.");
    } finally {
      setSaving(false);
    }
  };

  const toggleProduct = async (product) => {
    setError("");
    try {
      const { data } = await API.patch(`/products/admin/products/${product._id}`, {
        isActive: !product.isActive,
      });
      setProducts((current) => current.map((item) =>
        item._id === product._id ? data.product : item,
      ));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to change product status.");
    }
  };

  const activeProducts = products.filter((product) => product.isActive);
  const unreviewedProducts = products.filter((product) => !product.termsReviewedAt);
  const visibleProducts = products.filter((product) => {
    if (productFilter === "active") return product.isActive;
    if (productFilter === "inactive") return !product.isActive;
    if (productFilter === "unreviewed") return !product.termsReviewedAt;
    return true;
  });
  const previewTotalCap = form.totalCap === ""
    ? Number(form.dailyTaskCap || 0) * Number(form.durationDays || 0)
    : Number(form.totalCap || 0);
  const earningsMultiple = Number(form.price) > 0
    ? previewTotalCap / Number(form.price)
    : 0;
  const invalidTotalCap =
    Number(form.dailyTaskCap) > 0 &&
    Number(form.durationDays) > 0 &&
    previewTotalCap < Number(form.dailyTaskCap);

  return (
    <>
      <Navbar />
      <main className="min-h-screen space-y-6 bg-[#f3f5f1] px-4 py-8 text-[#18271f] md:ml-64 md:px-8">
        <AdminProductTabs />
        <header>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">Admin / Products</p>
          <h1 className="mt-2 flex items-center gap-2 text-3xl font-bold">
          <Package className="h-7 w-7" />             Task plan management
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Configure the price, earning limits, duration, and direct referral bonus for new plan purchases.
          </p>
          <div className="mt-4 flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <p>
              Task rewards are paid only after approval and are limited by the buyer's daily and total plan caps.
              The listed maximum is a ceiling, not an automatic or guaranteed credit. New plans remain inactive until an admin records
              underlying activity, HTTPS evidence, and reviewed terms.
            </p>
          </div>
        </header>

        {(error || notice) && (
          <p role={error ? "alert" : "status"} className={`rounded-xl p-4 text-sm ${error ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800"}`}>
            {error || notice}
          </p>
        )}

        <div className="grid gap-6 xl:grid-cols-[minmax(320px,0.9fr)_1.1fr]">
          <form onSubmit={saveProduct} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              {editingId ? <Pencil className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
              {editingId ? "Edit task plan template" : "Create task plan template"}
            </h2>
            <label className="block text-sm font-medium">
              Product name
              <input required maxLength={160} value={form.name} onChange={(event) => setField("name", event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="block text-sm font-medium">
              Description
              <textarea required maxLength={2000} rows={3} value={form.description} onChange={(event) => setField("description", event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="block text-sm font-medium">
              Product image upload (PNG, JPG, or WebP; max 1 MB)
              <input required={!form.image} type="file" accept="image/png,image/jpeg,image/webp" className="mt-2 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-emerald-800 file:px-3 file:py-2 file:font-semibold file:text-white"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
                    setError("Choose a PNG, JPEG, or WebP product image.");
                    event.target.value = "";
                    return;
                  }
                  if (file.size > 1024 * 1024) {
                    setError("Product image must be 1 MB or smaller.");
                    event.target.value = "";
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => {
                    setError("");
                    setField("image", String(reader.result || ""));
                  };
                  reader.onerror = () => setError("Unable to read product image.");
                  reader.readAsDataURL(file);
                }} />
              {form.image && (
                <img
                  src={form.image}
                  alt="Selected product"
                  className="mt-3 h-28 w-36 rounded-lg border border-slate-200 bg-emerald-50 object-cover"
                />
              )}
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ["price", "Purchase price (ETB)", "0.01", "0.01"],
                ["dailyTaskCap", "Daily task earnings cap (ETB)", "0.01", "0.01"],
                ["durationDays", "Plan duration (days)", "1", "1"],
                ["totalCap", "Total task earnings cap (ETB; blank = daily cap × duration)", "0.01", "0.01"],
                ["maxTasksPerDay", "Maximum approved tasks per day (optional)", "1", "1"],
                ["rewardMultiplier", "Task reward multiplier", "0.01", "0.01"],
                ["minimumRechargeBalance", "Minimum verified deposits (ETB)", "0", "0.01"],
              ].map(([field, label, min, step]) => (
                <label key={field} className="block text-sm font-medium">
                  {label}
                  <input type="number" min={min} step={step}
                    required={!["totalCap", "maxTasksPerDay"].includes(field)}
                    value={form[field]} onChange={(event) => setField(field, event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
              ))}
              <label className="block text-sm font-medium">
                Direct referral bonus
                <select value={form.referralBonusType} onChange={(event) => setField("referralBonusType", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
                  <option value="none">No bonus</option>
                  <option value="percent">Percent of purchase</option>
                  <option value="fixed">Fixed amount (ETB)</option>
                </select>
              </label>
              {form.referralBonusType !== "none" && (
                <label className="block text-sm font-medium">
                  {form.referralBonusType === "percent" ? "Referral percentage" : "Referral amount (ETB)"}
                  <input type="number" min="0" max={form.referralBonusType === "percent" ? "100" : undefined}
                    step="0.01" required value={form.referralBonusValue}
                    onChange={(event) => setField("referralBonusValue", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
              )}
              <label className="block text-sm font-medium">
                Category
                <input maxLength={60} value={form.category} onChange={(event) => setField("category", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
            </div>
            <section className="overflow-hidden rounded-xl border border-emerald-100 bg-[#f7fbf8]">
              <div className="border-b border-emerald-100 px-4 py-3">
                <h3 className="text-sm font-bold text-emerald-950">Live customer preview</h3>
                <p className="mt-1 text-xs text-slate-500">Updates as you edit the plan terms.</p>
              </div>
              <div className="flex gap-3 p-3">
                {form.image && !imagePreviewFailed ? (
                  <img
                    src={form.image}
                    alt={form.name || "Product preview"}
                    onError={() => setImagePreviewFailed(true)}
                    className="h-24 w-24 shrink-0 rounded-lg border border-emerald-100 bg-white object-cover"
                  />
                ) : (
                  <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800">
                    <Package className="h-8 w-8" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h4 className="break-words text-sm font-bold text-emerald-950">{form.name || "Product name"}</h4>
                  <p className="mt-1 text-lg font-extrabold text-emerald-800">{money(form.price)}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600">{form.description || "Product description preview"}</p>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
                    <span>Daily task cap: <strong>{money(form.dailyTaskCap)}</strong></span>
                    <span>Duration: <strong>{Number(form.durationDays || 0)} days</strong></span>
                    <span>Maximum earnings: <strong>{money(previewTotalCap)}</strong></span>
                  </div>
                </div>
              </div>
              <p className="border-t border-emerald-100 px-4 py-3 text-xs font-semibold text-emerald-900">
                Price {money(form.price)} → max earnings {money(previewTotalCap)} ({earningsMultiple.toFixed(1)}×)
              </p>
              {earningsMultiple > 2 && (
                <p className="flex items-start gap-2 border-t border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Maximum earnings exceed 2× the purchase price. Review funding and legal risk before activation.
                </p>
              )}
              {invalidTotalCap && (
                <p role="alert" className="border-t border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                  The total earnings cap cannot be lower than the daily task cap.
                </p>
              )}
            </section>
            <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4">
              <legend className="px-1 text-sm font-bold">Underlying activity and terms</legend>
              {editingId && !form.termsReviewed && (
                <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                  Changed financial terms or review documents require a fresh review. This product will remain inactive until reviewed and explicitly activated.
                </p>
              )}
              <label className="block text-sm font-medium">
                Economic activity
                <textarea maxLength={1000} rows={3} value={form.businessActivity}
                  onChange={(event) => setField("businessActivity", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  placeholder="Describe the actual activity supporting this product." />
              </label>
              <label className="block text-sm font-medium">
                Activity evidence upload (PDF, PNG, JPG, or WebP; max 2 MB)
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  onChange={(event) => uploadDiligenceFile("businessEvidenceUrl", event)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-emerald-800 file:px-3 file:py-2 file:font-semibold file:text-white"
                />
                {form.businessEvidenceUrl && (
                  <span className="mt-2 flex items-center justify-between gap-2 text-xs">
                    <a href={form.businessEvidenceUrl} target="_blank" rel="noreferrer" className="text-emerald-800 underline">
                      View current activity evidence
                    </a>
                    <button type="button" onClick={() => clearDiligenceFile("businessEvidenceUrl")} className="font-semibold text-rose-700">
                      Remove
                    </button>
                  </span>
                )}
              </label>
              <label className="block text-sm font-medium">
                Legal terms upload (PDF, PNG, JPG, or WebP; max 2 MB)
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  onChange={(event) => uploadDiligenceFile("termsUrl", event)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-emerald-800 file:px-3 file:py-2 file:font-semibold file:text-white"
                />
                {form.termsUrl && (
                  <span className="mt-2 flex items-center justify-between gap-2 text-xs">
                    <a href={form.termsUrl} target="_blank" rel="noreferrer" className="text-emerald-800 underline">
                      View current legal terms
                    </a>
                    <button type="button" onClick={() => clearDiligenceFile("termsUrl")} className="font-semibold text-rose-700">
                      Remove
                    </button>
                  </span>
                )}
              </label>
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={form.termsReviewed}
                  onChange={(event) => setField("termsReviewed", event.target.checked)} />
                I reviewed the underlying activity evidence and legal terms.
              </label>
            </fieldset>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={form.isActive} onChange={(event) => setField("isActive", event.target.checked)} />
              Activate product
            </label>
            <div className="flex gap-2">
              <button disabled={saving || invalidTotalCap} className="flex-1 rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-60">
                {saving ? "Saving…" : editingId ? "Save changes" : "Create product"}
              </button>
              {editingId && <button type="button" onClick={reset} className="rounded-xl border border-slate-300 px-4">Cancel</button>}
            </div>
          </form>

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold">Products ({products.length})</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                ["all", "All products", products.length],
                ["active", "Active", activeProducts.length],
                ["inactive", "Inactive", products.length - activeProducts.length],
                ["unreviewed", "Not reviewed", unreviewedProducts.length],
              ].map(([filter, label, count]) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setProductFilter(filter)}
                  className={`rounded-lg px-3 py-2 text-left text-sm font-semibold ${productFilter === filter ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-700"}`}
                >
                  {label} <span className="ml-1 opacity-80">({count})</span>
                </button>
              ))}
            </div>
            {loading ? <p className="text-sm text-slate-500">Loading…</p> : visibleProducts.map((product) => (
              <article key={product._id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 gap-3">
                  {product.image ? (
                    <img src={product.image} alt="" className="h-20 w-20 shrink-0 rounded-lg border border-slate-100 object-cover" />
                  ) : (
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"><Package className="h-6 w-6" /></div>
                  )}
                  <div className="min-w-0">
                    <h3 className="font-bold">{product.name}</h3>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-2">{product.description}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {product.category} · {money((product.taskPlanPriceMinor ?? 0) / 100 || product.price)} · {product.durationDays ?? product.cycleDays} days
                    </p>
                    <p className="mt-1 text-xs font-semibold text-emerald-800">
                      Daily task cap {money((product.dailyTaskCapMinor || 0) / 100)} · Total cap {money((product.totalCapMinor || 0) / 100)}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {product.termsReviewedAt ? `Terms reviewed ${new Date(product.termsReviewedAt).toLocaleDateString()}` : "Review required"}
                    </p>
                    <p className={product.isActive ? "mt-1 text-xs font-semibold text-emerald-700" : "mt-1 text-xs font-semibold text-amber-700"}>
                      {product.isActive ? "Active" : "Inactive"}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={() => editProduct(product)} className="rounded-lg border border-slate-300 p-2" aria-label="Edit product">
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => toggleProduct(product)} className="rounded-lg border border-slate-300 p-2" aria-label={product.isActive ? "Deactivate product" : "Activate product"}>
                    <Power className="h-4 w-4" />
                  </button>
                </div>
              </article>
            ))}
            {!loading && !products.length && <p className="text-sm text-slate-500">No task plan templates exist.</p>}
            {!loading && products.length > 0 && !visibleProducts.length && (
              <p className="text-sm text-slate-500">No products match this filter.</p>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
