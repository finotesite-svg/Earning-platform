import { useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import {
  Settings,
  Save,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
} from "lucide-react";

const defaultSiteContent = {
  heroEyebrow: "Silk Road",
  heroTitle: "Connecting Markets",
  heroHighlight: "Creating Opportunities",
  heroDescription: "Explore products, complete tasks, and manage your wallet from one place.",
  heroButtonLabel: "Browse the store",
  heroImageUrl: "",
  marketplaceEyebrow: "Marketplace",
  marketplaceTitle: "Shop physical products",
  marketplaceDescription: "Browse the store catalog and manage task plans separately.",
};

export default function SystemSettings({ agentOnly = false }) {
  const [minWithdrawal, setMinWithdrawal] = useState("200");
  const [dailyWithdrawalLimit, setDailyWithdrawalLimit] = useState("0");
  const [monthlyWithdrawalLimit, setMonthlyWithdrawalLimit] = useState("0");
  const [withdrawalRequiresVerification, setWithdrawalRequiresVerification] = useState(false);
  const [unverifiedDailyWithdrawLimit, setUnverifiedDailyWithdrawLimit] = useState("0");
  const [withdrawalCoolingHours, setWithdrawalCoolingHours] = useState("24");
  const [telegramLinkExpiryMinutes, setTelegramLinkExpiryMinutes] = useState("10");
  const [dailyBonus, setDailyBonus] = useState("50");
  const [platformFee, setPlatformFee] = useState("5");
  const [taskPlanDayTimezone, setTaskPlanDayTimezone] = useState("Africa/Addis_Ababa");
  const [agentAssignmentMode, setAgentAssignmentMode] = useState("user_picks");
  const [reservationDurationMinutes, setReservationDurationMinutes] = useState("30");
  const [agentSuspensionWarningThreshold, setAgentSuspensionWarningThreshold] = useState("");
  const [agentMaxCustomersPerAgent, setAgentMaxCustomersPerAgent] = useState("");
  const [agentRandomAuditPercentage, setAgentRandomAuditPercentage] = useState("0");
  const [agentFeeType, setAgentFeeType] = useState("fixed");
  const [agentFeeFixedEtb, setAgentFeeFixedEtb] = useState("0");
  const [agentFeePercent, setAgentFeePercent] = useState("0");
  const [supportFirstReplyMinutes, setSupportFirstReplyMinutes] = useState("60");
  const [supportResolveHours, setSupportResolveHours] = useState("24");
  const [supportTicketCategories, setSupportTicketCategories] = useState([]);
  const [supportCannedReplies, setSupportCannedReplies] = useState([]);
  const [agentTrustLimits, setAgentTrustLimits] = useState({
    new: { maxUnsettledAmountEtb: "", settleWithinHours: "" },
    standard: { maxUnsettledAmountEtb: "", settleWithinHours: "" },
    trusted: { maxUnsettledAmountEtb: "", settleWithinHours: "" },
  });
  const [rechargeAccounts, setRechargeAccounts] = useState([]);
  const [rechargeCommissionTiers, setRechargeCommissionTiers] = useState([]);
  const [vipSettings, setVipSettings] = useState({
    enabled: false,
    minimumSpend: "0",
    taskUpliftPercent: "0",
    storeOrderCommissionPercent: "0",
    investmentReturnUpliftPercent: "0",
  });
  const [siteContent, setSiteContent] = useState(defaultSiteContent);
  const [announcements, setAnnouncements] = useState([]);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    API.get("/admin/settings")
      .then(({ data }) => {
        setMinWithdrawal(String(data.minWithdrawal));
        setDailyWithdrawalLimit(String(data.dailyWithdrawalLimit ?? 0));
        setMonthlyWithdrawalLimit(String(data.monthlyWithdrawalLimit ?? 0));
        setWithdrawalRequiresVerification(Boolean(data.withdrawalRequiresVerification));
        setUnverifiedDailyWithdrawLimit(
          String((data.unverifiedDailyWithdrawLimitMinor ?? 0) / 100),
        );
        setWithdrawalCoolingHours(String(data.withdrawalCoolingHours ?? 24));
        setTelegramLinkExpiryMinutes(String(data.telegramLinkExpiryMinutes ?? 10));
        setDailyBonus(String(data.dailyBonus));
        setPlatformFee(String(data.platformFee));
        setTaskPlanDayTimezone(data.taskPlanDayTimezone || "Africa/Addis_Ababa");
        setAgentAssignmentMode(data.agentAssignmentMode || "user_picks");
        setReservationDurationMinutes(String(data.reservationDurationMinutes ?? 30));
        setAgentSuspensionWarningThreshold(
          data.agentSuspensionWarningThreshold
            ? String(data.agentSuspensionWarningThreshold)
            : "",
        );
        setAgentMaxCustomersPerAgent(
          data.agentMaxCustomersPerAgent
            ? String(data.agentMaxCustomersPerAgent)
            : "",
        );
        setAgentRandomAuditPercentage(String(data.agentRandomAuditPercentage ?? 0));
        setAgentFeeType(data.agentFeeType || "fixed");
        setAgentFeeFixedEtb(String((data.agentFeeValueMinor ?? 0) / 100));
        setAgentFeePercent(String((data.agentFeeRateBasisPoints ?? 0) / 100));
        setSupportFirstReplyMinutes(String(data.supportFirstReplyMinutes ?? 60));
        setSupportResolveHours(String(data.supportResolveHours ?? 24));
        setSupportTicketCategories(data.supportTicketCategories || []);
        setSupportCannedReplies(data.supportCannedReplies || []);
        setAgentTrustLimits(Object.fromEntries(
          ["new", "standard", "trusted"].map((level) => {
            const configured = data.agentTrustLimits?.[level] || {};
            return [level, {
              maxUnsettledAmountEtb: configured.maxUnsettledAmountMinor
                ? String(configured.maxUnsettledAmountMinor / 100)
                : "",
              settleWithinHours: configured.settleWithinHours
                ? String(configured.settleWithinHours)
                : "",
            }];
          }),
        ));
        setRechargeAccounts(data.rechargeAccounts || []);
        setRechargeCommissionTiers(data.rechargeCommissionTiers || []);
        setVipSettings({
          enabled: Boolean(data.vipSettings?.enabled),
          minimumSpend: String(data.vipSettings?.minimumSpend ?? 0),
          taskUpliftPercent: String(data.vipSettings?.taskUpliftPercent ?? 0),
          storeOrderCommissionPercent: String(data.vipSettings?.storeOrderCommissionPercent ?? 0),
          investmentReturnUpliftPercent: String(data.vipSettings?.investmentReturnUpliftPercent ?? 0),
        });
        setSiteContent({ ...defaultSiteContent, ...data.siteContent });
        setAnnouncements(data.announcements || []);
      })
      .catch((err) =>
        setError(err.response?.data?.message || "Unable to load settings."),
      );
  }, []);

  const handleSave = async (e) => {
    e?.preventDefault();
    setSuccess("");
    setError("");
    setLoading(true);
    try {
      await API.put("/admin/settings", {
        minWithdrawal,
        dailyWithdrawalLimit,
        monthlyWithdrawalLimit,
        withdrawalRequiresVerification,
        unverifiedDailyWithdrawLimitMinor: Math.round(
          Number(unverifiedDailyWithdrawLimit) * 100,
        ),
        withdrawalCoolingHours: Number(withdrawalCoolingHours),
        telegramLinkExpiryMinutes: Number(telegramLinkExpiryMinutes),
        dailyBonus,
        platformFee,
        taskPlanDayTimezone,
        agentAssignmentMode,
        reservationDurationMinutes: Number(reservationDurationMinutes),
        agentSuspensionWarningThreshold: agentSuspensionWarningThreshold
          ? Number(agentSuspensionWarningThreshold)
          : null,
        agentMaxCustomersPerAgent: agentMaxCustomersPerAgent
          ? Number(agentMaxCustomersPerAgent)
          : null,
        agentRandomAuditPercentage: Number(agentRandomAuditPercentage),
        agentFeeType,
        agentFeeValueMinor: Math.round(Number(agentFeeFixedEtb) * 100),
        agentFeeRateBasisPoints: Math.round(Number(agentFeePercent) * 100),
        supportFirstReplyMinutes: Number(supportFirstReplyMinutes),
        supportResolveHours: Number(supportResolveHours),
        supportTicketCategories,
        supportCannedReplies,
        agentTrustLimits: Object.fromEntries(
          Object.entries(agentTrustLimits)
            .filter(([, values]) => values.maxUnsettledAmountEtb && values.settleWithinHours)
            .map(([level, values]) => [level, {
              maxUnsettledAmountMinor: Math.round(Number(values.maxUnsettledAmountEtb) * 100),
              settleWithinHours: Number(values.settleWithinHours),
            }]),
        ),
        rechargeAccounts,
        rechargeCommissionTiers,
        vipSettings,
      });
      setSuccess("System settings updated successfully!");
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update settings.");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSiteContent = async () => {
    setSuccess("");
    setError("");
    setLoading(true);
    try {
      const { data } = await API.put("/admin/site-content", {
        siteContent,
        announcements,
      });
      setSiteContent({ ...defaultSiteContent, ...data.siteContent });
      setAnnouncements(data.announcements || []);
      setSuccess("Home page content and announcements saved.");
    } catch (err) {
      setError(err.response?.data?.message || "Unable to save home page content.");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveRechargeAccounts = async () => {
    setSuccess("");
    setError("");
    setLoading(true);
    try {
      const { data } = await API.put("/admin/recharge-accounts", {
        rechargeAccounts,
      });
      setRechargeAccounts(data.rechargeAccounts || []);
      setSuccess("Recharge accounts saved successfully.");
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to save recharge accounts.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleHeroImageChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 1024 * 1024) {
      setError("Choose a PNG, JPG, or WebP hero image no larger than 1 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setError("");
      setSiteContent((current) => ({
        ...current,
        heroImageUrl: String(reader.result || ""),
      }));
    };
    reader.onerror = () => setError("Unable to read the selected hero image.");
    reader.readAsDataURL(file);
  };

  return (
    <div className={agentOnly ? "text-slate-100" : "min-h-screen bg-[#0B132B] text-slate-100"}>
      {!agentOnly && <Navbar />}

      <main className={agentOnly ? "space-y-6" : "max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8"}>
        {!agentOnly && (
        <div className="bg-[#1C2541] rounded-2xl p-6 border border-slate-700/50 flex items-center space-x-4">
          <div className="w-12 h-12 bg-emerald-500/10 rounded-2xl border border-emerald-500/20 flex items-center justify-center text-[#00A86B]">
            <Settings className="w-6 h-6" />
          </div>

          <div>
            <h1 className="text-2xl font-bold text-white">
              System Settings & Configurations
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              Manage global platform limits, investment referral commissions, bonuses, and fees.
            </p>
          </div>
        </div>
        )}

        {success && (
          <div className="bg-emerald-500/10 border border-emerald-500/50 text-emerald-400 p-4 rounded-xl text-sm flex items-center">
            <CheckCircle2 className="w-5 h-5 mr-2 shrink-0" />
            {success}
          </div>
        )}
        {error && (
          <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-4 rounded-xl text-sm flex items-center">
            <AlertCircle className="w-5 h-5 mr-2 shrink-0" />
            {error}
          </div>
        )}

        {agentOnly && (
        <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6 md:p-8">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-white">Support SLA and replies</h2>
            <p className="mt-1 text-sm text-slate-400">
              Configure first-reply and resolution deadlines, ticket categories, and reusable canned replies.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-slate-300">
              First-reply SLA (minutes)
              <input
                type="number"
                min="1"
                max="10080"
                value={supportFirstReplyMinutes}
                onChange={(event) => setSupportFirstReplyMinutes(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
              />
            </label>
            <label className="text-sm text-slate-300">
              Resolution SLA (hours)
              <input
                type="number"
                min="1"
                max="8760"
                value={supportResolveHours}
                onChange={(event) => setSupportResolveHours(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
              />
            </label>
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <fieldset className="space-y-3">
              <legend className="text-sm font-bold text-white">Ticket categories</legend>
              {supportTicketCategories.map((category, index) => (
                <div key={index} className="grid grid-cols-[1fr_auto_auto] gap-2">
                  <input
                    value={category.name}
                    maxLength={80}
                    onChange={(event) => setSupportTicketCategories((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, name: event.target.value } : item))}
                    className="rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-sm text-white"
                  />
                  <label className="flex items-center gap-1 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={category.isActive !== false}
                      onChange={(event) => setSupportTicketCategories((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, isActive: event.target.checked } : item))}
                    />
                    Active
                  </label>
                  <button type="button" onClick={() => setSupportTicketCategories((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="text-rose-300" aria-label="Remove category"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
              <button type="button" onClick={() => setSupportTicketCategories((current) => [...current, { name: "", isActive: true }])} className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-300"><Plus className="h-4 w-4" /> Add category</button>
            </fieldset>
            <fieldset className="space-y-3">
              <legend className="text-sm font-bold text-white">Canned replies</legend>
              {supportCannedReplies.map((reply, index) => (
                <div key={index} className="grid gap-2 rounded-xl border border-slate-700 bg-[#0B132B] p-3">
                  <input
                    value={reply.title}
                    maxLength={120}
                    placeholder="Reply title"
                    onChange={(event) => setSupportCannedReplies((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, title: event.target.value } : item))}
                    className="rounded-lg border border-slate-700 bg-[#1C2541] px-3 py-2 text-sm text-white"
                  />
                  <textarea
                    rows={3}
                    value={reply.message}
                    maxLength={4000}
                    placeholder="Reply message"
                    onChange={(event) => setSupportCannedReplies((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, message: event.target.value } : item))}
                    className="rounded-lg border border-slate-700 bg-[#1C2541] px-3 py-2 text-sm text-white"
                  />
                  <button type="button" onClick={() => setSupportCannedReplies((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="justify-self-end text-xs text-rose-300">Remove</button>
                </div>
              ))}
              <button type="button" onClick={() => setSupportCannedReplies((current) => [...current, { title: "", message: "" }])} className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-300"><Plus className="h-4 w-4" /> Add canned reply</button>
            </fieldset>
          </div>
        </section>
        )}

        {!agentOnly && (
        <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6 md:p-8">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-white">VIP membership</h2>
            <p className="mt-1 text-sm text-slate-400">
              Members qualify through verified store orders and recorded investment-cycle purchases, then require manual approval.
            </p>
          </div>
          <label className="flex items-center gap-3 rounded-xl border border-slate-700/60 bg-[#0B132B] p-4 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={vipSettings.enabled}
              onChange={(event) => setVipSettings((current) => ({ ...current, enabled: event.target.checked }))}
            />
            Enable VIP applications and benefits
          </label>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {[
              ["minimumSpend", "Qualifying purchase threshold (ETB)"],
              ["taskUpliftPercent", "Extra task reward (%)"],
              ["storeOrderCommissionPercent", "Completed store-order cashback (%)"],
              ["investmentReturnUpliftPercent", "Investment-cycle return uplift (%)"],
            ].map(([field, label]) => (
              <label key={field} className="text-sm text-slate-300">
                {label}
                <input
                  type="number"
                  min="0"
                  max={field === "minimumSpend" ? undefined : "100"}
                  step="0.01"
                  value={vipSettings[field]}
                  onChange={(event) => setVipSettings((current) => ({ ...current, [field]: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
                />
              </label>
            ))}
          </div>
          <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            Task uplift is added to capped, approved task rewards. Store cashback is credited once when a verified order is completed and reversed if that order is refunded. Cycle-return uplifts apply only to legacy investment records; configure only against validated product terms and funding.
          </p>
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={handleSave}
              disabled={loading}
              className="inline-flex items-center rounded-xl bg-[#00A86B] px-5 py-3 font-bold text-white hover:bg-[#00915c] disabled:opacity-60"
            >
              <Save className="mr-2 h-5 w-5" />
              {loading ? "Saving..." : "Save Settings"}
            </button>
          </div>
        </section>
        )}

        {!agentOnly && (
        <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6 md:p-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white">Recharge bonuses</h2>
              <p className="mt-1 text-sm text-slate-400">Set the wallet bonus rate for each recharge tier. Direct task-plan purchase bonuses are configured on each plan template.</p>
            </div>
            <button type="button" onClick={() => setRechargeCommissionTiers((current) => [...current, { amount: "", bonusRate: 0, isActive: true }])}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 px-3 py-2 text-sm font-semibold text-emerald-400 hover:bg-emerald-500/10">
              <Plus className="h-4 w-4" /> Add tier
            </button>
          </div>
          <div className="mt-5 space-y-3">
            {rechargeCommissionTiers.map((tier, index) => (
              <div key={`${tier.amount}-${index}`} className="grid gap-3 rounded-xl bg-[#0B132B] p-4 sm:grid-cols-[1fr_1fr_auto_auto]">
                {[
                  ["amount", "Recharge (ETB)"],
                  ["bonusRate", "User bonus (%)"],
                ].map(([field, label]) => (
                  <label key={field} className="text-xs text-slate-400">{label}
                    <input type="number" min={field === "amount" ? "0.01" : "0"} max={field === "amount" ? undefined : "100"} value={tier[field]}
                      onChange={(event) => setRechargeCommissionTiers((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: event.target.value } : item))}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#1C2541] px-3 py-2 text-sm text-white" />
                  </label>
                ))}
                <button type="button" onClick={() => setRechargeCommissionTiers((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, isActive: item.isActive === false } : item))}
                  className={`self-end rounded-lg border px-3 py-2 text-xs font-semibold ${tier.isActive === false ? "border-slate-600 text-slate-400" : "border-emerald-500/30 text-emerald-300"}`}>
                  {tier.isActive === false ? "Inactive" : "Active"}
                </button>
                <button type="button" onClick={() => setRechargeCommissionTiers((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  className="self-end rounded-lg border border-red-500/30 px-3 py-2 text-red-400 hover:bg-red-500/10" aria-label="Delete recharge tier">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
        )}

        {agentOnly && (
        <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6 md:p-8">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-white">Agent collection capacity</h2>
            <p className="mt-1 text-sm text-slate-400">
              Configure assignment and reservation policy, the overdue warning threshold, plus editable defaults for each trust level. A trust level or suspension policy without limits cannot be activated for collections.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-slate-300">
              Agent assignment
              <select
                value={agentAssignmentMode}
                onChange={(event) => setAgentAssignmentMode(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
              >
                <option value="user_picks">Customer picks an available agent</option>
                <option value="auto_assign">System assigns most available agent</option>
              </select>
            </label>
            <label className="text-sm text-slate-300">
              Reservation duration (minutes)
              <input
                type="number"
                min="1"
                max="1440"
                step="1"
                required
                value={reservationDurationMinutes}
                onChange={(event) => setReservationDurationMinutes(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
              />
            </label>
            <label className="text-sm text-slate-300">
              Overdue warnings before automatic suspension
              <input
                type="number"
                min="1"
                max="1000"
                step="1"
                value={agentSuspensionWarningThreshold}
                onChange={(event) => setAgentSuspensionWarningThreshold(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
              />
            </label>
            <label className="text-sm text-slate-300">
              Maximum assigned customers per agent
              <input
                type="number"
                min="1"
                step="1"
                value={agentMaxCustomersPerAgent}
                onChange={(event) => setAgentMaxCustomersPerAgent(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
              />
            </label>
            <label className="text-sm text-slate-300">
              Random second-review percentage
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                value={agentRandomAuditPercentage}
                onChange={(event) => setAgentRandomAuditPercentage(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
              />
              <span className="mt-1 block text-xs text-slate-500">
                Percentage of agent collections selected for an additional administrator review after settlement verification.
              </span>
            </label>
            <label className="text-sm text-slate-300">
              Default agent fee type
              <select
                value={agentFeeType}
                onChange={(event) => setAgentFeeType(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
              >
                <option value="fixed">Fixed ETB per collection</option>
                <option value="percent">Percent of collection</option>
              </select>
            </label>
            {agentFeeType === "fixed" ? (
              <label className="text-sm text-slate-300">
                Default fixed fee (ETB per collection)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={agentFeeFixedEtb}
                  onChange={(event) => setAgentFeeFixedEtb(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
                />
              </label>
            ) : (
              <label className="text-sm text-slate-300">
                Default percentage fee
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={agentFeePercent}
                  onChange={(event) => setAgentFeePercent(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
                />
              </label>
            )}
          </div>
          <div className="mt-5 grid gap-4 lg:grid-cols-3">
            {["new", "standard", "trusted"].map((level) => (
              <fieldset key={level} className="space-y-3 rounded-xl border border-slate-700 bg-[#0B132B] p-4">
                <legend className="px-2 text-sm font-bold capitalize text-white">{level} trust defaults</legend>
                <label className="block text-xs text-slate-400">
                  Maximum unsettled amount (ETB)
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={agentTrustLimits[level].maxUnsettledAmountEtb}
                    onChange={(event) => setAgentTrustLimits((current) => ({
                      ...current,
                      [level]: { ...current[level], maxUnsettledAmountEtb: event.target.value },
                    }))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#1C2541] px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Settle within (hours)
                  <input
                    type="number"
                    min="1"
                    max="720"
                    step="1"
                    value={agentTrustLimits[level].settleWithinHours}
                    onChange={(event) => setAgentTrustLimits((current) => ({
                      ...current,
                      [level]: { ...current[level], settleWithinHours: event.target.value },
                    }))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#1C2541] px-3 py-2 text-sm text-white"
                  />
                </label>
              </fieldset>
            ))}
          </div>
          <p className="mt-4 text-xs text-slate-400">Limits are stored in minor units.</p>
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={handleSave}
              disabled={loading}
              className="inline-flex items-center rounded-xl bg-[#00A86B] px-5 py-3 font-bold text-white hover:bg-[#00915c] disabled:opacity-60"
            >
              <Save className="mr-2 h-5 w-5" />
              {loading ? "Saving..." : "Save agent configuration"}
            </button>
          </div>
        </section>
        )}

        {!agentOnly && (
        <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6 md:p-8">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-white">Task-plan day boundary</h2>
            <p className="mt-1 text-sm text-slate-400">
              Daily task earnings caps reset at midnight in this IANA timezone. The default is Ethiopia time.
              Direct referral bonuses are configured on each plan template, with no multi-level commission chain.
            </p>
          </div>
          <label className="block max-w-xl text-sm text-slate-300">
            IANA timezone
            <input
              type="text"
              required
              maxLength={64}
              value={taskPlanDayTimezone}
              onChange={(event) => setTaskPlanDayTimezone(event.target.value)}
              placeholder="Africa/Addis_Ababa"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
            />
          </label>
          <p className="mt-3 text-xs text-slate-400">Example: Africa/Addis_Ababa. Use “Save Settings” to apply changes.</p>
        </section>
        )}

        {!agentOnly && (
        <div className="bg-[#1C2541] rounded-2xl p-6 md:p-8 border border-slate-700/50">
          <form onSubmit={handleSave} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  Minimum Withdrawal (ETB)
                </label>
                <input
                  type="number"
                  value={minWithdrawal}
                  onChange={(e) => setMinWithdrawal(e.target.value)}
                  className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white focus:outline-none focus:border-[#00A86B]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  Daily Withdrawal Limit (ETB, 0 = no limit)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={dailyWithdrawalLimit}
                  onChange={(e) => setDailyWithdrawalLimit(e.target.value)}
                  className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white focus:outline-none focus:border-[#00A86B]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  Monthly Withdrawal Limit (ETB, 0 = no limit)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={monthlyWithdrawalLimit}
                  onChange={(e) => setMonthlyWithdrawalLimit(e.target.value)}
                  className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white focus:outline-none focus:border-[#00A86B]"
                />
              </div>

              <div className="md:col-span-2 rounded-xl border border-slate-700/60 bg-[#0B132B] p-4">
                <label className="flex items-start gap-3 text-sm font-medium text-slate-200">
                  <input
                    type="checkbox"
                    checked={withdrawalRequiresVerification}
                    onChange={(event) => setWithdrawalRequiresVerification(event.target.checked)}
                    className="mt-1 accent-[#00A86B]"
                  />
                  Require Telegram verification before withdrawals
                </label>
                <p className="mt-2 text-xs text-slate-400">
                  When disabled, unverified users may withdraw subject to the optional unverified daily limit.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  Unverified Daily Withdrawal Limit (ETB, 0 = use normal limit)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={unverifiedDailyWithdrawLimit}
                  onChange={(event) => setUnverifiedDailyWithdrawLimit(event.target.value)}
                  className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white focus:outline-none focus:border-[#00A86B]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  Withdrawal Cooling Period (hours)
                </label>
                <input
                  type="number"
                  min="0"
                  max="8760"
                  step="1"
                  value={withdrawalCoolingHours}
                  onChange={(event) => setWithdrawalCoolingHours(event.target.value)}
                  className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white focus:outline-none focus:border-[#00A86B]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  Telegram Link Expiry (minutes)
                </label>
                <input
                  type="number"
                  min="1"
                  max="60"
                  step="1"
                  value={telegramLinkExpiryMinutes}
                  onChange={(event) => setTelegramLinkExpiryMinutes(event.target.value)}
                  className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white focus:outline-none focus:border-[#00A86B]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  Daily Bonus (ETB)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={dailyBonus}
                  onChange={(e) => setDailyBonus(e.target.value)}
                  className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white focus:outline-none focus:border-[#00A86B]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  Platform Fee (%)
                </label>
                <input
                  type="number"
                  value={platformFee}
                  onChange={(e) => setPlatformFee(e.target.value)}
                  className="w-full bg-[#0B132B] border border-slate-700/60 rounded-xl py-3 px-4 text-white focus:outline-none focus:border-[#00A86B]"
                />
              </div>
            </div>

            <div className="flex justify-end pt-4">
              <button
                type="submit"
                disabled={loading}
                className="bg-[#00A86B] hover:bg-[#00915c] disabled:opacity-60 text-white font-bold px-6 py-3.5 rounded-xl transition flex items-center shadow-lg shadow-[#00A86B]/20 cursor-pointer"
              >
                <Save className="w-5 h-5 mr-2" />
                {loading ? "Saving..." : "Save Settings"}
              </button>
            </div>
          </form>
        </div>
        )}

        {!agentOnly && (
        <section className="space-y-6 rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6 md:p-8">
          <div>
            <h2 className="text-lg font-bold text-white">Home Page Content</h2>
            <p className="mt-1 text-sm text-slate-400">
              Update promotional text and announcements shown to users. The marketplace links and disclosure notices remain fixed.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {[
              ["heroEyebrow", "Hero eyebrow"],
              ["heroTitle", "Hero title"],
              ["heroHighlight", "Hero highlighted title"],
              ["heroButtonLabel", "Hero button label"],
              ["marketplaceEyebrow", "Marketplace eyebrow"],
              ["marketplaceTitle", "Marketplace title"],
            ].map(([field, label]) => (
              <label key={field} className="block text-sm font-medium text-slate-300">
                {label}
                <input
                  value={siteContent[field]}
                  maxLength={field === "heroButtonLabel" ? 60 : field.endsWith("Title") || field === "heroHighlight" ? 100 : 80}
                  onChange={(event) => setSiteContent((current) => ({
                    ...current,
                    [field]: event.target.value,
                  }))}
                  className="mt-2 w-full rounded-xl border border-slate-700/60 bg-[#0B132B] px-4 py-3 text-white focus:border-[#00A86B] focus:outline-none"
                />
              </label>
            ))}
            <label className="block text-sm font-medium text-slate-300 md:col-span-2">
              Hero description
              <textarea
                value={siteContent.heroDescription}
                maxLength={500}
                rows={3}
                onChange={(event) => setSiteContent((current) => ({
                  ...current,
                  heroDescription: event.target.value,
                }))}
                className="mt-2 w-full rounded-xl border border-slate-700/60 bg-[#0B132B] px-4 py-3 text-white focus:border-[#00A86B] focus:outline-none"
              />
            </label>
            <label className="block text-sm font-medium text-slate-300 md:col-span-2">
              Hero image upload (PNG, JPG, or WebP; max 1 MB)
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleHeroImageChange}
                className="mt-2 block w-full rounded-xl border border-slate-700/60 bg-[#0B132B] px-4 py-3 text-sm text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-700 file:px-3 file:py-2 file:font-semibold file:text-white"
              />
              {siteContent.heroImageUrl && (
                <img
                  src={siteContent.heroImageUrl}
                  alt="Home page hero preview"
                  className="mt-3 h-32 w-full rounded-xl border border-slate-700 object-cover"
                />
              )}
            </label>
            <label className="block text-sm font-medium text-slate-300 md:col-span-2">
              Marketplace description
              <textarea
                value={siteContent.marketplaceDescription}
                maxLength={500}
                rows={3}
                onChange={(event) => setSiteContent((current) => ({
                  ...current,
                  marketplaceDescription: event.target.value,
                }))}
                className="mt-2 w-full rounded-xl border border-slate-700/60 bg-[#0B132B] px-4 py-3 text-white focus:border-[#00A86B] focus:outline-none"
              />
            </label>
          </div>

          <div className="space-y-4 border-t border-slate-700/60 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-white">Announcements</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Active announcements appear on the user home page. Up to 10 can be saved.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAnnouncements((items) => [
                  ...items,
                  { title: "", message: "", isActive: true },
                ])}
                disabled={announcements.length >= 10}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 px-3 py-2 text-sm font-semibold text-emerald-400 hover:bg-emerald-500/10 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" /> Add announcement
              </button>
            </div>
            {announcements.map((announcement, index) => (
              <article
                key={announcement._id || `new-${index}`}
                className="space-y-3 rounded-xl border border-slate-700/60 bg-[#0B132B] p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-sm text-slate-300">
                    <input
                      type="checkbox"
                      checked={announcement.isActive}
                      onChange={(event) => setAnnouncements((items) => items.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, isActive: event.target.checked }
                          : item,
                      ))}
                    />
                    Active
                  </label>
                  <button
                    type="button"
                    onClick={() => setAnnouncements((items) => items.filter((_, itemIndex) => itemIndex !== index))}
                    aria-label="Remove announcement"
                    className="rounded-lg p-2 text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <input
                  value={announcement.title}
                  maxLength={120}
                  placeholder="Announcement title"
                  onChange={(event) => setAnnouncements((items) => items.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, title: event.target.value }
                      : item,
                  ))}
                  className="w-full rounded-lg border border-slate-700 bg-[#1C2541] px-3 py-2 text-sm text-white"
                />
                <textarea
                  value={announcement.message}
                  maxLength={1000}
                  rows={3}
                  placeholder="Announcement message"
                  onChange={(event) => setAnnouncements((items) => items.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, message: event.target.value }
                      : item,
                  ))}
                  className="w-full rounded-lg border border-slate-700 bg-[#1C2541] px-3 py-2 text-sm text-white"
                />
              </article>
            ))}
          </div>

          <div className="flex justify-end border-t border-slate-700/60 pt-5">
            <button
              type="button"
              onClick={handleSaveSiteContent}
              disabled={loading}
              className="inline-flex items-center rounded-xl bg-[#00A86B] px-6 py-3 font-bold text-white hover:bg-[#00915c] disabled:opacity-60"
            >
              <Save className="mr-2 h-5 w-5" />
              {loading ? "Saving..." : "Save Home Content"}
            </button>
          </div>
        </section>
        )}

        {!agentOnly && (
        <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6 md:p-8">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white">Recharge Accounts</h2>
              <p className="mt-1 text-sm text-slate-400">
                These accounts are shown to users when they select Recharge.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setRechargeAccounts((accounts) => [
                  ...accounts,
                  {
                    method: "telebirr",
                    accountNumber: "",
                    accountName: "",
                    logo: "",
                  },
                ])
              }
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 px-3 py-2 text-sm font-semibold text-emerald-400 hover:bg-emerald-500/10"
            >
              <Plus className="h-4 w-4" /> Add
            </button>
          </div>

          <div className="space-y-4">
            {rechargeAccounts.map((account, index) => (
              <div
                key={`${account._id || "new"}-${index}`}
                className="grid gap-3 rounded-xl border border-slate-700/60 bg-[#0B132B] p-4 md:grid-cols-[160px_1fr_1fr_1fr_auto]"
              >
                <select
                  value={account.method}
                  onChange={(event) =>
                    setRechargeAccounts((accounts) =>
                      accounts.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, method: event.target.value }
                          : item,
                      ),
                    )
                  }
                  className="rounded-lg border border-slate-700 bg-[#1C2541] px-3 py-2 text-sm text-white"
                >
                  <option value="telebirr">Telebirr</option>
                  <option value="bank">CBE</option>
                </select>
                <input
                  value={account.accountNumber}
                  onChange={(event) =>
                    setRechargeAccounts((accounts) =>
                      accounts.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, accountNumber: event.target.value }
                          : item,
                      ),
                    )
                  }
                  placeholder="Account number or phone"
                  className="rounded-lg border border-slate-700 bg-[#1C2541] px-3 py-2 text-sm text-white placeholder-slate-500"
                />
                <input
                  value={account.accountName || ""}
                  onChange={(event) =>
                    setRechargeAccounts((accounts) =>
                      accounts.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, accountName: event.target.value }
                          : item,
                      ),
                    )
                  }
                  placeholder="Account holder name (optional)"
                  className="rounded-lg border border-slate-700 bg-[#1C2541] px-3 py-2 text-sm text-white placeholder-slate-500"
                />
                <div className="flex items-center gap-2">
                  {account.logo && (
                    <img
                      src={account.logo}
                      alt={`${account.method} logo preview`}
                      className="h-10 w-10 rounded-lg object-contain"
                    />
                  )}
                  <label className="flex-1 cursor-pointer rounded-lg border border-slate-700 bg-[#1C2541] px-3 py-2 text-center text-sm text-slate-300 hover:border-emerald-500">
                    {account.logo ? "Change logo" : "Upload logo"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/gif,image/webp"
                      className="hidden"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (!file) return;
                        if (file.size > 500 * 1024) {
                          setError("Each payment logo must be 500 KB or smaller.");
                          event.target.value = "";
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = () =>
                          setRechargeAccounts((accounts) =>
                            accounts.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, logo: reader.result }
                                : item,
                            ),
                          );
                        reader.onerror = () =>
                          setError("Unable to read the selected logo.");
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                  {account.logo && (
                    <button
                      type="button"
                      onClick={() =>
                        setRechargeAccounts((accounts) =>
                          accounts.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, logo: "" } : item,
                          ),
                        )
                      }
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRechargeAccounts((accounts) =>
                      accounts.filter((_, itemIndex) => itemIndex !== index),
                    )
                  }
                  className="rounded-lg border border-red-500/30 px-3 py-2 text-red-400 hover:bg-red-500/10"
                  aria-label="Remove recharge account"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {!rechargeAccounts.length && (
              <p className="text-sm text-slate-500">
                No recharge accounts configured. Add one for users to see.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleSaveRechargeAccounts}
            disabled={loading}
            className="mt-6 inline-flex items-center rounded-xl bg-[#00A86B] px-5 py-3 font-bold text-white hover:bg-[#00915c] disabled:opacity-60"
          >
            <Save className="mr-2 h-5 w-5" />
            {loading ? "Saving..." : "Save Recharge Accounts"}
          </button>
        </section>
        )}
      </main>
    </div>
  );
}
