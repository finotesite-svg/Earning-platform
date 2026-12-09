import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { useStoreCart } from "../../context/StoreCartContext";
import { ArrowLeft, Minus, Plus, ShoppingCart, ZoomIn } from "lucide-react";

const money = (minor) => `ETB ${(Number(minor || 0) / 100).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addItem } = useStoreCart();
  const [product, setProduct] = useState(null);
  const [imageIndex, setImageIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [zoom, setZoom] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reviewData, setReviewData] = useState(null);
  const [reviewOrderId, setReviewOrderId] = useState("");
  const [reviewRating, setReviewRating] = useState("5");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewMessage, setReviewMessage] = useState("");
  const [reviewError, setReviewError] = useState("");

  useEffect(() => {
    let active = true;
    API.get(`/marketplace/products/${id}`)
      .then(({ data }) => { if (active) setProduct(data); })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load product.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    let active = true;
    API.get(`/marketplace/products/${id}/reviews`)
      .then(({ data }) => { if (active) setReviewData(data); })
      .catch((requestError) => {
        if (active) setReviewError(requestError.response?.data?.message || "Unable to load reviews.");
      });
    return () => { active = false; };
  }, [id]);

  const submitReview = async (event) => {
    event.preventDefault();
    setReviewSaving(true);
    setReviewError("");
    setReviewMessage("");
    try {
      const { data } = await API.post(`/marketplace/products/${id}/reviews`, {
        orderId: reviewOrderId,
        rating: Number(reviewRating),
        comment: reviewComment,
      });
      setReviewData((current) => ({
        ...current,
        myReviews: [...(current?.myReviews || []), data.review],
      }));
      setReviewComment("");
      setReviewMessage(data.message);
    } catch (requestError) {
      setReviewError(requestError.response?.data?.message || "Unable to submit review.");
    } finally {
      setReviewSaving(false);
    }
  };

  const priceMinor = product ? Math.round(Number(product.price) * 100) : 0;
  const subtotalMinor = priceMinor * quantity;
  const addToCart = (checkout) => {
    if (!product || product.availableStock != null && quantity > product.availableStock) {
      setError("Requested quantity is no longer available.");
      return;
    }
    addItem(product._id, quantity);
    if (checkout) navigate("/checkout");
    else navigate("/cart");
  };

  if (loading) {
    return <><Navbar /><main className="min-h-screen bg-[#f2f8f4] p-8 text-center text-slate-500">Loading product…</main></>;
  }
  if (error && !product) {
    return <><Navbar /><main className="min-h-screen bg-[#f2f8f4] p-8"><p role="alert" className="mx-auto max-w-xl rounded-xl bg-rose-50 p-4 text-rose-800">{error}</p></main></>;
  }
  if (!product) return null;
  const stockAvailable = product.availableStock == null || product.availableStock > 0;

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] px-4 pb-28 pt-6 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <Link to="/products" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-900">
            <ArrowLeft className="h-4 w-4" /> Back to Products
          </Link>
          <div className="mt-5 grid gap-8 rounded-3xl border border-emerald-900/10 bg-white p-4 shadow-sm sm:p-6 lg:grid-cols-2">
            <section>
              <button type="button" onClick={() => setZoom(true)} className="group relative block h-72 w-full overflow-hidden rounded-2xl bg-emerald-50 sm:h-[420px]" aria-label="Enlarge product image">
                <img src={product.images[imageIndex] || product.image} alt={product.name} className="h-full w-full object-contain transition group-hover:scale-105" />
                <span className="absolute bottom-3 right-3 rounded-full bg-white/90 p-2 text-emerald-900 shadow"><ZoomIn className="h-5 w-5" /></span>
              </button>
              {product.images.length > 1 && (
                <div className="mt-3 flex gap-2 overflow-x-auto">
                  {product.images.map((image, index) => (
                    <button type="button" key={`${image.slice(0, 40)}-${index}`} onClick={() => setImageIndex(index)}
                      className={`h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2 ${imageIndex === index ? "border-emerald-700" : "border-transparent"}`}>
                      <img src={image} alt={`${product.name} view ${index + 1}`} className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="flex flex-col">
              <p className="text-sm font-bold uppercase tracking-wide text-emerald-800">{product.category}</p>
              <h1 className="mt-2 text-3xl font-extrabold text-slate-900">{product.name}</h1>
              <p className="mt-4 whitespace-pre-line text-sm leading-6 text-slate-600">{product.description}</p>
              <p className="mt-5 text-3xl font-extrabold text-emerald-800">{money(priceMinor)}</p>
              <p className={`mt-2 text-sm font-semibold ${stockAvailable ? "text-emerald-700" : "text-rose-700"}`}>
                {product.availableStock == null
                  ? "Unlimited stock"
                  : stockAvailable ? `${product.availableStock} available` : "Currently out of stock"}
              </p>
              {product.specifications?.length > 0 && (
                <div className="mt-6">
                  <h2 className="font-bold text-slate-900">Specifications</h2>
                  <dl className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100">
                    {product.specifications.map((spec) => (
                      <div key={spec.name} className="flex justify-between gap-4 px-3 py-2 text-sm">
                        <dt className="font-medium text-slate-500">{spec.name}</dt>
                        <dd className="text-right text-slate-800">{spec.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
              {product.deliveryInfo && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-950"><strong>Fulfillment:</strong> {product.deliveryInfo}</p>}
              {product.terms && <details className="mt-3 text-sm text-slate-600"><summary className="cursor-pointer font-semibold">Product terms</summary><p className="mt-2 whitespace-pre-line">{product.terms}</p></details>}
              <div className="mt-auto pt-6">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm font-semibold text-slate-600">Quantity</span>
                  <div className="flex items-center rounded-xl border border-slate-200">
                    <button type="button" onClick={() => setQuantity((current) => Math.max(1, current - 1))} className="p-3" aria-label="Decrease quantity"><Minus className="h-4 w-4" /></button>
                    <span className="min-w-10 text-center font-bold">{quantity}</span>
                    <button type="button" onClick={() => setQuantity((current) => product.availableStock == null ? current + 1 : Math.min(product.availableStock, current + 1))} disabled={product.availableStock != null && quantity >= product.availableStock} className="p-3 disabled:opacity-40" aria-label="Increase quantity"><Plus className="h-4 w-4" /></button>
                  </div>
                </div>
                <p className="mt-3 flex justify-between text-sm text-slate-600"><span>Subtotal</span><strong className="text-slate-900">{money(subtotalMinor)}</strong></p>
                <p className="mt-1 flex justify-between text-xs text-slate-500"><span>Additional fees</span><span>None configured</span></p>
                {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <button type="button" onClick={() => addToCart(false)} disabled={!stockAvailable} className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-800 px-4 py-3 font-bold text-emerald-900 disabled:opacity-40">
                    <ShoppingCart className="h-5 w-5" /> Add to Cart
                  </button>
                  <button type="button" onClick={() => addToCart(true)} disabled={!stockAvailable} className="rounded-xl bg-emerald-800 px-4 py-3 font-bold text-white disabled:opacity-40">
                    Buy Now
                  </button>
                </div>
              </div>
            </section>
          </div>
          <section className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
            <div className="rounded-3xl border border-emerald-900/10 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xl font-extrabold text-slate-900">Customer reviews</h2>
                <p className="text-sm font-semibold text-emerald-800">
                  {reviewData?.reviewCount
                    ? `${Number(reviewData.averageRating).toFixed(1)} / 5 · ${reviewData.reviewCount} verified review${reviewData.reviewCount === 1 ? "" : "s"}`
                    : "No published reviews yet"}
                </p>
              </div>
              {reviewError && <p role="alert" className="mt-3 text-sm text-rose-700">{reviewError}</p>}
              <div className="mt-4 space-y-3">
                {reviewData?.reviews?.map((review) => (
                  <article key={review._id} className="rounded-xl bg-slate-50 p-4">
                    <p className="font-bold text-amber-600" aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</p>
                    <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{review.comment}</p>
                    <p className="mt-2 text-xs text-slate-500">{new Date(review.createdAt).toLocaleDateString()}</p>
                  </article>
                ))}
                {reviewData && !reviewData.reviews?.length && <p className="text-sm text-slate-500">Be the first customer to share a review.</p>}
              </div>
            </div>
            <form onSubmit={submitReview} className="space-y-3 rounded-3xl border border-emerald-900/10 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-extrabold text-slate-900">Write a review</h2>
              {reviewData?.reviewableOrders?.some((order) => !reviewData.myReviews?.some((review) => String(review.orderId) === String(order._id))) ? (
                <>
                  <label className="block text-sm font-medium">Completed order
                    <select required value={reviewOrderId} onChange={(event) => setReviewOrderId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                      <option value="">Select an order</option>
                      {reviewData.reviewableOrders
                        .filter((order) => !reviewData.myReviews?.some((review) => String(review.orderId) === String(order._id)))
                        .map((order) => <option key={order._id} value={order._id}>{order.orderId || order._id}</option>)}
                    </select>
                  </label>
                  <label className="block text-sm font-medium">Rating
                    <select value={reviewRating} onChange={(event) => setReviewRating(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2">
                      {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} / 5 stars</option>)}
                    </select>
                  </label>
                  <label className="block text-sm font-medium">Your review
                    <textarea required minLength={1} maxLength={1000} rows={4} value={reviewComment} onChange={(event) => setReviewComment(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" />
                  </label>
                  {reviewError && <p role="alert" className="text-sm text-rose-700">{reviewError}</p>}
                  {reviewMessage && <p role="status" className="text-sm text-emerald-800">{reviewMessage}</p>}
                  <button disabled={reviewSaving || !reviewOrderId} className="w-full rounded-xl bg-emerald-800 px-4 py-3 font-bold text-white disabled:opacity-50">
                    {reviewSaving ? "Submitting…" : "Submit for moderation"}
                  </button>
                </>
              ) : (
                <p className="text-sm text-slate-600">Reviews are available after a verified order is completed. All reviews are checked by an admin before publication.</p>
              )}
            </form>
          </section>
          {zoom && (
            <button type="button" onClick={() => setZoom(false)} className="fixed inset-0 z-[60] flex cursor-zoom-out items-center justify-center bg-black/90 p-4" aria-label="Close enlarged image">
              <img src={product.images[imageIndex] || product.image} alt={product.name} className="max-h-full max-w-full object-contain" />
            </button>
          )}
        </div>
      </main>
    </>
  );
}
