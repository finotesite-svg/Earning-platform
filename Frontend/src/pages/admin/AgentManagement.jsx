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
            <p className="mt-2 text-sm text-slate-400">Agents have access only to assigned tickets and deposit collection tasks.</p>
            {agents.map((agent) => (
              <p key={agent._id} className="mt-3 text-sm text-slate-300">
                {agent.name} · {agent.collectionAccount?.status || "No collection account"}
                {agent.telegramUsername ? ` · @${agent.telegramUsername}` : ""}
              </p>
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
