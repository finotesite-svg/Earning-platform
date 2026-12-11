import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import {
  LayoutDashboard,
  CheckSquare,
  Package,
  Users,
  ClipboardCheck,
  Settings,
  LogOut,
  Wallet,
  UserCircle,
  CircleDollarSign,
  BarChart3,
  Scale,
  LifeBuoy,
} from "lucide-react";

const userLinks = [
  { to: "/dashboard", label: "Home", icon: LayoutDashboard },
  { to: "/wealth", label: "Wealth", icon: BarChart3 },
  { to: "/products", label: "Market", icon: Package, center: true },
  { to: "/tasks", label: "Task", icon: CheckSquare },
  { to: "/mine", label: "Mine", icon: UserCircle },
];

const adminLinks = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/admin/tasks", label: "Tasks", icon: CheckSquare },
  { to: "/admin/products", label: "Products", icon: Package, activePaths: ["/admin/store-products"] },
  { to: "/admin/store-orders", label: "Store orders", icon: ClipboardCheck },
  { to: "/admin/support", label: "Support", icon: LifeBuoy },
  { to: "/admin/agents", label: "Agent management", icon: Users },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/submissions", label: "Submissions", icon: ClipboardCheck },
  { to: "/admin/settings", label: "Settings", icon: Settings },
  { to: "/admin/withdrawals", label: "Payouts", icon: Wallet },
  { to: "/admin/deposits", label: "Recharge approvals", icon: CircleDollarSign },
  { to: "/admin/agent-settlements", label: "Agent settlements", icon: Scale },
  { to: "/admin/reports", label: "Reports", icon: BarChart3 },
  { to: "/admin/reconciliation", label: "Reconciliation", icon: Scale },
];

const agentLinks = [
  { to: "/agent", label: "Agent workspace", icon: LifeBuoy, end: true },
];

function NavigationLink({ link, onClick, admin = false }) {
  const Icon = link.icon;
  const location = useLocation();

  return (
    <NavLink
      to={link.to}
      end={link.end}
      onClick={onClick}
      aria-label={link.center && !admin ? link.label : undefined}
      className={({ isActive }) => {
        const active = isActive || link.activePaths?.includes(location.pathname);
        return `flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition ${active
          ? admin
            ? "bg-purple-600 text-white shadow-lg shadow-purple-950/20"
            : "bg-[#00A86B] text-white shadow-lg shadow-emerald-950/20"
          : "text-slate-400 hover:bg-slate-800/70 hover:text-white"
        }`;
      }}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" />
      <span>{link.label}</span>
    </NavLink>
  );
}

function MobileNavigationLink({ link, admin = false, onClick }) {
  const Icon = link.icon;
  const location = useLocation();

  return (
    <NavLink
      to={link.to}
      end={link.end}
      onClick={onClick}
      className={({ isActive }) => {
        const active = isActive || link.activePaths?.includes(location.pathname);
        return (
        link.center && !admin
          ? `relative -mt-7 flex h-[68px] w-[68px] items-center justify-center rounded-full border-[5px] border-[#f2f8f4] bg-white text-emerald-800 shadow-lg transition ${active ? "ring-2 ring-emerald-300" : "hover:bg-emerald-50"}`
          : `flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[10px] font-semibold transition md:min-w-0 md:flex-row md:gap-2 md:px-4 md:py-3 md:text-sm ${active
            ? admin
              ? "bg-purple-600 text-white"
              : "text-emerald-800"
            : admin
              ? "text-slate-400 hover:bg-slate-800/70 hover:text-white"
              : "text-slate-500 hover:bg-emerald-50 hover:text-emerald-800"
          }`
        );
      }}
    >
      <Icon className={`${link.center && !admin ? "h-7 w-7" : "h-5 w-5"} shrink-0`} />
      {!(link.center && !admin) && <span className="max-w-[4.5rem] truncate">{link.label}</span>}
    </NavLink>
  );
}

