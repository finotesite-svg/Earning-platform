import API from "../services/api";

export const getTaskPlanRechargePath = (product) =>
  `/recharge?amount=${encodeURIComponent(product.price)}&productId=${encodeURIComponent(product._id)}`;

export async function purchaseOrRechargeTaskPlan(product, balance, navigate) {
  if (Number(balance || 0) < Number(product.price)) {
    navigate(getTaskPlanRechargePath(product));
    return;
  }

  try {
    await API.post(`/products/${product._id}/buy-plan`);
    navigate("/my-plans");
  } catch (error) {
    const message = error.response?.data?.message || "";
    if (message.startsWith("Insufficient balance.")) {
      navigate(getTaskPlanRechargePath(product));
      return;
    }
    throw error;
  }
}
