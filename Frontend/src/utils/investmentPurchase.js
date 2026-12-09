import API from "../services/api";

export const getInvestmentRechargePath = (product) =>
  `/recharge?amount=${encodeURIComponent(product.price)}&productId=${encodeURIComponent(product._id)}`;

export async function purchaseOrRechargeInvestment(product, balance, navigate) {
  if (Number(balance || 0) < Number(product.price)) {
    navigate(getInvestmentRechargePath(product));
    return;
  }

  try {
    await API.post(`/products/${product._id}/invest`);
    navigate("/my-investments");
  } catch (error) {
    const message = error.response?.data?.message || "";
    if (message.startsWith("Insufficient balance.")) {
      navigate(getInvestmentRechargePath(product));
      return;
    }
    throw error;
  }
}
