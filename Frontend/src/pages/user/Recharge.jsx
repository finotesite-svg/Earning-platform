import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import { ArrowLeft, Check, Copy, CreditCard, History, Loader2, Upload, X } from "lucide-react";

const money = (value) => `ETB ${Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const providerName = (method) => method === "bank" ? "Commercial Bank of Ethiopia (CBE)" : "Telebirr";
const statusLabel = (status) => status === "Approved" ? "Success" : status;

export default function Recharge() {
  const [searchParams] = useSearchParams();
  const investmentProductId = searchParams.get("productId") || "";
  const [productLookup, setProductLookup] = useState(() => ({
    productId: investmentProductId,
    product: null,
    loading: Boolean(investmentProductId),
    error: "",
  }));
  const productLookupMatches = productLookup.productId === investmentProductId;
  const investmentProduct = productLookupMatches ? productLookup.product : null;
  const investmentProductLoading = Boolean(investmentProductId) &&
    (!productLookupMatches || productLookup.loading);
  const investmentProductError = productLookupMatches ? productLookup.error : "";
  const [tiers, setTiers] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [supportAgent, setSupportAgent] = useState(null);
  const [agentOptions, setAgentOptions] = useState({ mode: "user_picks", agents: [] });
  const [agentOptionsPage, setAgentOptionsPage] = useState(1);
  const [selectedAgentId, setSelectedAgentId] = useState("");
  const [reservation, setReservation] = useState(null);
  const [reservationNow, setReservationNow] = useState(0);
  const [paymentDestination, setPaymentDestination] = useState("company");
  const [reservationLoading, setReservationLoading] = useState(false);
  const [deposits, setDeposits] = useState([]);
  const [amount, setAmount] = useState(() => searchParams.get("amount") || "");
  const [paymentMethod, setPaymentMethod] = useState("bank");
  const [reference, setReference] = useState("");
  const [paymentEvidence, setPaymentEvidence] = useState("");
  const [evidenceName, setEvidenceName] = useState("");
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState("recharge");
  const [step, setStep] = useState(1);
  const [historyFilter, setHistoryFilter] = useState("All");
  const [showReminder, setShowReminder] = useState(true);

  const requestRechargeData = () => Promise.all([
    API.get("/users/recharge-tiers"),
    API.get("/users/recharge-accounts"),
    API.get("/users/deposits"),
    API.get("/support/telegram/status"),
  ]);
  const applyRechargeData = ([tierResponse, accountResponse, depositResponse, supportResponse]) => {
    setTiers(Array.isArray(tierResponse.data) ? tierResponse.data : []);
    setAccounts(Array.isArray(accountResponse.data) ? accountResponse.data : []);
    setDeposits(Array.isArray(depositResponse.data) ? depositResponse.data : []);
    setSupportAgent(supportResponse.data.agent || null);
  };
  const load = async () => {
    try {
      applyRechargeData(await requestRechargeData());
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load recharge options.");
    }
  };

  useEffect(() => {
    let active = true;
    requestRechargeData()
      .then((responses) => {
        if (active) {
          applyRechargeData(responses);
          setError("");
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load recharge options.");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const amountMinor = Math.round(Number(amount) * 100);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      return () => { active = false; };
    }
    API.get("/users/agent-payment-options", {
      params: { amountMinor, page: agentOptionsPage, limit: 20 },
    })
      .then(({ data }) => {
        if (!active) return;
        const agents = Array.isArray(data.agents) ? data.agents : [];
        setAgentOptions({ ...data, mode: data.mode || "user_picks", agents, amountMinor });
        setSelectedAgentId((current) =>
          agents.some((agent) => agent.id === current) ? current : agents[0]?.id || "",
        );
      })
      .catch((requestError) => {
        if (active) {
          setAgentOptions({ mode: "user_picks", agents: [] });
          setError(requestError.response?.data?.message || "Unable to load collection-agent options.");
        }
      });
    return () => { active = false; };
  }, [amount, agentOptionsPage]);

  useEffect(() => {
    if (!reservation?.expiresAt) return undefined;
    const timer = window.setInterval(() => setReservationNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [reservation?.expiresAt]);

  useEffect(() => {
    let active = true;
    if (!investmentProductId) return () => { active = false; };
    Promise.all([
      API.get(`/products/${encodeURIComponent(investmentProductId)}`),
      API.get("/products/status"),
    ])
      .then(([productResponse, statusResponse]) => {
        if (!active) return;
        if (!statusResponse.data.purchasesEnabled) {
          setProductLookup({
            productId: investmentProductId,
            product: null,
            loading: false,
            error: "Investment product purchases are paused. No product-specific payment can be submitted.",
          });
          return;
        }
        const product = productResponse.data;
        setProductLookup({
          productId: investmentProductId,
          product,
          loading: false,
          error: "",
        });
        setAmount(String(product.price));
      })
      .catch((requestError) => {
        if (active) {
          setProductLookup({
            productId: investmentProductId,
            product: null,
            loading: false,
            error: requestError.response?.data?.message || "Unable to load this task plan.",
          });
        }
      });

    return () => { active = false; };
  }, [investmentProductId]);

  const selectedTier = useMemo(
    () => tiers.find((tier) => Number(tier.amount) === Number(amount)),
    [tiers, amount],
  );
  const selectedProductAmount = investmentProduct &&
    Number(amount) === Number(investmentProduct.price);
  const selectedAccount = paymentDestination === "agent"
    ? reservation?.collectionAccount
    : accounts.find((account) => account.method === paymentMethod);
  const availableMethods = [...new Set(accounts.map((account) => account.method))];
  const currentAmountMinor = Math.round(Number(amount) * 100);
  const currentAgentOptions = agentOptions.amountMinor === currentAmountMinor
    ? agentOptions
    : { mode: agentOptions.mode, agents: [] };
  const reservationSeconds = reservation?.expiresAt
    ? Math.max(0, Math.ceil((new Date(reservation.expiresAt).getTime() - reservationNow) / 1000))
    : 0;
  const isProductRecharge = Boolean(investmentProductId);
  const filteredDeposits = deposits.filter((deposit) => {
    if (historyFilter === "All") return true;
    return statusLabel(deposit.status) === historyFilter;
  });

  const continueToPayment = async () => {
    setError("");
    if (isProductRecharge && !selectedProductAmount) {
      setError("The product price could not be verified. Return to the product list and try again.");
      return;
    }
    if (!isProductRecharge && !selectedTier) {
      setError("Choose one of the available recharge amounts.");
      return;
    }
    if (paymentDestination === "company" && !selectedAccount) {
      setError(`No ${providerName(paymentMethod)} account is configured. Please contact support.`);
      return;
    }
    if (paymentDestination === "agent") {
      if (currentAgentOptions.mode === "user_picks" && !selectedAgentId) {
        setError("No available agent has enough room for this payment. Use the official account or try later.");
        return;
      }
      setReservationLoading(true);
      try {
        const amountMinor = Math.round(Number(amount) * 100);
        const { data } = await API.post("/users/agent-payment-reservations", {
          amountMinor,
          ...(currentAgentOptions.mode === "user_picks" ? { agentId: selectedAgentId } : {}),
        });
        setReservation(data.reservation);
        setSupportAgent(data.agent || null);
        setPaymentMethod(data.reservation.collectionAccount.method);
        setReservationNow(Date.now());
        setStep(2);
      } catch (requestError) {
        setError(requestError.response?.data?.message || "Unable to reserve a collection agent.");
      } finally {
        setReservationLoading(false);
      }
      return;
    }
    setStep(2);
  };

  const returnToDestinationSelection = async () => {
    if (reservation?._id) {
      try {
        await API.delete(`/users/agent-payment-reservations/${reservation._id}`);
      } catch (requestError) {
        if (requestError.response?.status !== 404) {
          setError(requestError.response?.data?.message || "Unable to release the payment reservation.");
          return;
        }
      }
      setReservation(null);
    }
    setStep(1);
  };

  const copyText = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1800);
    } catch {
      setError("Unable to copy automatically. Please select and copy the account details.");
    }
  };

  const handleEvidenceChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type) || file.size > 1024 * 1024) {
      setError("Choose a JPG, PNG, WebP, or PDF receipt no larger than 1 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPaymentEvidence(String(reader.result || ""));
      setEvidenceName(file.name);
      setError("");
    };
    reader.onerror = () => setError("Unable to read the selected payment receipt.");
    reader.readAsDataURL(file);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    if (
      (!selectedTier && !selectedProductAmount) ||
      (isProductRecharge && !selectedProductAmount) ||
      !selectedAccount ||
      paymentDestination === "agent" && reservationSeconds <= 0 ||
      !reference.trim() ||
      !paymentEvidence
    ) {
      setError("Complete the payment reference and attach the receipt before submitting.");
      return;
    }
    setLoading(true);
    try {
      const { data } = await API.post("/users/deposits", {
        amount: Number(amount),
        paymentMethod,
        reference: reference.trim(),
        paymentEvidence,
        ...(paymentDestination === "agent" && reservation?._id
          ? { reservationId: reservation._id }
          : {}),
        ...(selectedProductAmount ? { investmentProductId } : {}),
      });
      setMessage(
        `Recharge order ${data.deposit.orderId}${investmentProduct ? ` for ${investmentProduct.name}` : ""} has been submitted for ${paymentDestination === "agent" ? "agent collection and settlement review" : "manual verification"}.`,
      );
      setReference("");
      setPaymentEvidence("");
      setEvidenceName("");
      setReservation(null);
      setStep(1);
      setView("history");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to submit the recharge request.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#f2f8f4] pb-28 text-slate-900">
        <header className="rounded-b-[2rem] bg-[#78b85c] px-4 pb-8 pt-5 text-emerald-950 sm:px-8">
          <div className="mx-auto max-w-3xl">
            <div className="flex items-center justify-between">
              <Link to="/dashboard" aria-label="Back to home" className="rounded-full p-2 hover:bg-white/20">
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-xl font-semibold">
                {view === "history" ? "Recharge Orders" : investmentProduct ? "Recharge for task plan" : "Recharge"}
              </h1>
              {view === "history" ? (
                <button type="button" onClick={() => { setView("recharge"); setMessage(""); }} aria-label="Back to recharge" className="rounded-full p-2 hover:bg-white/20">
                  <X className="h-5 w-5" />
                </button>
              ) : (
                <button type="button" onClick={() => { setView("history"); setMessage(""); }} aria-label="Open recharge history" className="rounded-full p-2 hover:bg-white/20">
                  <History className="h-5 w-5" />
                </button>
              )}
            </div>
            {view === "recharge" && (
              <div className="mt-8">
                <label htmlFor="recharge-amount" className="text-sm font-semibold">Recharge Amount</label>
                <div className="mt-2 flex items-center rounded-full bg-white px-5 py-3 shadow-sm">
                  <span className="border-r border-slate-200 pr-3 text-sm text-slate-500">ETB</span>
                  <input id="recharge-amount" readOnly value={amount} placeholder="Select an available amount" className="min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-slate-400" />
                </div>
              </div>
            )}
          </div>
        </header>

        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          {error && <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
          {message && <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p>}

          {view === "recharge" ? (
            <section className="mt-7">
              {step === 1 ? (
                <>
                  {isProductRecharge ? (
                    <div className="rounded-2xl border border-emerald-200 bg-white p-4">
                      {investmentProductLoading ? (
                        <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
                          <Loader2 className="h-4 w-4 animate-spin" /> Checking product price...
                        </p>
                      ) : investmentProductError ? (
                        <p role="alert" className="text-sm text-rose-800">{investmentProductError}</p>
                      ) : investmentProduct ? (
                        <>
                          <h2 className="text-base font-bold">Task plan: {investmentProduct.name}</h2>
                          <p className="mt-2 text-sm text-slate-600">Transfer this exact amount:</p>
                          <p className="mt-1 text-xl font-extrabold text-emerald-800">{money(investmentProduct.price)}</p>
                          <p className="mt-2 text-xs leading-5 text-slate-600">
                            Your recharge must be verified by an admin before the funds reach your wallet. This submits a recharge request; it does not purchase the product until you complete the purchase after approval.
                          </p>
                        </>
                      ) : null}
                    </div>
                  ) : (
                    <>
                      <h2 className="text-base font-bold">Choose recharge amount</h2>
                      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {tiers.map((tier) => (
                          <button key={tier.amount} type="button" onClick={() => setAmount(String(tier.amount))}
                            className={`rounded-2xl border p-4 text-left transition ${Number(amount) === Number(tier.amount) ? "border-emerald-700 bg-emerald-800 text-white shadow-md" : "border-emerald-900/10 bg-white text-slate-800 hover:border-emerald-500"}`}>
                            <span className="block font-bold">{money(tier.amount)}</span>
                            <span className={`mt-1 block text-xs ${Number(amount) === Number(tier.amount) ? "text-emerald-100" : "text-slate-500"}`}>
                              {Number(tier.bonusRate || 0) > 0 ? `${tier.bonusRate}% bonus after approval` : "Recharge"}
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <h2 className="mt-8 text-base font-bold">Payment destination</h2>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <button type="button" onClick={() => setPaymentDestination("company")}
                      className={`rounded-2xl border p-4 text-left ${paymentDestination === "company" ? "border-emerald-800 bg-emerald-50" : "border-slate-200 bg-white"}`}>
                      <span className="block font-bold">Official SILK ROAD account</span>
                      <span className="mt-1 block text-xs text-slate-500">Direct company payment and admin verification</span>
                    </button>
                    <button
                      type="button"
                      disabled={currentAgentOptions.mode === "user_picks" && !currentAgentOptions.agents.length}
                      onClick={() => setPaymentDestination("agent")}
                      className={`rounded-2xl border p-4 text-left disabled:cursor-not-allowed disabled:opacity-50 ${paymentDestination === "agent" ? "border-emerald-800 bg-emerald-50" : "border-slate-200 bg-white"}`}
                    >
                      <span className="block font-bold">Agent collection</span>
                      <span className="mt-1 block text-xs text-slate-500">
                        {currentAgentOptions.mode === "auto_assign"
                          ? "An available agent is selected when you reserve."
                          : currentAgentOptions.agents.length
                            ? `${currentAgentOptions.agents.length} agent${currentAgentOptions.agents.length === 1 ? "" : "s"} currently have enough room.`
                            : "No available agent has enough room for this amount."}
                      </span>
                    </button>
                  </div>

                  {paymentDestination === "agent" && currentAgentOptions.mode === "user_picks" && (
                    <div className="mt-4 space-y-2">
                      {currentAgentOptions.agents.map((agent) => (
                        <label key={agent.id} className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 ${selectedAgentId === agent.id ? "border-emerald-700 bg-emerald-50" : "border-slate-200 bg-white"}`}>
                          <span className="flex items-center gap-3">
                            <input type="radio" name="collection-agent" checked={selectedAgentId === agent.id} onChange={() => setSelectedAgentId(agent.id)} />
                            <span>
                              <span className="block text-sm font-semibold">{agent.name}</span>
                              <span className="block text-xs text-slate-500">{agent.method === "bank" ? "Bank" : "Telebirr"} · room {money(agent.roomMinor / 100)}</span>
                            </span>
                          </span>
                        </label>
                      ))}
                      {currentAgentOptions.totalPages > 1 && (
                        <div className="flex items-center justify-between pt-2 text-xs">
                          <button type="button" disabled={currentAgentOptions.page <= 1} onClick={() => setAgentOptionsPage((page) => Math.max(1, page - 1))} className="rounded border border-slate-200 px-3 py-1.5 disabled:opacity-40">Previous</button>
                          <span>Page {currentAgentOptions.page} of {currentAgentOptions.totalPages}</span>
                          <button type="button" disabled={currentAgentOptions.page >= currentAgentOptions.totalPages} onClick={() => setAgentOptionsPage((page) => page + 1)} className="rounded border border-slate-200 px-3 py-1.5 disabled:opacity-40">Next</button>
                        </div>
                      )}
                    </div>
                  )}

                  {paymentDestination === "company" && (
                    <>
                      <h2 className="mt-8 text-base font-bold">Payment method</h2>
                      <div className="mt-3 grid grid-cols-2 gap-3">
                        {[
                          ["bank", "Commercial Bank of Ethiopia", "CBE bank transfer"],
                          ["telebirr", "Telebirr", "Telebirr transfer"],
                        ].map(([method, title, caption]) => {
                          const enabled = availableMethods.includes(method);
                          return (
                            <button key={method} type="button" disabled={!enabled} onClick={() => setPaymentMethod(method)}
                              className={`flex min-h-[76px] items-center gap-3 rounded-2xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${paymentMethod === method ? "border-emerald-800 bg-emerald-800 text-white" : "border-emerald-900/10 bg-white text-slate-800 hover:border-emerald-500"}`}>
                              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${paymentMethod === method ? "border-white" : "border-slate-400"}`}>
                                {paymentMethod === method && <span className="h-2.5 w-2.5 rounded-full bg-white" />}
                              </span>
                              <span className="min-w-0">
                                <span className="block text-sm font-bold leading-tight">{title}</span>
                                <span className={`mt-1 block text-[10px] ${paymentMethod === method ? "text-emerald-100" : "text-slate-500"}`}>{enabled ? caption : "Unavailable"}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      {!availableMethods.length && <p className="mt-3 text-sm text-amber-800">Payment instructions have not been configured yet.</p>}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={continueToPayment}
                    disabled={
                      reservationLoading ||
                      paymentDestination === "company" && !availableMethods.length ||
                      paymentDestination === "agent" &&
                        currentAgentOptions.mode === "user_picks" && !selectedAgentId ||
                      investmentProductLoading ||
                      (isProductRecharge ? !selectedProductAmount : !tiers.length)
                    }
                    className="mt-8 flex w-full items-center justify-center gap-2 rounded-full bg-emerald-800 px-5 py-3.5 font-bold text-white shadow-lg shadow-emerald-900/10 transition hover:bg-emerald-900 disabled:opacity-50">
                    {reservationLoading ? "Reserving agent..." : paymentDestination === "agent" ? "Reserve agent & continue" : "Continue to payment"}
                    {!reservationLoading && <ArrowLeft className="h-4 w-4 rotate-180" />}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={returnToDestinationSelection} className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-emerald-800">
                    <ArrowLeft className="h-4 w-4" /> Change amount or method
                  </button>
                  {paymentDestination === "agent" && (
                    <p role={reservationSeconds > 0 ? "status" : "alert"} className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                      {reservationSeconds > 0
                        ? `Reserved for ${Math.floor(reservationSeconds / 60).toString().padStart(2, "0")}:${(reservationSeconds % 60).toString().padStart(2, "0")}. Agent: ${supportAgent?.name || "Assigned agent"}.`
                        : "This reservation expired. Return and reserve an agent again before paying."}
                    </p>
                  )}
                  <section className="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
                    <div className="text-center">
                      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-800">
                        <CreditCard className="h-6 w-6" />
                      </span>
                      <p className="mt-2 text-xs font-bold tracking-[0.2em] text-emerald-800">{paymentDestination === "agent" ? `COLLECTION AGENT · ${supportAgent?.name || ""}` : "SILK ROAD"}</p>
                      <h2 className="mt-4 font-bold">{providerName(paymentMethod)} transfer</h2>
                    </div>
                    <dl className="mt-5 space-y-4 rounded-2xl bg-[#fbfdfb] p-4 text-sm">
                      <div>
                        <dt className="text-xs text-slate-500">Payment method</dt>
                        <dd className="mt-1 font-semibold">{providerName(paymentMethod)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Account holder</dt>
                        <dd className="mt-1 flex items-center justify-between gap-3 font-semibold">
                          <span>{selectedAccount?.accountName || "Account name not provided"}</span>
                          {selectedAccount?.accountName && (
                            <button type="button" onClick={() => copyText("name", selectedAccount.accountName)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white">
                              {copied === "name" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                              {copied === "name" ? "Copied" : "Copy"}
                            </button>
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Account / phone</dt>
                        <dd className="mt-1 flex items-center justify-between gap-3 font-semibold text-emerald-800">
                          <span className="break-all">{selectedAccount?.accountNumber}</span>
                          <button type="button" onClick={() => copyText("account", selectedAccount.accountNumber)} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white">
                            {copied === "account" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                            {copied === "account" ? "Copied" : "Copy"}
                          </button>
                        </dd>
                      </div>
                      <div className="border-t border-slate-100 pt-3">
                        <dt className="text-xs text-slate-500">Exact amount to transfer</dt>
                        <dd className="mt-1 text-lg font-extrabold">{money(amount)}</dd>
                      </div>
                    </dl>
                    <p className="mt-3 text-xs leading-5 text-slate-500">
                      Transfer the exact amount, then enter the transaction reference and attach the receipt. Your wallet is credited only after manual verification.
                      {paymentDestination === "agent" && " The assigned agent records collection, then transfers it to the official account for finance verification before wallet credit."}
                      {investmentProduct && " The task-plan purchase is a separate step after your wallet is credited."}
                    </p>
                    <form onSubmit={submit} className="mt-5 space-y-4">
                      <label className="block text-sm font-semibold">
                        FT Transaction ID / payment reference
                        <input required maxLength={120} value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Enter the actual transfer reference"
                          className="mt-2 w-full rounded-xl border border-emerald-200 bg-white px-4 py-3 font-normal outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100" />
                      </label>
                      <label className="block text-sm font-semibold">
                        Payment receipt
                        <span className="mt-2 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 px-4 py-4 text-sm font-normal text-slate-600">
                          <Upload className="h-5 w-5 text-emerald-800" />
                          <span className="min-w-0 flex-1 truncate">{evidenceName || "Upload image or PDF (max 1 MB)"}</span>
                          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={handleEvidenceChange} className="sr-only" />
                        </span>
                      </label>
                      <button type="submit" disabled={loading || !paymentEvidence}
                        className="flex w-full items-center justify-center gap-2 rounded-full bg-emerald-800 px-5 py-3.5 font-bold text-white shadow-lg shadow-emerald-900/10 hover:bg-emerald-900 disabled:opacity-50">
                        {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Submit for verification"}
                      </button>
                    </form>
                  </section>
                </>
              )}
              <button type="button" onClick={() => setView("history")} className="mx-auto mt-5 block text-sm font-semibold text-emerald-800 underline underline-offset-4">
                Order History →
              </button>
            </section>
          ) : (
            <section className="mt-6">
              <div className="grid grid-cols-4 gap-2">
                {["All", "Pending", "Rejected", "Success"].map((filter) => (
                  <button key={filter} type="button" onClick={() => setHistoryFilter(filter)}
                    className={`rounded-xl border px-2 py-2.5 text-xs font-bold sm:text-sm ${historyFilter === filter ? "border-emerald-700 bg-emerald-800 text-white" : "border-emerald-200 bg-white text-emerald-900"}`}>
                    {filter}
                  </button>
                ))}
              </div>
              <div className="mt-4 space-y-3">
                {filteredDeposits.map((deposit) => {
                  const label = statusLabel(deposit.status);
                  return (
                    <article key={deposit._id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="font-bold">{providerName(deposit.paymentMethod)}</h2>
                          <p className="mt-1 text-xs text-slate-500">{new Date(deposit.createdAt).toLocaleString()}</p>
                        </div>
                        <span className={`rounded-full px-3 py-1 text-xs font-bold ${label === "Success" ? "bg-emerald-100 text-emerald-800" : label === "Rejected" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"}`}>{label}</span>
                      </div>
                      <p className="mt-3 text-sm font-bold">{money(deposit.amount)}</p>
                      {deposit.investmentProductName && (
                        <p className="mt-1 text-xs font-semibold text-emerald-800">
                          Task-plan purchase recharge: {deposit.investmentProductName}
                        </p>
                      )}
                      <p className="mt-1 break-all text-xs text-slate-500">Order: {deposit.orderId || deposit._id}</p>
                      <p className="mt-1 break-all text-xs text-slate-500">Ref: {deposit.originalReference || deposit.reference}</p>
                      {deposit.status === "Pending" && (
                        <p className="mt-2 inline-flex items-center gap-1 text-xs text-amber-800">
                          <Loader2 className="h-3.5 w-3.5" />
                          {deposit.collectionAgentId
                            ? `Agent collection: ${deposit.collectionStatus}. Wallet credit waits for official settlement verification.`
                            : "Awaiting manual verification"}
                        </p>
                      )}
                    </article>
                  );
                })}
                {!filteredDeposits.length && (
                  <div className="rounded-2xl border border-dashed border-emerald-200 bg-white p-8 text-center text-sm text-slate-500">
                    No recharge orders in this category.
                  </div>
                )}
              </div>
              <button type="button" onClick={() => { setView("recharge"); setMessage(""); }} className="mt-5 w-full rounded-full bg-emerald-800 px-5 py-3 font-bold text-white">
                Start a recharge
              </button>
            </section>
          )}
        </div>
      </main>

      {showReminder && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="recharge-reminder-title" className="w-full max-w-xl rounded-[1.75rem] bg-white p-6 shadow-2xl sm:p-9">
            <h2 id="recharge-reminder-title" className="text-2xl font-extrabold text-[#26342d]">Warm reminder</h2>
            <ol className="mt-5 list-decimal space-y-3 pl-6 text-base leading-7 text-slate-600">
              <li>Select CBE or Telebirr.</li>
              <li>Transfer the exact amount to the recipient shown on your payment instructions.</li>
              <li>Enter the actual transfer receipt reference and attach your evidence. Approval follows manual verification.</li>
            </ol>
            <button type="button" onClick={() => setShowReminder(false)} className="mt-7 w-full rounded-full border-[4px] border-emerald-200 bg-emerald-700 py-4 text-lg font-semibold text-white shadow-sm hover:bg-emerald-800">
              Okay
            </button>
          </section>
        </div>
      )}
    </>
  );
}
