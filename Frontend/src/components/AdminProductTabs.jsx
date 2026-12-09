import { NavLink } from "react-router-dom";

const productSections = [
  { to: "/admin/products", label: "Investment cycles", end: true },
  { to: "/admin/store-products", label: "Store catalog", end: true },
];

export default function AdminProductTabs() {
  return (
    <nav
      aria-label="Product management"
      className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1"
    >
      {productSections.map((section) => (
        <NavLink
          key={section.to}
          to={section.to}
          end={section.end}
          className={({ isActive }) =>
            `whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition ${
              isActive
                ? "bg-emerald-800 text-white"
                : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-900"
            }`
          }
        >
          {section.label}
        </NavLink>
      ))}
    </nav>
  );
}