export default function Navbar() {
  const { user, logout } = useAuth() || {};
  const navigate = useNavigate();
  const [logoutError, setLogoutError] = useState("");
  const isAdmin = String(user?.role).toLowerCase() === "admin";
  const isAgent = ["support_agent", "finance_operator"].includes(String(user?.role).toLowerCase());
  const isStaff = isAdmin || isAgent;
  const staffLinks = isAdmin ? adminLinks : agentLinks;

  useEffect(() => {
    document.body.classList.toggle("app-with-sidebar", isStaff);
    document.body.classList.toggle("app-with-bottom-nav", Boolean(user));
    return () => {
      document.body.classList.remove("app-with-sidebar");
      document.body.classList.remove("app-with-bottom-nav");
    };
  }, [isStaff, user]);

  const handleLogout = async () => {
    setLogoutError("");
    try {
      await logout?.();
      navigate("/login");
    } catch {
      setLogoutError("Unable to end this session. Please retry.");
    }
  };

  const brandPath = isAdmin ? "/admin" : isAgent ? "/agent" : "/dashboard";
  const visibleUserLinks = isStaff ? [] : userLinks;

  return (
    <>
      <header className={`sticky top-0 z-40 flex h-16 items-center justify-between border-b px-4 shadow-sm ${isStaff ? "border-slate-700/60 bg-[#1C2541] md:hidden" : "border-emerald-100 bg-white"}`}>
        <Link
          to={brandPath}
          className={`flex items-center gap-2.5 text-lg font-bold ${isStaff ? "text-white" : "text-emerald-950"}`}
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 font-extrabold text-emerald-800">
            Ep
          </span>
          <span className="truncate">{isStaff ? "Earning Platform" : "Earning system"}</span>
        </Link>
        {!isStaff && (
          <div className="flex items-center gap-1">
            <Link to="/wallet" aria-label="Open wallet" className="rounded-lg p-2 text-emerald-800 hover:bg-emerald-50">
              <Wallet className="h-5 w-5" />
            </Link>
            <button type="button" onClick={handleLogout} aria-label="Log out" className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-700">
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        )}
      </header>

      {isStaff && (
        <aside className="fixed inset-y-0 left-0 z-50 hidden w-64 flex-col border-r border-slate-700/60 bg-[#1C2541] md:flex">
          <div className="border-b border-slate-700/60 p-5">
            <Link to={brandPath} className="flex items-center gap-3 text-lg font-bold text-white">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 font-extrabold text-[#00A86B]">
                EP
              </span>
              <span>Earning Platform</span>
            </Link>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto p-4" aria-label="Primary navigation">
            {visibleUserLinks.length > 0 && (
              <>
                {visibleUserLinks.map((link) => (
                  <NavigationLink key={link.to} link={link} />
                ))}
              </>
            )}

            {isStaff && (
              <>
                <p className="border-t border-slate-700/60 px-3 pb-2 pt-6 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
                  {isAdmin ? "Admin" : "Agent"}
                </p>
                {staffLinks.map((link) => (
                  <NavigationLink key={link.to} link={link} admin />
                ))}
              </>
            )}
          </nav>

          <div className="border-t border-slate-700/60 p-4">
            <div className="mb-3 flex items-center gap-3 rounded-xl bg-[#0B132B]/70 px-3 py-2.5">
              <CircleDollarSign className="h-5 w-5 shrink-0 text-[#00A86B]" />
              <span className="truncate text-xs font-semibold text-slate-300">
                {user?.phone || "Account"}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2.5 text-sm font-semibold text-red-400 transition hover:bg-red-500/20"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
          </div>
        </aside>
      )}

      <nav
        className=        {isStaff
          ? "fixed inset-x-0 bottom-0 z-40 flex gap-1 overflow-x-auto border-t border-slate-700/60 bg-[#1C2541]/95 px-2 pb-[env(safe-area-inset-bottom)] pt-2 shadow-2xl backdrop-blur md:hidden"
          : "fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-end gap-1 overflow-visible border-t border-emerald-100 bg-white/95 px-2 pb-[env(safe-area-inset-bottom)] pt-3 shadow-[0_-8px_24px_rgba(15,80,54,.08)] backdrop-blur"}
        aria-label="Mobile navigation"
      >
        {visibleUserLinks.map((link) => (
          <MobileNavigationLink key={link.to} link={link} />
        ))}
        {isStaff &&
          staffLinks.map((link) => (
            <MobileNavigationLink key={link.to} link={link} admin />
          ))}
        {isStaff && (
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-w-[4.5rem] shrink-0 flex-col items-center gap-1 rounded-xl px-2 py-2 text-[10px] font-semibold text-red-400 transition hover:bg-red-500/10 md:min-w-0 md:flex-row md:gap-2 md:px-4 md:py-3 md:text-sm"
          >
            <LogOut className="h-5 w-5" />
            <span>Logout</span>
          </button>
        )}
      </nav>
      {logoutError && (
        <p role="alert" className="fixed bottom-20 right-4 z-50 rounded-lg bg-red-950 px-4 py-3 text-sm text-red-200">
          {logoutError}
        </p>
      )}
    </>
  );
}
