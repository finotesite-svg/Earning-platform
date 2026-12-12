import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Settings } from "lucide-react";
import Navbar from "../../components/Navbar";
import AgentManagement from "./AgentManagement";
import AgentSettlements from "./AgentSettlements";
import Deposits from "./Deposits";
import ManageInvestmentProducts from "./ManageInvestmentProducts";
import ManageStoreOrders from "./ManageStoreOrders";
import ManageStoreProducts from "./ManageStoreProducts";
import ManageTasks from "./ManageTasks";
import Reconciliation from "./Reconciliation";
import Reports from "./Reports";
import Withdrawals from "./Withdrawals";

const areas = [
  { id: "finance", label: "Finance", defaultView: "payouts" },
  { id: "agents", label: "Agents", defaultView: "management" },
  { id: "tasks", label: "Tasks", defaultView: "management" },
  { id: "products", label: "Products & orders", defaultView: "plans" },
  { id: "recharge", label: "Recharge", defaultView: "approvals" },
];

const views = {
  finance: [
    { id: "payouts", label: "Payout requests", component: Withdrawals },
    { id: "settlements", label: "Agent settlements", component: AgentSettlements },
    { id: "reports", label: "Financial reports", component: Reports },
    { id: "reconciliation", label: "Wallet reconciliation", component: Reconciliation },
  ],
  agents: [
    { id: "management", label: "Agent management", component: AgentManagement },
  ],
  tasks: [
    { id: "management", label: "Task management", component: ManageTasks },
  ],
  products: [
    { id: "plans", label: "Task plans", component: ManageInvestmentProducts },
    { id: "store", label: "Store products", component: ManageStoreProducts },
    { id: "orders", label: "Store orders", component: ManageStoreOrders },
    { id: "cycle-review", label: "Cycle reconciliation", component: Reconciliation },
    { id: "cycle-reports", label: "Cycle reports", component: Reports },
  ],
  recharge: [
    { id: "approvals", label: "Recharge approvals", component: Deposits },
  ],
};

function getArea(value) {
  return areas.find((area) => area.id === value) || areas[0];
}

export default function OperationsWorkspace() {
  const [searchParams, setSearchParams] = useSearchParams();
  const area = getArea(searchParams.get("area"));
  const areaViews = views[area.id];
  const activeView = areaViews.find((view) => view.id === searchParams.get("view"))
    || areaViews.find((view) => view.id === area.defaultView);
  const activePanelKey = `${area.id}:${activeView.id}`;
  const [visitedPanels, setVisitedPanels] = useState(() => new Set([activePanelKey]));

  const navigateTo = (areaId, viewId) => {
    const selectedArea = getArea(areaId);
    const selectedView = views[selectedArea.id].some((item) => item.id === viewId)
      ? viewId
      : selectedArea.defaultView;
    setVisitedPanels((visited) => new Set(visited).add(`${selectedArea.id}:${selectedView}`));
    setSearchParams({ area: selectedArea.id, view: selectedView });
  };

  return (
    <div className="min-h-screen bg-[#0B132B] text-slate-100">
      <Navbar />
      <main className="space-y-6 p-4 sm:p-5 md:p-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Admin / Operations
            </p>
            <h1 className="mt-2 text-3xl font-extrabold text-white">Operations workspace</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-400">
              Handle payments, agents, tasks, product orders, and recharges from one place. Existing approvals and server-side rules remain unchanged.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/admin/settings"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-600 px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
            >
              <Settings className="h-4 w-4" /> Platform settings
            </Link>
            <Link
              to="/admin/agent-operations?tab=settings"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-600 px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
            >
              <Settings className="h-4 w-4" /> Agent & support settings
            </Link>
          </div>
        </header>

        <div
          role="group"
          aria-label="Operations areas"
          className="flex gap-2 overflow-x-auto border-b border-slate-700/60 pb-3"
        >
          {areas.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={area.id === item.id}
              id={`operations-area-${item.id}`}
              onClick={() => navigateTo(item.id, item.defaultView)}
              className={`shrink-0 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                area.id === item.id
                  ? "bg-emerald-600 text-white"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <nav aria-label={`${area.label} pages`} className="flex gap-2 overflow-x-auto">
          {areaViews.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={activeView.id === item.id ? "page" : undefined}
              onClick={() => navigateTo(area.id, item.id)}
              className={`shrink-0 rounded-lg border px-3 py-2 text-sm font-semibold ${
                activeView.id === item.id
                  ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                  : "border-slate-700 text-slate-400 hover:bg-slate-800"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {area.id === "recharge" && (
          <aside className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
            <p className="text-sm text-slate-300">
              Recharge payment methods, amount options, and bonuses are configured in Platform settings.
            </p>
            <Link
              to="/admin/settings"
              className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-600"
            >
              Open recharge settings
            </Link>
          </aside>
        )}

        {areas.flatMap((item) => views[item.id].map((panel) => {
          const key = `${item.id}:${panel.id}`;
          if (!visitedPanels.has(key)) return null;
          const Component = panel.component;
          const isActive = activePanelKey === key;
          const props = panel.id === "cycle-review"
            ? { embedded: true, investmentOnly: true }
            : panel.id === "cycle-reports"
              ? { embedded: true, investmentOnly: true }
              : panel.id === "reports"
                ? { embedded: true, excludeInvestmentCycles: true }
                : panel.id === "reconciliation"
                  ? { embedded: true, excludeInvestmentSections: true }
                  : { embedded: true };

          return (
            <div
              key={key}
              id={`operations-panel-${item.id}-${panel.id}`}
              hidden={!isActive}
            >
              <Component {...props} />
            </div>
          );
        }))}
      </main>
    </div>
  );
}
