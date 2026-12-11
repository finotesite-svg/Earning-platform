import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Banknote, Users } from "lucide-react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";

export default function AgentManagement() {
  const [agents, setAgents] = useState([]);
  const [financeOperators, setFinanceOperators] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [reviewNotes, setReviewNotes] = useState({});
  const [profileForms, setProfileForms] = useState({});
  const [trustDefaults, setTrustDefaults] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [agentResponse, customerResponse] = await Promise.all([
        API.get("/admin/agents"),
        API.get("/admin/agent-customers"),
      ]);
      setAgents(agentResponse.data.supportAgents || []);
      setFinanceOperators(agentResponse.data.financeOperators || []);
      setCustomers(customerResponse.data || []);
      setTrustDefaults(agentResponse.data.agentTrustLimits || {});
      setProfileForms(Object.fromEntries(
        (agentResponse.data.supportAgents || []).map((agent) => [agent._id, {
          status: agent.agentProfile?.status || "limited",
          isActive: Boolean(agent.isActive),
          trustLevel: agent.agentProfile?.trustLevel || "new",
          maxUnsettledAmountEtb: agent.agentProfile?.maxUnsettledAmountMinor
            ? String(agent.agentProfile.maxUnsettledAmountMinor / 100)
            : "",
          settleWithinHours: agent.agentProfile?.settleWithinHours
            ? String(agent.agentProfile.settleWithinHours)
            : "",
          agentFeeOverrideEnabled: Boolean(agent.agentProfile?.agentFeeOverrideEnabled),
          agentFeeType: agent.agentProfile?.agentFeeType || "fixed",
          agentFeeValue: agent.agentProfile?.agentFeeType === "percent"
            ? String((agent.agentProfile.agentFeeRateBasisPoints || 0) / 100)
            : String((agent.agentProfile?.agentFeeValueMinor || 0) / 100),
          reason: "",
        }]),
      ));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load agent management data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const assignAgent = async (customer, supportAgentId) => {
    setSavingId(String(customer._id));
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/admin/users/${customer._id}/support-agent`, {
        supportAgentId: supportAgentId || null,
      });
      setCustomers((current) => current.map((item) =>
        item._id === customer._id ? data.customer : item,
      ));
      setNotice(`Support assignment updated for ${customer.name}.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to assign the support agent.");
    } finally {
      setSavingId("");
    }
  };

  const reviewAccount = async (agent, status) => {
    const reviewNote = (reviewNotes[agent._id] || "").trim();
    if (!reviewNote) {
      setError("Record what you checked before reviewing a collection account.");
      return;
    }
    setSavingId(agent._id);
    setError("");
    setNotice("");
    try {
      await API.patch(`/admin/agents/${agent._id}/collection-account`, { status, reviewNote });
      await load();
      setNotice(`Collection account ${status.toLowerCase()} for ${agent.name}.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to review the collection account.");
    } finally {
      setSavingId("");
    }
  };

  const saveAgentProfile = async (agent) => {
    const form = profileForms[agent._id] || {};
    const limitMinor = Math.round(Number(form.maxUnsettledAmountEtb) * 100);
    const settleWithinHours = Number(form.settleWithinHours);
    const feeValue = Number(form.agentFeeValue);
    const feeValueMinor = form.agentFeeType === "fixed" ? Math.round(feeValue * 100) : 0;
    const feeRateBasisPoints = form.agentFeeType === "percent" ? Math.round(feeValue * 100) : 0;
    if (!Number.isSafeInteger(limitMinor) || limitMinor <= 0 ||
      !Number.isSafeInteger(settleWithinHours) || settleWithinHours <= 0 ||
      form.agentFeeOverrideEnabled &&
        (!Number.isFinite(feeValue) || feeValue < 0 ||
          form.agentFeeType === "fixed" && !Number.isSafeInteger(feeValueMinor) ||
          form.agentFeeType === "percent" &&
            (!Number.isSafeInteger(feeRateBasisPoints) || feeRateBasisPoints > 10000))) {
      setError("Enter a positive holding limit and a whole-hour settlement deadline.");
      return;
    }
    setSavingId(agent._id);
    setError("");
    setNotice("");
    try {
      const { data } = await API.patch(`/admin/agents/${agent._id}/profile`, {
        status: form.status,
        isActive: form.isActive,
        trustLevel: form.trustLevel,
        maxUnsettledAmountMinor: limitMinor,
        settleWithinHours,
        agentFeeOverrideEnabled: Boolean(form.agentFeeOverrideEnabled),
        agentFeeType: form.agentFeeType,
        agentFeeValueMinor: feeValueMinor,
        agentFeeRateBasisPoints: feeRateBasisPoints,
        reason: form.reason,
      });
      setAgents((current) => current.map((item) => item._id === agent._id ? data.agent : item));
      setNotice(data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to update agent capacity.");
    } finally {
      setSavingId("");
    }
  };

  const updateProfileField = (agentId, field, value) => {
    setProfileForms((current) => {
      const currentForm = current[agentId] || {};
      if (field === "trustLevel" && trustDefaults[value]) {
        return {
          ...current,
          [agentId]: {
            ...currentForm,
            trustLevel: value,
            maxUnsettledAmountEtb: trustDefaults[value].maxUnsettledAmountMinor
              ? String(trustDefaults[value].maxUnsettledAmountMinor / 100)
              : currentForm.maxUnsettledAmountEtb,
            settleWithinHours: trustDefaults[value].settleWithinHours
              ? String(trustDefaults[value].settleWithinHours)
              : currentForm.settleWithinHours,
          },
        };
      }
      return {
        ...current,
        [agentId]: { ...currentForm, [field]: value },
      };
    });
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen space-y-6 bg-[#0B132B] p-5 text-slate-100 md:p-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">Admin / Staff controls</p>
            <h1 className="mt-2 flex items-center gap-2 text-3xl font-extrabold text-white">
              <Users className="h-7 w-7 text-emerald-400" /> Agent management
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Assign support agents, review their collection accounts, and manage finance operators.
            </p>
          </div>
          <Link to="/admin/users" className="text-sm font-semibold text-emerald-300 underline underline-offset-4">
            Manage staff roles
          </Link>
        </header>

        {(error || notice) && (
          <p role={error ? "alert" : "status"} className={`rounded-xl p-4 text-sm ${error ? "bg-rose-500/10 text-rose-300" : "bg-emerald-500/10 text-emerald-300"}`}>
            {error || notice}
          </p>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-700/50 bg-[#1C2541]">
          <div className="border-b border-slate-700/50 p-5">
            <h2 className="text-lg font-bold text-white">Collection accounts awaiting approval</h2>
            <p className="mt-1 text-sm text-slate-400">Approve an account only after checking that it is authorized for collections.</p>
          </div>
          <div className="divide-y divide-slate-700/50">
            {agents.filter((agent) => agent.collectionAccount?.status === "Pending").map((agent) => (
              <article key={agent._id} className="grid gap-4 p-5 lg:grid-cols-[1fr_1fr_2fr_auto] lg:items-center">
                <div>
                  <p className="font-bold text-white">{agent.name}</p>
                  <p className="text-xs text-slate-400">{agent.phone}</p>
                </div>
                <div className="text-sm text-slate-300">
                  <p className="font-semibold">{agent.collectionAccount.method}</p>
                  <p className="font-mono text-xs">{agent.collectionAccount.accountNumber}</p>
                  <p className="text-xs text-slate-400">{agent.collectionAccount.accountName}</p>
                </div>
                <label className="text-xs text-slate-400">
                  Verification note
                  <input
                    value={reviewNotes[agent._id] || ""}
                    onChange={(event) => setReviewNotes((current) => ({ ...current, [agent._id]: event.target.value }))}
                    maxLength={300}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-sm text-white"
                    placeholder="Record what you verified"
                  />
                </label>
                <div className="flex gap-2">
                  <button type="button" disabled={savingId === agent._id} onClick={() => reviewAccount(agent, "Approved")} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
                    Approve
                  </button>
                  <button type="button" disabled={savingId === agent._id} onClick={() => reviewAccount(agent, "Rejected")} className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-300 disabled:opacity-50">
                    Reject
                  </button>
                </div>
              </article>
            ))}
            {!loading && !agents.some((agent) => agent.collectionAccount?.status === "Pending") && (
              <p className="p-5 text-sm text-slate-400">No collection accounts are awaiting review.</p>
            )}
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-700/50 bg-[#1C2541]">
          <div className="border-b border-slate-700/50 p-5">
            <h2 className="text-lg font-bold text-white">Customer support assignments</h2>
            <p className="mt-1 text-sm text-slate-400">New tickets and eligible agent-collected deposits follow this assignment.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-[#0B132B] text-xs uppercase text-slate-400">
                <tr>
                  <th className="p-4">Customer</th>
                  <th className="p-4">Assigned support agent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {customers.map((customer) => (
                  <tr key={customer._id}>
                    <td className="p-4">
                      <p className="font-semibold text-white">{customer.name}</p>
                      <p className="text-xs text-slate-400">{customer.phone}</p>
                    </td>
                    <td className="p-4">
                      <select
                        value={customer.supportAgentId?._id || ""}
                        disabled={savingId === customer._id}
                        onChange={(event) => assignAgent(customer, event.target.value)}
                        aria-label={`Support agent for ${customer.name}`}
                        className="w-full max-w-sm rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white disabled:opacity-50"
                      >
                        <option value="">No agent assigned</option>
                        {agents.map((agent) => (
                          <option key={agent._id} value={agent._id}>{agent.name} · {agent.phone}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
                {!loading && !customers.length && (
                  <tr><td colSpan={2} className="p-6 text-center text-slate-400">No customers found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <article className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-5">
            <h2 className="flex items-center gap-2 font-bold text-white"><Users className="h-5 w-5 text-emerald-400" /> Support agents ({agents.length})</h2>
            <p className="mt-2 text-sm text-slate-400">Set a trust level and its default capacity before activating collections. Collection accounts must also be approved.</p>
            {agents.map((agent) => (
              <div key={agent._id} className="mt-4 rounded-xl border border-slate-700/60 bg-[#0B132B] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-white">{agent.name} · {agent.phone}</p>
                    <p className="text-xs text-slate-400">
                      Account: {agent.collectionAccount?.status || "not submitted"} · Account active: {agent.isActive ? "yes" : "no"}
                    </p>
                    <p className="text-xs text-slate-400">
                      Overdue warnings: {agent.agentProfile?.overdueWarningCount || 0}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Reserved {((agent.agentProfile?.pendingAmountMinor || 0) / 100).toFixed(2)} ETB · Unsettled {((agent.agentProfile?.unsettledAmountMinor || 0) / 100).toFixed(2)} ETB
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-700 px-2 py-1 text-xs font-bold capitalize">{agent.agentProfile?.status || "limited"}</span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(profileForms[agent._id]?.isActive)}
                      onChange={(event) => updateProfileField(agent._id, "isActive", event.target.checked)}
                    />
                    Account enabled
                  </label>
                  <label className="text-xs text-slate-400">
                    Status
                    <select value={profileForms[agent._id]?.status || "limited"} onChange={(event) => updateProfileField(agent._id, "status", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#1C2541] px-2 py-2 text-white">
                      <option value="active">Active</option>
                      <option value="limited">Limited</option>
                      <option value="suspended">Suspended</option>
                    </select>
                  </label>
                  <label className="text-xs text-slate-400">
                    Trust level
                    <select value={profileForms[agent._id]?.trustLevel || "new"} onChange={(event) => updateProfileField(agent._id, "trustLevel", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#1C2541] px-2 py-2 text-white">
                      <option value="new">New</option>
                      <option value="standard">Standard</option>
                      <option value="trusted">Trusted</option>
                    </select>
                  </label>
                  <label className="text-xs text-slate-400">
                    Max unsettled (ETB)
                    <input type="number" min="0.01" step="0.01" value={profileForms[agent._id]?.maxUnsettledAmountEtb || ""} onChange={(event) => updateProfileField(agent._id, "maxUnsettledAmountEtb", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#1C2541] px-2 py-2 text-white" />
                  </label>
                  <label className="text-xs text-slate-400">
                    Settle within (hours)
                    <input type="number" min="1" max="720" step="1" value={profileForms[agent._id]?.settleWithinHours || ""} onChange={(event) => updateProfileField(agent._id, "settleWithinHours", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#1C2541] px-2 py-2 text-white" />
                  </label>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(profileForms[agent._id]?.agentFeeOverrideEnabled)}
                      onChange={(event) => updateProfileField(agent._id, "agentFeeOverrideEnabled", event.target.checked)}
                    />
                    Override default agent fee
                  </label>
                  <label className="text-xs text-slate-400">
                    Fee type
                    <select
                      value={profileForms[agent._id]?.agentFeeType || "fixed"}
                      onChange={(event) => updateProfileField(agent._id, "agentFeeType", event.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#1C2541] px-2 py-2 text-white"
                    >
                      <option value="fixed">Fixed ETB per collection</option>
                      <option value="percent">Percent of collection</option>
                    </select>
                  </label>
                  <label className="text-xs text-slate-400">
                    {profileForms[agent._id]?.agentFeeType === "percent" ? "Fee percentage" : "Fixed fee (ETB)"}
                    <input
                      type="number"
                      min="0"
                      max={profileForms[agent._id]?.agentFeeType === "percent" ? "100" : undefined}
                      step="0.01"
                      value={profileForms[agent._id]?.agentFeeValue ?? "0"}
                      onChange={(event) => updateProfileField(agent._id, "agentFeeValue", event.target.value)}
                      disabled={!profileForms[agent._id]?.agentFeeOverrideEnabled}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#1C2541] px-2 py-2 text-white disabled:opacity-50"
                    />
                  </label>
                </div>
                <label className="mt-3 block text-xs text-slate-400">
                  Reason for suspension or reactivation
                  <input
                    value={profileForms[agent._id]?.reason || ""}
                    onChange={(event) => updateProfileField(agent._id, "reason", event.target.value)}
                    maxLength={500}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#1C2541] px-3 py-2 text-white"
                    placeholder="Required when suspending or reactivating"
                  />
                </label>
                <button type="button" disabled={savingId === agent._id} onClick={() => saveAgentProfile(agent)} className="mt-3 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
                  Save capacity profile
                </button>
              </div>
            ))}
          </article>
          <article className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-5">
            <h2 className="flex items-center gap-2 font-bold text-white"><Banknote className="h-5 w-5 text-emerald-400" /> Finance operators ({financeOperators.length})</h2>
            <p className="mt-2 text-sm text-slate-400">Only these operators can submit payout references and transfer evidence; admins verify completion.</p>
            {financeOperators.map((operator) => (
              <p key={operator._id} className="mt-3 text-sm text-slate-300">{operator.name} · {operator.phone}</p>
            ))}
          </article>
        </section>
      </main>
    </>
  );
}
