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
  marketplaceDescription: "Browse the store catalog and track orders separately from cycle products.",
};

export default function SystemSettings() {
  const [minWithdrawal, setMinWithdrawal] = useState("200");
  const [dailyWithdrawalLimit, setDailyWithdrawalLimit] = useState("0");
  const [monthlyWithdrawalLimit, setMonthlyWithdrawalLimit] = useState("0");
  const [dailyBonus, setDailyBonus] = useState("50");
  const [platformFee, setPlatformFee] = useState("5");
  const [rechargeAccounts, setRechargeAccounts] = useState([]);
  const [rechargeCommissionTiers, setRechargeCommissionTiers] = useState([]);
  const [investmentReferralSettings, setInvestmentReferralSettings] = useState({
    maxDepth: "4",
    teamA: "0",
    teamB: "0",
    teamC: "0",
    teamD: "0",
  });
  const [vipSettings, setVipSettings] = useState({
    enabled: false,
    minimumSpend: "0",
    referralUpliftPercent: "0",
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
        setDailyBonus(String(data.dailyBonus));
        setPlatformFee(String(data.platformFee));
        setRechargeAccounts(data.rechargeAccounts || []);
        setRechargeCommissionTiers(data.rechargeCommissionTiers || []);
        setInvestmentReferralSettings({
          maxDepth: String(data.investmentReferralSettings?.maxDepth ?? 4),
          teamA: String(data.investmentReferralSettings?.teamA ?? 0),
          teamB: String(data.investmentReferralSettings?.teamB ?? 0),
          teamC: String(data.investmentReferralSettings?.teamC ?? 0),
          teamD: String(data.investmentReferralSettings?.teamD ?? 0),
        });
        setVipSettings({
          enabled: Boolean(data.vipSettings?.enabled),
          minimumSpend: String(data.vipSettings?.minimumSpend ?? 0),
          referralUpliftPercent: String(data.vipSettings?.referralUpliftPercent ?? 0),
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
    e.preventDefault();
    setSuccess("");
    setError("");
    setLoading(true);
    try {
      await API.put("/admin/settings", {
        minWithdrawal,
        dailyWithdrawalLimit,
        monthlyWithdrawalLimit,
        dailyBonus,
        platformFee,
        rechargeAccounts,
        rechargeCommissionTiers,
        investmentReferralSettings,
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
    <div className="min-h-screen bg-[#0B132B] text-slate-100">
      <Navbar />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">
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
              ["referralUpliftPercent", "Investment referral commission uplift (%)"],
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
            VIP referral uplift applies to configured investment Team A–D commissions. Task uplift is added to task rewards. Store cashback is credited once when a verified order is completed and reversed if that order is refunded. Cycle-return uplifts increase scheduled credits; configure only against validated product terms and funding.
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

        <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6 md:p-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white">Recharge bonuses</h2>
              <p className="mt-1 text-sm text-slate-400">Set the wallet bonus rate for each recharge tier. Investment referral commissions are configured separately by team level.</p>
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

        <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-6 md:p-8">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-white">Investment referral commissions</h2>
            <p className="mt-1 text-sm text-slate-400">
              Pay configured percentages of an investment product’s purchase price to its direct inviter (Team A) and successive uplines. Store merchandise purchases are excluded. No commission is paid beyond the selected depth.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-slate-300">
              Maximum payable team depth (0 = disabled)
              <select
                value={investmentReferralSettings.maxDepth}
                onChange={(event) => setInvestmentReferralSettings((current) => ({ ...current, maxDepth: event.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
              >
                {[0, 1, 2, 3, 4].map((depth) => <option key={depth} value={depth}>{depth}</option>)}
              </select>
            </label>
            {[
              ["teamA", "Team A — direct inviter (%)"],
              ["teamB", "Team B — second level (%)"],
              ["teamC", "Team C — third level (%)"],
              ["teamD", "Team D — fourth level (%)"],
            ].map(([field, label]) => (
              <label key={field} className="text-sm text-slate-300">
                {label}
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={investmentReferralSettings[field]}
                  onChange={(event) => setInvestmentReferralSettings((current) => ({ ...current, [field]: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
                />
              </label>
            ))}
          </div>
          <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            The combined commission rates, including any enabled VIP referral uplift, cannot exceed 100% of an investment purchase. A rate of 0% pays nothing at that level.
          </p>
          <p className="mt-3 text-xs text-slate-400">Use “Save Settings” below to apply commission levels and the maximum depth.</p>
        </section>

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
      </main>
    </div>
  );
}
