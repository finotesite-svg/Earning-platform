import { NavLink } from "react-router-dom";

const productTypes = [
  { to: "/products", label: "Store products", end: true },
  { to: "/investment-products", label: "Investment cycles", end: true },
];

export default function MarketplaceTypeTabs() {
  return (
    <nav
      aria-label="Product type"
      className="mb-5 flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border border-emerald-900/10 bg-white p-1"
    >
      {productTypes.map((productType) => (
        <NavLink
          key={productType.to}
          to={productType.to}
          end={productType.end}
          className={({ isActive }) =>
            `whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition ${
              isActive
                ? "bg-emerald-800 text-white"
                : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-900"
            }`
          }
        >
          {productType.label}
        </NavLink>
      ))}
    </nav>
  );
}
