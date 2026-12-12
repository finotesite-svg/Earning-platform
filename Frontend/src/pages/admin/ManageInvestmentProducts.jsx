import { useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import AdminProductTabs from "../../components/AdminProductTabs";
import API from "../../services/api";
import { AlertTriangle, ChevronDown, Package, Pencil, Plus, Power } from "lucide-react";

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

export default function ManageInvestmentProducts({ embedded = false } = {}) {
  const [products, setProducts] = useState([]);
  const [purchasesEnabled, setPurchasesEnabled] = useState(null);
  const [purchaseStatusError, setPurchaseStatusError] = useState("");
  const [productFilter, setProductFilter] = useState("all");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [imagePreviewFailed, setImagePreviewFailed] = useState(false);
  const [showCustomerPreview, setShowCustomerPreview] = useState(false);
  const [showDiligence, setShowDiligence] = useState(false);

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
      API.get("/products/status")
        .then(({ data }) => {
          if (active) setPurchasesEnabled(Boolean(data.purchasesEnabled));
        })
        .catch((requestError) => {
          if (active) {
            setPurchaseStatusError(
              requestError.response?.data?.message || "Unable to load task-plan purchase status.",
            );
          }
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
    setShowDiligence(false);
  };

  const editProduct = (product) => {
    setEditingId(product._id);
    setImagePreviewFailed(false);
    setShowDiligence(!product.termsReviewedAt);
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
    setNotice("");
    if (!product.isActive && !product.termsReviewedAt) {
      editProduct(product);
      setShowDiligence(true);
      setNotice("Complete the activity details, upload evidence and legal terms, confirm your review, then save to activate this product.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    try {
      const { data } = await API.patch(`/products/admin/products/${product._id}`, {
        isActive: !product.isActive,
      });
      setProducts((current) => current.map((item) =>
        item._id === product._id ? data.product : item,
      ));
    } catch (requestError) {
      const message = requestError.response?.data?.message || "Unable to change product status.";
      if (
        !product.isActive &&
        message === "Review the updated business evidence and terms before activating this product."
      ) {
        editProduct(product);
        setForm((current) => ({ ...current, termsReviewed: false, isActive: false }));
        setShowDiligence(true);
        setNotice("This product needs a fresh review before activation. Confirm the activity details, evidence, and terms, then save.");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      setError(message);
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
  const diligenceReady = Boolean(
    form.businessActivity.trim() &&
    form.businessEvidenceUrl &&
    form.termsUrl &&
    form.termsReviewed,
  );

  return (
    <>
      {!embedded && <Navbar />}
      <main className={embedded
        ? "space-y-5 rounded-2xl bg-[#f3f5f1] p-4 text-[#18271f] md:p-6"
        : "min-h-screen space-y-5 bg-[#f3f5f1] px-4 py-6 text-[#18271f] md:px-8"}>
        {!embedded && <AdminProductTabs />}
        <header className="rounded-2xl border border-[#dfe5df] bg-white p-5 shadow-sm sm:p-6">
          {/* <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800">Admin / Products</p> */}
          <h1 className="mt-2 flex items-center gap-3 text-2xl font-bold tracking-tight sm:text-3xl">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50">
              <Package className="h-6 w-6 text-emerald-800" />
            </span>
            Product management
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Create and manage task plans, pricing, earning limits, and eligibility requirements.
          </p>
        </header>

        {(error || notice) && (
          <p role={error ? "alert" : "status"} className={`rounded-xl p-4 text-sm ${error ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800"}`}>
            {error || notice}
          </p>
        )}
        <p
          role={purchaseStatusError ? "alert" : "status"}
          className={`rounded-xl p-4 text-sm ${
            purchaseStatusError
              ? "bg-rose-100 text-rose-800"
              : purchasesEnabled
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-900"
          }`}
        >
          {purchaseStatusError
            || (purchasesEnabled === null
              ? "Checking task-plan purchase availability…"
              : purchasesEnabled
                ? "Task-plan purchases are enabled by server configuration."
                : "Task-plan purchases are paused by server configuration.")}
        </p>

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(360px,0.9fr)_minmax(0,1.25fr)]">
          <form onSubmit={saveProduct} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  {editingId ? <Pencil className="h-5 w-5 text-emerald-800" /> : <Plus className="h-5 w-5 text-emerald-800" />}
                  {editingId ? "Edit product" : "Create a product"}
                </h2>
                <p className="mt-1 text-xs text-slate-500">Complete product details, plan terms, and review requirements.</p>
              </div>
              {editingId && <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Editing</span>}
            </div>
            <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4">
              <legend className="px-1 text-sm font-bold text-slate-800">Product details</legend>
              <p className="-mt-1 text-xs leading-5 text-slate-500">The name, description, image, and category shown to customers.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium">
                  Product name
                  <input required maxLength={160} value={form.name} onChange={(event) => setField("name", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
                <label className="block text-sm font-medium">
                  Category
                  <input maxLength={60} value={form.category} onChange={(event) => setField("category", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                  <span className="mt-1 block text-xs font-normal text-slate-500">Groups similar plans for customers.</span>
                </label>
              </div>
              <div className="grid items-start gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium">
                  Description
                  <textarea required maxLength={2000} rows={3} value={form.description} onChange={(event) => setField("description", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
                <label className="block text-sm font-medium">
                  Product image <span className="font-normal text-slate-500">(PNG, JPG, or WebP; max 1 MB)</span>
                  <input required={!form.image} type="file" accept="image/png,image/jpeg,image/webp" className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-emerald-800 file:px-3 file:py-2 file:font-semibold file:text-white"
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
                      className="mt-2 h-20 w-28 rounded-lg border border-slate-200 bg-emerald-50 object-cover"
                    />
                  )}
                </label>
              </div>
            </fieldset>

            <fieldset className="space-y-4 rounded-xl border border-slate-200 p-4">
              <legend className="px-1 text-sm font-bold text-slate-800">Pricing and earning limits</legend>
              <p className="-mt-1 text-xs leading-5 text-slate-500">These settings limit how much can be paid for approved task rewards under this plan.</p>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 xl:grid-cols-2">
              {[
                {
                  field: "price",
                  label: "Purchase price (ETB)",
                  min: "0.01",
                  step: "0.01",
                  help: "The amount a customer pays to buy this plan.",
                },
                {
                  field: "dailyTaskCap",
                  label: "Daily task earnings cap (ETB)",
                  min: "0.01",
                  step: "0.01",
                  help: "Maximum task rewards that can be approved for one customer per day.",
                },
                {
                  field: "durationDays",
                  label: "Plan duration (days)",
                  min: "1",
                  step: "1",
                  help: "How long this plan’s task-earning period lasts.",
                },
                {
                  field: "totalCap",
                  label: "Total task earnings cap (ETB)",
                  min: "0.01",
                  step: "0.01",
                  help: "Lifetime reward ceiling for the plan. Leave blank to use daily cap × duration.",
                },
                {
                  field: "maxTasksPerDay",
                  label: "Maximum approved tasks per day",
                  min: "1",
                  step: "1",
                  help: "Optional count limit, separate from the ETB daily cap.",
                },
                {
                  field: "rewardMultiplier",
                  label: "Task reward multiplier",
                  min: "0.01",
                  step: "0.01",
                  help: "Multiplies each task’s base reward before the plan caps are applied.",
                },
                {
                  field: "minimumRechargeBalance",
                  label: "Minimum verified deposits (ETB)",
                  min: "0",
                  step: "0.01",
                  help: "Minimum verified deposit total required before purchase; use 0 for no requirement.",
                },
              ].map(({ field, label, min, step, help }) => (
                <label key={field} className="block text-sm font-medium text-slate-700">
                  {label}{["totalCap", "maxTasksPerDay"].includes(field) && <span className="ml-1 font-normal text-slate-500">(optional)</span>}
                  <input type="number" min={min} step={step}
                    required={!["totalCap", "maxTasksPerDay"].includes(field)}
                    value={form[field]} onChange={(event) => setField(field, event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                  <span className="mt-1 block text-xs font-normal leading-5 text-slate-500">{help}</span>
                </label>
              ))}
              </div>
            </fieldset>

            <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4">
              <legend className="px-1 text-sm font-bold text-slate-800">Referral bonus</legend>
              <div className="grid items-start gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium">
                  Direct referral bonus
                  <select value={form.referralBonusType} onChange={(event) => setField("referralBonusType", event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
                    <option value="none">No bonus</option>
                    <option value="percent">Percent of purchase</option>
                    <option value="fixed">Fixed amount (ETB)</option>
                  </select>
                  <span className="mt-1 block text-xs font-normal text-slate-500">Optional bonus for the direct referrer when a customer purchases this plan.</span>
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
              </div>
            </fieldset>
            {earningsMultiple > 2 && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Maximum earnings exceed 2× the purchase price. Review funding and legal risk before activation.
              </p>
            )}
            {invalidTotalCap && (
              <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                The total earnings cap cannot be lower than the daily task cap.
              </p>
            )}
            <section className="overflow-hidden rounded-xl border border-emerald-100 bg-[#f7fbf8]">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <h3 className="text-sm font-bold text-emerald-950">Live customer preview</h3>
                  <p className="mt-1 text-xs text-slate-500">Optional preview of the plan as you edit it.</p>
                </div>
                <button
                  type="button"
                  aria-expanded={showCustomerPreview}
                  aria-controls="plan-customer-preview"
                  onClick={() => setShowCustomerPreview((visible) => !visible)}
                  className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-50"
                >
                  {showCustomerPreview ? "Hide preview" : "Show preview"}
                </button>
              </div>
              <div id="plan-customer-preview" hidden={!showCustomerPreview} className="border-t border-emerald-100">
                <div className="flex gap-3 p-3">
                  {form.image && !imagePreviewFailed ? (
                    <img
                      src={form.image}
                      alt={form.name || "Product preview"}
                      onError={() => setImagePreviewFailed(true)}
                      className="h-20 w-20 shrink-0 rounded-lg border border-emerald-100 bg-white object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800">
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
              </div>
            </section>
            <section className="overflow-hidden rounded-xl border border-slate-200">
              <button
                type="button"
                aria-expanded={showDiligence}
                aria-controls="product-diligence-panel"
                onClick={() => setShowDiligence((visible) => !visible)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left transition hover:bg-slate-50"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-slate-900">Underlying activity and terms</span>
                  <span className="mt-1 block text-xs leading-5 text-slate-500">
                    Activity details, evidence, and terms are required before activation.
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className={`rounded-full px-2 py-1 text-[10px] font-semibold sm:px-2.5 sm:text-[11px] ${diligenceReady ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
                    <span className="sm:hidden">{diligenceReady ? "Ready" : "Required"}</span>
                    <span className="hidden sm:inline">{diligenceReady ? "Review complete" : "Review required"}</span>
                  </span>
                  <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${showDiligence ? "rotate-180" : ""}`} />
                </span>
              </button>
              <div id="product-diligence-panel" hidden={!showDiligence} className="border-t border-slate-200 p-4">
                <fieldset className="space-y-3">
                  {editingId && !form.termsReviewed && (
                    <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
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
              </div>
            </section>
            <div>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.isActive} onChange={(event) => setField("isActive", event.target.checked)} />
                Activate product
              </label>
              <p className="mt-1 pl-6 text-xs text-slate-500">A product cannot activate until its activity and terms have been reviewed.</p>
            </div>
            <div className="flex gap-2">
              <button disabled={saving || invalidTotalCap} className="flex-1 rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-60">
                {saving ? "Saving…" : editingId ? "Save changes" : "Create product"}
              </button>
              {editingId && <button type="button" onClick={reset} className="rounded-xl border border-slate-300 px-4">Cancel</button>}
            </div>
          </form>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-5 sm:p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">Products</h2>
                  <p className="mt-1 text-sm text-slate-500">Review plan terms and manage availability.</p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">{products.length} total</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
                {[
                  ["all", "All products", products.length],
                  ["active", "Active", activeProducts.length],
                  ["inactive", "Inactive", products.length - activeProducts.length],
                  ["unreviewed", "Review required", unreviewedProducts.length],
                ].map(([filter, label, count]) => (
                  <button
                    key={filter}
                    type="button"
                    aria-pressed={productFilter === filter}
                    onClick={() => setProductFilter(filter)}
                    className={`rounded-lg px-3 py-2 text-left text-xs font-semibold transition sm:text-sm ${productFilter === filter ? "bg-emerald-800 text-white shadow-sm" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
                  >
                    {label} <span className="ml-1 opacity-80">({count})</span>
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="space-y-3 p-5" aria-label="Loading products">
                {[0, 1, 2].map((item) => <div key={item} className="h-16 animate-pulse rounded-lg bg-slate-100" />)}
              </div>
            ) : visibleProducts.length > 0 ? (
              <>
                <div className="hidden overflow-x-auto lg:block">
                  <table className="w-full min-w-[820px] text-left text-sm">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Plan name</th>
                        <th className="px-4 py-3 font-semibold">Price and duration</th>
                        <th className="px-4 py-3 font-semibold">Reward limits</th>
                        <th className="px-4 py-3 font-semibold">Terms review</th>
                        <th className="px-4 py-3 font-semibold">Availability</th>
                        <th className="px-4 py-3 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleProducts.map((product) => (
                        <tr key={product._id} className="align-top transition hover:bg-slate-50/70">
                          <td className="max-w-[280px] px-4 py-4">
                            <div className="flex items-start gap-3">
                              {product.image ? (
                                <img src={product.image} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-slate-100 object-cover" />
                              ) : (
                                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"><Package className="h-5 w-5" /></span>
                              )}
                              <div className="min-w-0">
                                <p className="font-bold text-slate-900">{product.name}</p>
                                <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">{product.description}</p>
                                <p className="mt-1 text-xs text-slate-500">{product.category || "general"}</p>
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-4">
                            <p className="font-semibold text-slate-800">{money((product.taskPlanPriceMinor ?? 0) / 100 || product.price)}</p>
                            <p className="mt-1 text-xs text-slate-500">{product.durationDays ?? product.cycleDays} days</p>
                          </td>
                          <td className="min-w-[155px] px-4 py-4 text-xs">
                            <p className="font-semibold text-slate-800">Daily: {money((product.dailyTaskCapMinor || 0) / 100)}</p>
                            <p className="mt-1 text-slate-500">Total: {money((product.totalCapMinor || 0) / 100)}</p>
                          </td>
                          <td className="px-4 py-4">
                            {product.termsReviewedAt ? (
                              <span className="inline-flex whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                                Reviewed {new Date(product.termsReviewedAt).toLocaleDateString()}
                              </span>
                            ) : (
                              <span className="inline-flex whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Review required</span>
                            )}
                          </td>
                          <td className="px-4 py-4">
                            <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${product.isActive ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                              {product.isActive ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex justify-end gap-2">
                              <button type="button" onClick={() => editProduct(product)} className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900" aria-label={`Edit ${product.name}`} title="Edit product">
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button type="button" onClick={() => toggleProduct(product)} className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900" aria-label={product.isActive ? `Deactivate ${product.name}` : product.termsReviewedAt ? `Activate ${product.name}` : `Review and activate ${product.name}`} title={product.isActive ? "Deactivate product" : product.termsReviewedAt ? "Activate product" : "Review to activate product"}>
                                <Power className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid gap-3 p-4 lg:hidden">
                  {visibleProducts.map((product) => (
                    <article key={product._id} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex gap-3">
                        {product.image ? (
                          <img src={product.image} alt="" className="h-16 w-16 shrink-0 rounded-lg border border-slate-100 object-cover" />
                        ) : (
                          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"><Package className="h-6 w-6" /></span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <h3 className="font-bold text-slate-900">{product.name}</h3>
                            <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${product.isActive ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                              {product.isActive ? "Active" : "Inactive"}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">{product.description}</p>
                          <p className="mt-1 text-xs text-slate-500">{product.category || "general"}</p>
                        </div>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs">
                        <div><p className="text-slate-500">Price</p><p className="mt-1 font-semibold text-slate-800">{money((product.taskPlanPriceMinor ?? 0) / 100 || product.price)}</p></div>
                        <div><p className="text-slate-500">Duration</p><p className="mt-1 font-semibold text-slate-800">{product.durationDays ?? product.cycleDays} days</p></div>
                        <div><p className="text-slate-500">Daily cap</p><p className="mt-1 font-semibold text-slate-800">{money((product.dailyTaskCapMinor || 0) / 100)}</p></div>
                        <div><p className="text-slate-500">Total cap</p><p className="mt-1 font-semibold text-slate-800">{money((product.totalCapMinor || 0) / 100)}</p></div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        {product.termsReviewedAt ? (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                            Terms reviewed {new Date(product.termsReviewedAt).toLocaleDateString()}
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Review required</span>
                        )}
                        <div className="flex gap-2">
                          <button type="button" onClick={() => editProduct(product)} className="rounded-lg border border-slate-200 p-2 text-slate-600" aria-label={`Edit ${product.name}`} title="Edit product">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => toggleProduct(product)} className="rounded-lg border border-slate-200 p-2 text-slate-600" aria-label={product.isActive ? `Deactivate ${product.name}` : product.termsReviewedAt ? `Activate ${product.name}` : `Review and activate ${product.name}`} title={product.isActive ? "Deactivate product" : product.termsReviewedAt ? "Activate product" : "Review to activate product"}>
                            <Power className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <p className="p-8 text-center text-sm text-slate-500">
                {products.length ? "No products match this filter." : "No products have been created yet."}
              </p>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
