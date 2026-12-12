import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import Navbar from "../../components/Navbar";
import AgentManagement from "./AgentManagement";
import AgentSettlements from "./AgentSettlements";
import SystemSettings from "./SystemSettings";

const tabs = [
  { id: "agents", label: "Agents" },
  { id: "settings", label: "Agent & support settings" },
  { id: "settlements", label: "Settlements" },
];

export default function AgentOperations() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const activeTab = tabs.some((tab) => tab.id === requestedTab)
    ? requestedTab
    : "agents";
  const [visitedTabs, setVisitedTabs] = useState(() => new Set([activeTab]));

  const selectTab = (tabId) => {
    setVisitedTabs((visited) => new Set(visited).add(tabId));
    setSearchParams({ tab: tabId });
  };

  return (
    <div className="min-h-screen bg-[#0B132B] text-slate-100">
      <Navbar />
      <div className="space-y-6 p-5 md:p-8">
        <header>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
            Admin / Staff controls
          </p>
          <h1 className="mt-2 text-3xl font-extrabold text-white">Agent operations</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-400">
            Manage agent accounts, collection policy, support settings, and settlements from one page. Existing workflows and permissions are unchanged.
          </p>
        </header>

        <div
          role="tablist"
          aria-label="Agent operations sections"
          className="flex flex-wrap gap-2 border-b border-slate-700/60 pb-3"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`agent-operations-tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              aria-controls={`agent-operations-panel-${tab.id}`}
              onClick={() => selectTab(tab.id)}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                activeTab === tab.id
                  ? "bg-emerald-600 text-white"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {tabs.map((tab) => (
          <div
            key={tab.id}
            id={`agent-operations-panel-${tab.id}`}
            role="tabpanel"
            aria-labelledby={`agent-operations-tab-${tab.id}`}
            hidden={activeTab !== tab.id}
          >
            {visitedTabs.has(tab.id) && tab.id === "agents" && <AgentManagement embedded />}
            {visitedTabs.has(tab.id) && tab.id === "settings" && <SystemSettings agentOnly />}
            {visitedTabs.has(tab.id) && tab.id === "settlements" && <AgentSettlements embedded />}
          </div>
        ))}
      </div>
    </div>
  );
}
