import { useEffect, useRef, useState } from "react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import {
  Activity,
  BriefcaseBusiness,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "../../context/useAuth";

const money = (value) => `ETB ${Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const formatDate = (value) => value
  ? new Date(value).toLocaleString()
  : "—";

const formatLedgerAmount = (entry) => {
  const amount = Number(entry.amount || 0);
  const isDebit = amount < 0 || ["withdrawal", "fee"].includes(entry.type);
  return `${isDebit ? "-" : "+"}${money(Math.abs(amount))}`;
};

function UserDetailsDialog({ data, loading, error, onClose }) {
  const user = data?.user;
  const sections = [
    {
      title: "Wallet transactions",
      icon: Wallet,
      items: data?.ledgerEntries || [],
      empty: "No wallet transactions recorded.",
      render: (entry) => (
        <div key={entry._id} className="flex items-start justify-between gap-4 border-b border-slate-700/50 py-3 last:border-0">
          <div>
            <p className="font-medium capitalize text-white">{entry.type.replaceAll("_", " ")}</p>
            <p className="mt-1 text-xs text-slate-400">{formatDate(entry.createdAt)}</p>
          </div>
          <p className={`shrink-0 font-semibold ${formatLedgerAmount(entry).startsWith("-") ? "text-rose-300" : "text-emerald-300"}`}>
            {formatLedgerAmount(entry)}
          </p>
        </div>
      ),
    },
    {
      title: "Task activity",
      icon: Activity,
      items: data?.taskHistory || [],
      empty: "No task activity recorded.",
      render: (item) => (
        <div key={item._id} className="flex items-start justify-between gap-4 border-b border-slate-700/50 py-3 last:border-0">
          <div>
            <p className="font-medium text-white">{item.taskTitle}</p>
            <p className="mt-1 text-xs text-slate-400">{formatDate(item.createdAt)}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm text-slate-200">{item.status}</p>
            {item.rewardSnapshot != null && <p className="mt-1 text-xs text-slate-400">{money(item.rewardSnapshot)}</p>}
          </div>
        </div>
      ),
    },
    {
      title: "Store orders",
      icon: ShoppingBag,
      items: data?.storeOrders || [],
      empty: "No store orders found.",
      render: (order) => (
        <div key={order._id} className="flex items-start justify-between gap-4 border-b border-slate-700/50 py-3 last:border-0">
          <div>
            <p className="font-medium text-white">{order.orderId}</p>
            <p className="mt-1 text-xs text-slate-400">{order.items?.map((item) => `${item.name} × ${item.quantity}`).join(", ")}</p>
            <p className="mt-1 text-xs text-slate-500">{formatDate(order.createdAt)}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-semibold text-white">{money(Number(order.totalMinor || 0) / 100)}</p>
            <p className="mt-1 text-xs text-slate-400">{order.status} · {order.paymentStatus}</p>
          </div>
        </div>
      ),
    },
    {
      title: "Investment cycles",
      icon: BriefcaseBusiness,
      items: data?.investments || [],
      empty: "No investment cycles found.",
      render: (investment) => (
        <div key={investment._id} className="flex items-start justify-between gap-4 border-b border-slate-700/50 py-3 last:border-0">
          <div>
            <p className="font-medium text-white">{investment.productName}</p>
            <p className="mt-1 text-xs text-slate-400">{formatDate(investment.purchasedAt)} · {investment.cycleDays} days</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-semibold text-white">{money(investment.investmentAmount)}</p>
            <p className="mt-1 text-xs text-slate-400">{investment.status} · earned {money(investment.totalEarned)}</p>
          </div>
        </div>
      ),
    },
    {
      title: "Admin activity",
      icon: ShieldCheck,
      items: data?.adminActivity || [],
      empty: "No admin actions recorded for this account.",
      render: (item) => (
        <div key={item._id} className="border-b border-slate-700/50 py-3 last:border-0">
          <div className="flex items-start justify-between gap-4">
            <p className="font-medium capitalize text-white">{item.action.replaceAll("_", " ")}</p>
            <p className="shrink-0 text-xs text-slate-400">{formatDate(item.createdAt)}</p>
          </div>
          <p className="mt-1 text-xs text-slate-400">By {item.actorId?.name || item.adminId?.name || "Admin"}</p>
        </div>
      ),
    },
    {
      title: "Withdrawal risk reviews",
      icon: ShieldAlert,
      items: data?.riskReviews || [],
      empty: "No withdrawal risk flags recorded.",
      render: (item) => (
        <div key={item._id} className="border-b border-slate-700/50 py-3 last:border-0">
          <div className="flex items-start justify-between gap-4">
            <p className="font-medium text-white">{money(item.amount)} · {item.status}</p>
            <p className="shrink-0 text-xs text-slate-400">{formatDate(item.createdAt)}</p>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {item.riskFlags.map((flag) => (
              <span key={flag} className="rounded-full bg-amber-500/10 px-2.5 py-1 text-xs text-amber-300">{flag}</span>
            ))}
          </div>
        </div>
      ),
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-details-title"
        className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#0B132B] shadow-2xl"
      >
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-700 bg-[#0B132B] p-5 sm:p-6">
          <div>
            <h2 id="user-details-title" className="text-xl font-bold text-white">User profile and activity</h2>
            <p className="mt-1 text-sm text-slate-400">Profile, wallet ledger, account activity, and review history.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close user details" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="p-5 sm:p-6">
          {loading ? (
            <p className="py-16 text-center text-slate-400">Loading user details...</p>
          ) : error ? (
            <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">{error}</p>
          ) : user && (
            <div className="space-y-5">
              <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-slate-700 bg-[#1C2541] p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-400">User</p>
                  <p className="mt-2 font-semibold text-white">{user.name}</p>
                  <p className="mt-1 text-sm text-slate-300">{user.phone}</p>
                  {user.referralCode && <p className="mt-2 text-xs text-slate-400">Referral code: {user.referralCode}</p>}
                  {user.referredBy && <p className="mt-1 text-xs text-slate-400">Invited by: {user.referredBy.name} ({user.referredBy.phone})</p>}
                </div>
                <div className="rounded-xl border border-slate-700 bg-[#1C2541] p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-400">Account</p>
                  <p className="mt-2 font-semibold capitalize text-white">{user.role} · {user.isActive ? "Active" : "Blocked"}</p>
                  <p className="mt-1 text-sm text-slate-400">Joined {formatDate(user.createdAt)}</p>
                  <p className="mt-1 text-xs text-slate-400">Daily streak: {user.dailyStreak || 0}</p>
                </div>
                <div className="rounded-xl border border-slate-700 bg-[#1C2541] p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-400">Phone verification</p>
                  <p className={`mt-2 font-semibold ${user.isVerified ? "text-emerald-300" : "text-amber-300"}`}>
                    {user.isVerified ? "Verified by phone OTP" : "Phone not verified"}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">Identity-document verification is not collected by this system.</p>
                </div>
                <div className="rounded-xl border border-slate-700 bg-[#1C2541] p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-400">Wallet balance</p>
                  <p className="mt-2 text-xl font-bold text-white">{money(user.balance)}</p>
                  <p className="mt-1 text-xs text-slate-400">Opening balance: {money(user.ledgerOpeningBalance)}</p>
                </div>
              </section>

              <section className="rounded-xl border border-slate-700 bg-[#1C2541] p-4">
                <h3 className="font-semibold text-white">Payment accounts</h3>
                {user.paymentAccounts?.length ? (
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    {user.paymentAccounts.map((account) => (
                      <div key={account._id} className="rounded-lg border border-slate-700 bg-[#0B132B] p-3 text-sm">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-medium text-white">{account.method === "telebirr" ? "Telebirr" : "CBE"}</span>
                          <span className="text-xs text-slate-400">{account.status}</span>
                        </div>
                        <p className="mt-1 text-slate-300">{account.accountName || "Account holder not provided"}</p>
                        <p className="mt-1 font-mono text-xs text-slate-400">
                          {account.accountNumber ? `Account ending ${account.accountNumber.slice(-4)}` : "Account number unavailable"}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-slate-400">No payment accounts on file.</p>
                )}
              </section>

              <div className="grid gap-5 lg:grid-cols-2">
                {sections.map(({ title, icon: Icon, items, empty, render }) => (
                  <section key={title} className="rounded-xl border border-slate-700 bg-[#1C2541] p-4">
                    <h3 className="flex items-center gap-2 border-b border-slate-700 pb-3 font-semibold text-white">
                      <Icon className="h-4 w-4 text-emerald-400" /> {title}
                    </h3>
                    <div className="max-h-80 overflow-y-auto">
                      {items.length ? items.map(render) : <p className="py-5 text-sm text-slate-400">{empty}</p>}
                    </div>
                  </section>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export default function ManageUsers() {
  const { user: currentUser } = useAuth();
  const currentUserId = String(currentUser?._id || currentUser?.id || "");
  const [users, setUsers] = useState([]);
  const [paymentAccounts, setPaymentAccounts] = useState([]);
  const [userPage, setUserPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [refreshKey, setRefreshKey] = useState(0);
  const [userPagination, setUserPagination] = useState({
    page: 1,
    pages: 1,
    total: 0,
  });
  const [summary, setSummary] = useState({
    totalUsers: 0,
    activeUsers: 0,
    blockedUsers: 0,
    adminUsers: 0,
  });
  const [usersLoading, setUsersLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [userDetails, setUserDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  const debouncedSearchRef = useRef("");
  const detailsRequestRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      const nextSearch = searchTerm.trim();
      if (nextSearch === debouncedSearchRef.current) {
        setUsersLoading(false);
        return;
      }
      debouncedSearchRef.current = nextSearch;
      setUsersLoading(true);
      setDebouncedSearch(nextSearch);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    let active = true;
    API.get("/admin/users", {
      params: {
        page: userPage,
        limit: 10,
        search: debouncedSearch,
        status: statusFilter,
        role: roleFilter,
      },
    })
      .then(({ data }) => {
        if (!active) return;
        setUsers(data.users);
        setUserPagination(data.pagination);
        setSummary(data.summary || {
          totalUsers: data.pagination.total,
          activeUsers: 0,
          blockedUsers: 0,
          adminUsers: 0,
        });
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || "Unable to load users.");
      })
      .finally(() => {
        if (active) setUsersLoading(false);
      });
    return () => { active = false; };
  }, [userPage, debouncedSearch, statusFilter, roleFilter, refreshKey]);

  useEffect(() => {
    API.get("/admin/payment-accounts")
      .then(({ data }) => setPaymentAccounts(data))
      .catch((err) =>
        setError(err.response?.data?.message || "Unable to load payment accounts."),
      );
  }, []);

  const reviewPaymentAccount = async (account, status) => {
    setError("");
    try {
      await API.patch(
        `/admin/payment-accounts/${account.userId}/${account._id}`,
        { status },
      );
      setPaymentAccounts((current) =>
        current.map((item) =>
          item._id === account._id ? { ...item, status } : item,
        ),
      );
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to review payment account.",
      );
    }
  };

  const toggleStatus = async (user) => {
    setError("");
    try {
      const { data } = await API.patch(
        `/admin/users/${user._id || user.id}/status`,
        { isActive: !user.isActive },
      );
      setUsers((current) => current.map((item) =>
        (item._id || item.id) === (user._id || user.id) ? data.user : item,
      ));
      setUsersLoading(true);
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update user status.");
    }
  };

  const updateRole = async (user, role) => {
    if (String(user._id || user.id) === currentUserId) {
      setError("You cannot change your own role.");
      return;
    }
    setError("");
    try {
      const { data } = await API.patch(
        `/admin/users/${user._id || user.id}/role`,
        { role },
      );
      setUsers((current) => current.map((item) =>
        (item._id || item.id) === (user._id || user.id) ? data.user : item,
      ));
      setUsersLoading(true);
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update user role.");
    }
  };

  const openUserDetails = async (user) => {
    const id = user._id || user.id;
    const requestId = detailsRequestRef.current + 1;
    detailsRequestRef.current = requestId;
    setSelectedUserId(id);
    setUserDetails(null);
    setDetailsError("");
    setDetailsLoading(true);
    try {
      const { data } = await API.get(`/admin/users/${id}/details`);
      if (detailsRequestRef.current === requestId) setUserDetails(data);
    } catch (err) {
      if (detailsRequestRef.current === requestId) {
        setDetailsError(err.response?.data?.message || "Unable to load user details.");
      }
    } finally {
      if (detailsRequestRef.current === requestId) setDetailsLoading(false);
    }
  };

  const closeUserDetails = () => {
    detailsRequestRef.current += 1;
    setSelectedUserId("");
    setUserDetails(null);
    setDetailsError("");
  };

  return (
    <div className="min-h-screen bg-[#0B132B] text-slate-100">
      <Navbar />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div className="bg-[#1C2541] rounded-2xl p-6 border border-slate-700/50 flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold text-white flex items-center">
              <Users className="w-6 h-6 text-[#00A86B] mr-2" />
              Manage Platform Users
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              View and control registered user accounts and roles.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Total users", value: summary.totalUsers, icon: Users, tone: "text-cyan-300" },
            { label: "Active users", value: summary.activeUsers, icon: CheckCircle2, tone: "text-emerald-400" },
            { label: "Blocked users", value: summary.blockedUsers, icon: ShieldAlert, tone: "text-rose-400" },
            { label: "Administrators", value: summary.adminUsers, icon: ShieldCheck, tone: "text-violet-300" },
          ].map(({ label, value, icon: Icon, tone }) => (
            <section key={label} className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-5">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-400">{label}</p>
                <Icon className={`h-5 w-5 ${tone}`} />
              </div>
              <p className="mt-3 text-3xl font-bold text-white">{Number(value || 0).toLocaleString()}</p>
            </section>
          ))}
        </div>

        <section className="rounded-2xl border border-slate-700/50 bg-[#1C2541] p-5">
          <div className="grid gap-3 md:grid-cols-[minmax(240px,1fr)_200px_200px]">
            <label className="relative block">
              <span className="sr-only">Search users by name or phone number</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => {
                  setSearchTerm(event.target.value);
                  setUserPage(1);
                }}
                placeholder="Search by name or phone number"
                className="w-full rounded-xl border border-slate-700 bg-[#0B132B] py-3 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </label>
            <label className="text-sm text-slate-400">
              Account status
              <select
                value={statusFilter}
                onChange={(event) => {
                  setUsersLoading(true);
                  setStatusFilter(event.target.value);
                  setUserPage(1);
                }}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0B132B] px-3 py-3 text-sm text-white"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="blocked">Blocked</option>
              </select>
            </label>
            <label className="text-sm text-slate-400">
              User role
              <select
                value={roleFilter}
                onChange={(event) => {
                  setUsersLoading(true);
                  setRoleFilter(event.target.value);
                  setUserPage(1);
                }}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0B132B] px-3 py-3 text-sm text-white"
              >
                <option value="all">All roles</option>
                <option value="user">Users</option>
                <option value="admin">Administrators</option>
                <option value="support_agent">Support agents</option>
                <option value="finance_operator">Finance operators</option>
              </select>
            </label>
          </div>
        </section>

        <div className="bg-[#1C2541] rounded-2xl border border-slate-700/50 overflow-hidden">
          {error && (
            <p className="p-4 text-sm text-red-400" role="alert">
              {error}
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-700/60 bg-slate-800/30 text-slate-400 text-sm">
                  <th className="p-4 font-semibold">User Name</th>
                  <th className="p-4 font-semibold">Phone Number</th>
                  <th className="p-4 font-semibold">Phone Verification</th>
                  <th className="p-4 font-semibold">Role</th>
                  <th className="p-4 font-semibold">Status</th>
                  <th className="p-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40 text-sm">
                {usersLoading ? (
                  <tr><td colSpan={6} className="p-10 text-center text-slate-400">Loading users...</td></tr>
                ) : users.length === 0 ? (
                  <tr><td colSpan={6} className="p-10 text-center text-slate-400">No users match these search and filter settings.</td></tr>
                ) : users.map((u) => (
                  <tr key={u._id || u.id} className="hover:bg-slate-800/20 transition">
                    <td className="p-4 font-medium text-white flex items-center">
                      <div className="w-8 h-8 rounded-full bg-emerald-500/10 text-[#00A86B] flex items-center justify-center font-bold mr-3 border border-emerald-500/20">
                        {(u.name || "U").charAt(0)}
                      </div>
                      {u.name}
                    </td>
                    <td className="p-4 text-slate-300">{u.phone}</td>
                    <td className="p-4">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                        u.isVerified
                          ? "bg-emerald-500/10 text-emerald-300"
                          : "bg-amber-500/10 text-amber-300"
                      }`}>
                        {u.isVerified ? "Verified" : "Unverified"}
                      </span>
                    </td>
                    <td className="p-4">
                      <select
                        value={u.role}
                        disabled={String(u._id || u.id) === currentUserId}
                        onChange={(event) => updateRole(u, event.target.value)}
                        aria-label={`Role for ${u.name}`}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          u.role === "admin"
                            ? "border-purple-500/20 bg-purple-500/10 text-purple-400"
                            : "border-slate-700 bg-slate-800 text-slate-300"
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        <option value="user">User</option>
                        <option value="admin">Admin</option>
                        <option value="support_agent">Support agent</option>
                        <option value="finance_operator">Finance operator</option>
                      </select>
                    </td>
                    <td className="p-4">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                          u.isActive
                            ? "bg-emerald-500/10 text-[#00A86B] border border-emerald-500/20"
                            : "bg-red-500/10 text-red-400 border border-red-500/20"
                        }`}
                      >
                        {u.isActive ? "Active" : "Blocked"}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openUserDetails(u)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
                        >
                          <Eye className="h-3.5 w-3.5" /> View details
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStatus(u)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                          u.isActive
                            ? "bg-red-500/10 text-red-400 hover:bg-red-500/20"
                            : "bg-emerald-500/10 text-[#00A86B] hover:bg-emerald-500/20"
                          }`}
                        >
                          {u.isActive ? "Block User" : "Unblock"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-700/60 px-4 py-3">
            <p className="text-sm text-slate-400">
              {userPagination.total} user{userPagination.total === 1 ? "" : "s"} total
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setUsersLoading(true);
                  setUserPage((page) => page - 1);
                }}
                disabled={userPage <= 1}
                className="rounded-lg border border-slate-700 p-2 text-slate-300 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Previous users page"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-20 text-center text-sm text-slate-400">
                Page {userPagination.page} of {Math.max(userPagination.pages, 1)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setUsersLoading(true);
                  setUserPage((page) => page + 1);
                }}
                disabled={userPage >= Math.max(userPagination.pages, 1)}
                className="rounded-lg border border-slate-700 p-2 text-slate-300 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Next users page"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-700/50 bg-[#1C2541]">
          <div className="border-b border-slate-700/60 p-6">
            <h2 className="flex items-center text-lg font-bold text-white">
              <CreditCard className="mr-2 h-5 w-5 text-[#00A86B]" />
              Payment Account Requests
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Approve accounts before users can select them for withdrawals.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-700/60 bg-slate-800/30 text-sm text-slate-400">
                  <th className="p-4 font-semibold">User</th>
                  <th className="p-4 font-semibold">Method</th>
                  <th className="p-4 font-semibold">Account Owner</th>
                  <th className="p-4 font-semibold">Account Number</th>
                  <th className="p-4 font-semibold">Status</th>
                  <th className="p-4 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40 text-sm">
                {paymentAccounts.map((account) => (
                  <tr key={account._id} className="hover:bg-slate-800/20">
                    <td className="p-4 font-medium text-white">
                      {account.userName}
                      <span className="block text-xs text-slate-400">{account.userPhone}</span>
                    </td>
                    <td className="p-4 text-slate-300">
                      {account.method === "telebirr" ? "Telebirr" : "CBE"}
                    </td>
                    <td className="p-4 text-slate-300">{account.accountName || "—"}</td>
                    <td className="p-4 font-mono text-slate-300">{account.accountNumber}</td>
                    <td className="p-4">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          account.status === "Approved"
                            ? "bg-emerald-500/10 text-emerald-400"
                            : account.status === "Rejected"
                              ? "bg-red-500/10 text-red-400"
                              : "bg-amber-500/10 text-amber-400"
                        }`}
                      >
                        {account.status}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      {account.status === "Pending" ? (
                        <div className="space-x-2">
                          <button
                            type="button"
                            onClick={() => reviewPaymentAccount(account, "Approved")}
                            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/20"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => reviewPaymentAccount(account, "Rejected")}
                            className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-400 hover:bg-red-500/20"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs italic text-slate-500">Reviewed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!paymentAccounts.length && (
              <p className="p-8 text-center text-sm text-slate-500">
                No payment account requests found.
              </p>
            )}
          </div>
        </div>
      </main>
      {selectedUserId && (
        <UserDetailsDialog
          data={userDetails}
          loading={detailsLoading}
          error={detailsError}
          onClose={closeUserDetails}
        />
      )}
    </div>
  );
}
