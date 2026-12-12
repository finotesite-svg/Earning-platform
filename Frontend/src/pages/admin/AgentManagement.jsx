import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Banknote, Users } from "lucide-react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";

export default function AgentManagement({ embedded = false } = {}) {
  const [agents, setAgents] = useState([]);
  const [financeOperators, setFinanceOperators] = useState([]);
  const [reconciliation, setReconciliation] = useState(null);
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
      const [agentResponse, reconciliationResponse] = await Promise.all([
        API.get("/admin/agents"),
        API.get("/admin/agents/reconciliation?page=1&limit=50"),
      ]);
      setAgents(agentResponse.data.supportAgents || []);
      setFinanceOperators(agentResponse.data.financeOperators || []);
      setReconciliation(reconciliationResponse.data);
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
      {!embedded && <Navbar />}
      <main className={embedded ? "space-y-6" : "min-h-screen space-y-6 bg-[#0B132B] p-5 text-slate-100 md:p-8"}>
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
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead className="bg-[#0B132B] text-xs uppercase text-slate-400">
                <tr>
                  <th className="p-4">Agent</th>
                  <th className="p-4">Payment account</th>
                  <th className="p-4">Review note</th>
                  <th className="p-4 text-right">Review account</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {agents.filter((agent) => agent.collectionAccount?.status === "Pending").map((agent) => (
                  <tr key={agent._id} className="align-top">
                    <td className="p-4">
                      <p className="font-semibold text-white">{agent.name}</p>
                      <p className="mt-1 text-xs text-slate-400">{agent.phone}</p>
                    </td>
                    <td className="p-4 text-sm text-slate-300">
                      <p className="font-semibold capitalize">{agent.collectionAccount.method}</p>
                      <p className="mt-1 font-mono text-xs">{agent.collectionAccount.accountNumber}</p>
                      <p className="mt-1 text-xs text-slate-400">{agent.collectionAccount.accountName}</p>
                    </td>
                    <td className="p-4">
                      <input
                        aria-label={`Verification note for ${agent.name}`}
                        value={reviewNotes[agent._id] || ""}
                        onChange={(event) => setReviewNotes((current) => ({ ...current, [agent._id]: event.target.value }))}
                        maxLength={300}
                        className="w-full min-w-64 rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-sm text-white"
                        placeholder="Record what you verified"
                      />
                    </td>
                    <td className="p-4">
                      <div className="flex justify-end gap-2">
                        <button type="button" disabled={savingId === agent._id} onClick={() => reviewAccount(agent, "Approved")} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
                          Approve
                        </button>
                        <button type="button" disabled={savingId === agent._id} onClick={() => reviewAccount(agent, "Rejected")} className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-300 disabled:opacity-50">
                          Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && !agents.some((agent) => agent.collectionAccount?.status === "Pending") && (
                  <tr><td colSpan={4} className="p-5 text-center text-sm text-slate-400">No collection accounts are awaiting review.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {reconciliation && (
          <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-5">
            <h2 className="font-bold text-white">Agent counter reconciliation</h2>
            <p className="mt-1 text-sm text-slate-400">
              Reconciled {new Date(reconciliation.reconciledAt).toLocaleString()} · {reconciliation.mismatchCount} mismatches
            </p>
            {reconciliation.mismatches?.length > 0 ? (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-400">
                    <tr><th className="p-2">Agent</th><th className="p-2">Reserved: saved / expected</th><th className="p-2">Unsettled: saved / expected</th><th className="p-2">Overdue orders</th></tr>
                  </thead>
                  <tbody>
                    {reconciliation.mismatches.map((item) => (
                      <tr key={item.agentId} className="border-t border-slate-700/50">
                        <td className="p-2">{item.name} · {item.phone}</td>
                        <td className="p-2">{(item.pendingAmountMinor / 100).toFixed(2)} / {(item.expectedPendingAmountMinor / 100).toFixed(2)} ETB</td>
                        <td className="p-2">{(item.unsettledAmountMinor / 100).toFixed(2)} / {(item.expectedUnsettledAmountMinor / 100).toFixed(2)} ETB</td>
                        <td className="p-2">{item.overdueCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-3 text-sm text-emerald-300">No stored-counter mismatches found.</p>
            )}
          </section>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-700/50 bg-[#1C2541]">
          <div className="border-b border-slate-700/50 p-5">
            <h2 className="flex items-center gap-2 font-bold text-white"><Users className="h-5 w-5 text-emerald-400" /> Support agents ({agents.length})</h2>
            <p className="mt-2 text-sm text-slate-400">Set trust, capacity, fees, and account status. Collection accounts must be approved before activation.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1500px] text-left text-xs">
              <thead className="bg-[#0B132B] uppercase text-slate-400">
                <tr>
                  <th className="p-4">Agent and account</th>
                  <th className="p-4">Risk and balances</th>
                  <th className="p-4">Account access</th>
                  <th className="p-4">Profile and trust level</th>
                  <th className="p-4">Collection limits</th>
                  <th className="p-4">Custom fee</th>
                  <th className="p-4">Change reason</th>
                  <th className="p-4">Save changes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {agents.map((agent) => (
                  <tr key={agent._id} className="align-top">
                    <td className="p-4">
                      <p className="font-semibold text-white">{agent.name}</p>
                      <p className="mt-1 text-slate-400">{agent.phone}</p>
                      <p className="mt-3 text-slate-300">Collection: {agent.collectionAccount?.status || "not submitted"}</p>
                      <p className="mt-1 text-slate-400">Account enabled: {agent.isActive ? "Yes" : "No"}</p>
                    </td>
                    <td className="space-y-1 p-4 text-slate-300">
                      <p>Profile: <span className="capitalize">{agent.agentProfile?.status || "limited"}</span></p>
                      <p>Risk: {agent.agentProfile?.riskScore ?? 0}/100</p>
                      <p>Overdue now / warnings: {agent.agentProfile?.overdueCount || 0} / {agent.agentProfile?.overdueWarningCount || 0}</p>
                      <p>Reserved: {((agent.agentProfile?.pendingAmountMinor || 0) / 100).toFixed(2)} ETB</p>
                      <p>Unsettled: {((agent.agentProfile?.unsettledAmountMinor || 0) / 100).toFixed(2)} ETB</p>
                    </td>
                    <td className="p-4">
                      <label className="flex items-center gap-2 text-slate-300">
                        <input
                          type="checkbox"
                          checked={Boolean(profileForms[agent._id]?.isActive)}
                          onChange={(event) => updateProfileField(agent._id, "isActive", event.target.checked)}
                        />
                        Enabled
                      </label>
                    </td>
                    <td className="space-y-3 p-4">
                      <label className="block text-slate-400">
                        Status
                        <select value={profileForms[agent._id]?.status || "limited"} onChange={(event) => updateProfileField(agent._id, "status", event.target.value)} className="mt-1 w-full min-w-32 rounded-lg border border-slate-700 bg-[#0B132B] px-2 py-2 text-white">
                          <option value="active">Active</option>
                          <option value="limited">Limited</option>
                          <option value="suspended">Suspended</option>
                        </select>
                      </label>
                      <label className="block text-slate-400">
                        Trust
                        <select value={profileForms[agent._id]?.trustLevel || "new"} onChange={(event) => updateProfileField(agent._id, "trustLevel", event.target.value)} className="mt-1 w-full min-w-32 rounded-lg border border-slate-700 bg-[#0B132B] px-2 py-2 text-white">
                          <option value="new">New</option>
                          <option value="standard">Standard</option>
                          <option value="trusted">Trusted</option>
                        </select>
                      </label>
                    </td>
                    <td className="space-y-3 p-4">
                      <label className="block text-slate-400">
                        Max unsettled (ETB)
                        <input type="number" min="0.01" step="0.01" value={profileForms[agent._id]?.maxUnsettledAmountEtb || ""} onChange={(event) => updateProfileField(agent._id, "maxUnsettledAmountEtb", event.target.value)} className="mt-1 w-full min-w-32 rounded-lg border border-slate-700 bg-[#0B132B] px-2 py-2 text-white" />
                      </label>
                      <label className="block text-slate-400">
                        Settle within (hours)
                        <input type="number" min="1" max="720" step="1" value={profileForms[agent._id]?.settleWithinHours || ""} onChange={(event) => updateProfileField(agent._id, "settleWithinHours", event.target.value)} className="mt-1 w-full min-w-32 rounded-lg border border-slate-700 bg-[#0B132B] px-2 py-2 text-white" />
                      </label>
                    </td>
                    <td className="space-y-3 p-4">
                      <label className="flex items-center gap-2 text-slate-300">
                        <input
                          type="checkbox"
                          checked={Boolean(profileForms[agent._id]?.agentFeeOverrideEnabled)}
                          onChange={(event) => updateProfileField(agent._id, "agentFeeOverrideEnabled", event.target.checked)}
                        />
                        Override default fee
                      </label>
                      <label className="block text-slate-400">
                        Fee type
                        <select value={profileForms[agent._id]?.agentFeeType || "fixed"} onChange={(event) => updateProfileField(agent._id, "agentFeeType", event.target.value)} className="mt-1 w-full min-w-44 rounded-lg border border-slate-700 bg-[#0B132B] px-2 py-2 text-white">
                          <option value="fixed">Fixed ETB per collection</option>
                          <option value="percent">Percent of collection</option>
                        </select>
                      </label>
                      <label className="block text-slate-400">
                        {profileForms[agent._id]?.agentFeeType === "percent" ? "Fee percentage" : "Fixed fee (ETB)"}
                        <input
                          type="number"
                          min="0"
                          max={profileForms[agent._id]?.agentFeeType === "percent" ? "100" : undefined}
                          step="0.01"
                          value={profileForms[agent._id]?.agentFeeValue ?? "0"}
                          onChange={(event) => updateProfileField(agent._id, "agentFeeValue", event.target.value)}
                          disabled={!profileForms[agent._id]?.agentFeeOverrideEnabled}
                          className="mt-1 w-full min-w-36 rounded-lg border border-slate-700 bg-[#0B132B] px-2 py-2 text-white disabled:opacity-50"
                        />
                      </label>
                    </td>
                    <td className="p-4">
                      <label className="block text-slate-400">
                        Reason
                        <input
                          value={profileForms[agent._id]?.reason || ""}
                          onChange={(event) => updateProfileField(agent._id, "reason", event.target.value)}
                          maxLength={500}
                          className="w-full min-w-48 rounded-lg border border-slate-700 bg-[#0B132B] px-3 py-2 text-white"
                          placeholder="Required when suspending/reactivating"
                        />
                      </label>
                    </td>
                    <td className="p-4">
                      <button type="button" disabled={savingId === agent._id} onClick={() => saveAgentProfile(agent)} className="whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
                        {savingId === agent._id ? "Saving..." : "Save profile"}
                      </button>
                    </td>
                  </tr>
                ))}
                {!loading && !agents.length && (
                  <tr><td colSpan={8} className="p-6 text-center text-slate-400">No support agents found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-700/50 bg-[#1C2541]">
          <div className="border-b border-slate-700/50 p-5">
            <h2 className="flex items-center gap-2 font-bold text-white"><Banknote className="h-5 w-5 text-emerald-400" /> Finance operators ({financeOperators.length})</h2>
            <p className="mt-2 text-sm text-slate-400">Only these operators can submit payout references and transfer evidence; admins verify completion.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-[#0B132B] text-xs uppercase text-slate-400">
                <tr>
                  <th className="p-4">Name</th>
                  <th className="p-4">Phone</th>
                  <th className="p-4">Access role</th>
                  <th className="p-4">Account status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {financeOperators.map((operator) => (
                  <tr key={operator._id}>
                    <td className="p-4 font-medium text-white">{operator.name}</td>
                    <td className="p-4 text-slate-300">{operator.phone}</td>
                    <td className="p-4 text-slate-300">Finance operator</td>
                    <td className="p-4"><span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300">Active</span></td>
                  </tr>
                ))}
                {!loading && !financeOperators.length && (
                  <tr><td colSpan={4} className="p-6 text-center text-slate-400">No active finance operators.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </>
  );
}
