import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import Navbar from "../../components/Navbar";
import ManageInvestmentProducts from "./ManageInvestmentProducts";
import Reconciliation from "./Reconciliation";
import Reports from "./Reports";

const tabs = [
  { id: "products", label: "Plan products" },
  { id: "reconciliation", label: "Cycle reconciliation" },
  { id: "reports", label: "Cycle reports" },
];

export default function InvestmentOperations() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const activeTab = tabs.some((tab) => tab.id === requestedTab)
    ? requestedTab
    : "products";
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
            Admin / Finance
          </p>
          <h1 className="mt-2 text-3xl font-extrabold text-white">
            Investment operations
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-400">
            Manage task-plan products, review investment-cycle returns, and inspect cycle activity. Purchase and return availability remain controlled by server configuration.
          </p>
        </header>

        <div
          role="tablist"
          aria-label="Investment operations sections"
          className="flex flex-wrap gap-2 border-b border-slate-700/60 pb-3"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`investment-operations-tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              aria-controls={`investment-operations-panel-${tab.id}`}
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
            id={`investment-operations-panel-${tab.id}`}
            role="tabpanel"
            aria-labelledby={`investment-operations-tab-${tab.id}`}
            hidden={activeTab !== tab.id}
          >
            {visitedTabs.has(tab.id) && tab.id === "products" && (
              <ManageInvestmentProducts embedded />
            )}
            {visitedTabs.has(tab.id) && tab.id === "reconciliation" && (
              <Reconciliation embedded investmentOnly />
            )}
            {visitedTabs.has(tab.id) && tab.id === "reports" && (
              <Reports embedded investmentOnly />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
