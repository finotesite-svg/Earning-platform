import { useEffect, useRef, useState } from "react";
import Navbar from "../../components/Navbar";
import API from "../../services/api";
import {
  Activity,
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  Pencil,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Users,
  UserPlus,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "../../context/useAuth";
import { Link } from "react-router-dom";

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

function UserFormDialog({ user, saving, error, onClose, onSubmit }) {
  const [form, setForm] = useState({
    name: user?.name || "",
    phone: user?.phone || "",
    password: "",
  });
  const isEditing = Boolean(user);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-form-title"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(form);
        }}
        className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-[#0B132B] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="user-form-title" className="text-xl font-bold text-white">
              {isEditing ? "Edit user" : "Create user"}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {isEditing
                ? "Update the user's name or phone number. Changing the phone resets Telegram verification."
                : "Creates a standard user account. Role and status can be managed from the table."}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close user form" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>
        <label className="block text-sm text-slate-300">
          Name
          <input
            required
            minLength={2}
            maxLength={120}
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            className="mt-1 w-full rounded-xl border border-slate-700 bg-[#1C2541] px-3 py-2.5 text-white"
          />
        </label>
        <label className="block text-sm text-slate-300">
          Phone number
          <input
            required
            maxLength={32}
            value={form.phone}
            onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
            className="mt-1 w-full rounded-xl border border-slate-700 bg-[#1C2541] px-3 py-2.5 text-white"
          />
        </label>
        {!isEditing && (
          <label className="block text-sm text-slate-300">
            password
            <input
              required
              type="password"
              minLength={6}
              maxLength={128}
              autoComplete="new-password"
              value={form.password}
              onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-[#1C2541] px-3 py-2.5 text-white"
            />
            <span className="mt-1 block text-xs text-slate-500">At least 6 characters, including a letter and a number.</span>
          </label>
        )}
        {error && <p role="alert" className="rounded-lg bg-rose-500/10 p-3 text-sm text-rose-300">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-600 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
            {saving ? "Saving..." : isEditing ? "Save changes" : "Create user"}
          </button>
        </div>
      </form>
    </div>
  );
}

function DeleteUserDialog({ user, saving, error, blockers, onClose, onSubmit }) {
  const [reason, setReason] = useState("");
  const blockerEntries = blockers ? [
    ["Pending deposits", blockers.pendingDeposits],
    ["Pending withdrawals", blockers.pendingWithdrawals],
    ["Payment reservations", blockers.activeReservations],
    ["Active investments", blockers.activeInvestments],
    ["Active plans", blockers.activePlans],
    ["Open store orders", blockers.activeOrders],
  ].filter(([, count]) => Number(count) > 0) : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-user-title"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(reason);
        }}
        className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-[#0B132B] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="delete-user-title" className="text-xl font-bold text-white">Permanently delete {user.name}?</h2>
            <p className="mt-1 text-sm text-slate-400">
              This permanently removes the account, wallet and transaction history, task activity, referrals, store orders, and support tickets. A minimal audit entry and receipt fingerprints are retained for security. This cannot be undone. Pending payments, active plans or investments, and open orders must be resolved first.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close delete dialog" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>
        <label className="block text-sm text-slate-300">
          Reason for permanent deletion
          <textarea
            required
            minLength={10}
            maxLength={500}
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-700 bg-[#1C2541] px-3 py-2.5 text-white"
          />
        </label>
        {error && (
          <div role="alert" className="rounded-lg bg-rose-500/10 p-3 text-sm text-rose-300">
            <p>{error}</p>
            {blockerEntries.length > 0 && (
              <ul className="mt-2 list-inside list-disc space-y-1">
                {blockerEntries.map(([label, count]) => (
                  <li key={label}>{label}: {count}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-600 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">
            Cancel
          </button>
          <button type="submit" disabled={saving || reason.trim().length < 10} className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50">
            {saving ? "Deleting..." : "Permanently delete"}
          </button>
        </div>
      </form>
    </div>
  );
}

function UserDetailsDialog({ data, loading, error, onClose }) {
  const user = data?.user;
  const [recoveryReason, setRecoveryReason] = useState("");
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoveryError, setRecoveryError] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const issueRecoveryCode = async (event) => {
    event.preventDefault();
    setRecoveryError("");
    setRecoveryCode("");
    setRecoveryLoading(true);
    try {
      await API.get("/auth/csrf");
      const { data: result } = await API.post(`/admin/users/${user._id}/recovery-code`, {
        reason: recoveryReason,
      });
      setRecoveryCode(result.recoveryCode);
      setRecoveryReason("");
    } catch (requestError) {
      setRecoveryError(
        requestError.response?.data?.message || "Unable to issue a recovery code.",
      );
    } finally {
      setRecoveryLoading(false);
    }
  };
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
                  <p className="mt-2 font-semibold capitalize text-white">{user.role} · {user.deletedAt ? "Archived" : user.isActive ? "Active" : "Blocked"}</p>
                  <p className="mt-1 text-sm text-slate-400">Joined {formatDate(user.createdAt)}</p>
                  <p className="mt-1 text-xs text-slate-400">Daily streak: {user.dailyStreak || 0}</p>
                </div>
                <div className="rounded-xl border border-slate-700 bg-[#1C2541] p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-400">Telegram verification</p>
                  <p className={`mt-2 font-semibold ${user.telegramVerifiedAt ? "text-emerald-300" : "text-amber-300"}`}>
                    {user.telegramVerifiedAt ? "Verified" : "Not verified"}
                  </p>
                  {user.telegramVerifiedAt && <p className="mt-1 text-xs text-slate-400">Verified {formatDate(user.telegramVerifiedAt)}</p>}
                  {user.withdrawalCoolingUntil && <p className="mt-1 text-xs text-amber-300">Withdrawal hold until {formatDate(user.withdrawalCoolingUntil)}</p>}
                </div>
                <div className="rounded-xl border border-slate-700 bg-[#1C2541] p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-400">Wallet balance</p>
                  <p className="mt-2 text-xl font-bold text-white">{money(user.balance)}</p>
                  <p className="mt-1 text-xs text-slate-400">Opening balance: {money(user.ledgerOpeningBalance)}</p>
                </div>
              </section>

              {!user.telegramVerifiedAt && (
                <form onSubmit={issueRecoveryCode} className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
                  <h3 className="font-semibold text-white">Admin-assisted password recovery</h3>
                  <p className="text-sm text-slate-400">Enter a reason. The one-time code is shown only once; share it with the user out of band.</p>
                  {recoveryError && <p role="alert" className="text-sm text-rose-300">{recoveryError}</p>}
                  {recoveryCode && (
                    <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 font-mono text-lg text-emerald-200">
                      Recovery code: {recoveryCode} · expires in 10 minutes
                    </p>
                  )}
                  <textarea
                    value={recoveryReason}
                    onChange={(event) => setRecoveryReason(event.target.value)}
                    required
                    minLength={10}
                    maxLength={500}
                    rows={2}
                    placeholder="Written reason for issuing this recovery code"
                    className="w-full rounded-lg border border-slate-700 bg-[#0B132B] p-3 text-sm text-white"
                  />
                  <button
                    type="submit"
                    disabled={recoveryLoading || recoveryReason.trim().length < 10}
                    className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                  >
                    {recoveryLoading ? "Issuing…" : "Issue one-time code"}
                  </button>
                </form>
              )}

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
  const [supportAgents, setSupportAgents] = useState([]);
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
  const [usersLoading, setUsersLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [userDetails, setUserDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  const [userFormMode, setUserFormMode] = useState("");
  const [formUser, setFormUser] = useState(null);
  const [userFormError, setUserFormError] = useState("");
  const [userFormSaving, setUserFormSaving] = useState(false);
  const [deletingUser, setDeletingUser] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleteBlockers, setDeleteBlockers] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [assignmentSavingId, setAssignmentSavingId] = useState("");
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
        setSupportAgents(data.supportAgents || []);
        setUserPagination(data.pagination);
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

  const saveUser = async (form) => {
    setUserFormError("");
    setUserFormSaving(true);
    try {
      if (userFormMode === "edit") {
        await API.patch(`/admin/users/${formUser._id || formUser.id}`, {
          name: form.name,
          phone: form.phone,
        });
      } else {
        await API.post("/admin/users", form);
      }
      setUserFormMode("");
      setFormUser(null);
      setUsersLoading(true);
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setUserFormError(err.response?.data?.message || "Unable to save user.");
    } finally {
      setUserFormSaving(false);
    }
  };

  const permanentlyDeleteUser = async (reason) => {
    setDeleteError("");
    setDeleteBlockers(null);
    setDeleteSaving(true);
    try {
      await API.delete(`/admin/users/${deletingUser._id || deletingUser.id}/permanent`, {
        data: { reason },
      });
      setDeletingUser(null);
      setUsersLoading(true);
      if (users.length === 1 && userPage > 1) {
        setUserPage((page) => page - 1);
      } else {
        setRefreshKey((key) => key + 1);
      }
    } catch (err) {
      setDeleteError(err.response?.data?.message || "Unable to permanently delete user.");
      setDeleteBlockers(err.response?.data?.blockers || null);
    } finally {
      setDeleteSaving(false);
    }
  };

  const restoreUser = async (user) => {
    setError("");
    try {
      await API.patch(`/admin/users/${user._id || user.id}/restore`);
      setUsersLoading(true);
      setRefreshKey((key) => key + 1);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to restore user.");
    }
  };

  const assignSupportAgent = async (user, supportAgentId) => {
    const userId = String(user._id || user.id);
    setAssignmentSavingId(userId);
    setError("");
    try {
      const { data } = await API.patch(`/admin/users/${userId}/support-agent`, {
        supportAgentId: supportAgentId || null,
      });
      setUsers((current) => current.map((item) =>
        String(item._id || item.id) === userId ? data.customer : item,
      ));
    } catch (err) {
      setError(err.response?.data?.message || "Unable to update the support assignment.");
    } finally {
      setAssignmentSavingId("");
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
        <div className="bg-[#1C2541] rounded-2xl p-6 border border-slate-700/50 flex justify-between items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white flex items-center">
              <Users className="w-6 h-6 text-[#00A86B] mr-2" />
              Manage  Users
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              Create, update, archive, and manage registered accounts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFormUser(null);
              setUserFormError("");
              setUserFormMode("create");
            }}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            <UserPlus className="h-4 w-4" /> Add user
          </button>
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
                <option value="archived">Archived</option>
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
            <table className="w-full min-w-[1100px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-700/60 bg-slate-800/30 text-slate-400 text-sm">
                  <th className="p-4 font-semibold">Name</th>
                  <th className="p-4 font-semibold">Phone</th>
                  <th className="p-4 font-semibold">Support agent</th>
                  <th className="p-4 font-semibold">Telegram status</th>
                  <th className="p-4 font-semibold">Role</th>
                  <th className="p-4 font-semibold">Account status</th>
                  <th className="p-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40 text-sm">
                {usersLoading ? (
                  <tr><td colSpan={7} className="p-10 text-center text-slate-400">Loading users...</td></tr>
                ) : users.length === 0 ? (
                  <tr><td colSpan={7} className="p-10 text-center text-slate-400">No users match these search and filter settings.</td></tr>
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
                      {u.role === "user" ? (
                        <select
                          value={u.supportAgentId?._id || ""}
                          disabled={Boolean(u.deletedAt) || assignmentSavingId === String(u._id || u.id)}
                          onChange={(event) => assignSupportAgent(u, event.target.value)}
                          aria-label={`Support agent for ${u.name}`}
                          className="max-w-56 rounded-lg border border-slate-700 bg-[#0B132B] px-2.5 py-2 text-xs text-slate-200 disabled:opacity-50"
                        >
                          <option value="">No agent assigned</option>
                          {u.supportAgentId && !supportAgents.some((agent) => agent._id === u.supportAgentId._id) && (
                            <option value={u.supportAgentId._id} disabled>
                              {u.supportAgentId.name} · unavailable
                            </option>
                          )}
                          {supportAgents.map((agent) => (
                            <option key={agent._id} value={agent._id}>{agent.name} · {agent.phone}</option>
                          ))}
                        </select>
                      ) : <span className="text-slate-500">—</span>}
                    </td>
                    <td className="p-4">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${u.telegramVerifiedAt
                          ? "bg-emerald-500/10 text-emerald-300"
                          : "bg-amber-500/10 text-amber-300"
                        }`}>
                        {u.telegramVerifiedAt ? "Verified" : "Unverified"}
                      </span>
                    </td>
                    <td className="p-4">
                      <select
                        value={u.role}
                        disabled={Boolean(u.deletedAt) || String(u._id || u.id) === currentUserId}
                        onChange={(event) => updateRole(u, event.target.value)}
                        aria-label={`Role for ${u.name}`}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${u.role === "admin"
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
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold ${u.deletedAt
                            ? "bg-slate-700/50 text-slate-300 border border-slate-600"
                            : u.isActive
                              ? "bg-emerald-500/10 text-[#00A86B] border border-emerald-500/20"
                              : "bg-red-500/10 text-red-400 border border-red-500/20"
                          }`}
                      >
                        {u.deletedAt ? "Archived" : u.isActive ? "Active" : "Blocked"}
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
                          disabled={Boolean(u.deletedAt)}
                          onClick={() => {
                            setFormUser(u);
                            setUserFormError("");
                            setUserFormMode("edit");
                          }}
                          aria-label={`Edit ${u.name}`}
                          title="Edit user"
                          className="rounded-xl border border-slate-600 p-2 text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {u.deletedAt ? (
                          u.role === "support_agent" ? (
                            <Link to="/admin/agents" className="rounded-xl bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-600">
                              Restore in Agent Management
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={() => restoreUser(u)}
                              className="rounded-xl bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                            >
                              Restore
                            </button>
                          )
                        ) : (
                          <>
                            {u.role === "support_agent" ? (
                              <Link to="/admin/agents" className="rounded-xl border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700">
                                Agent status
                              </Link>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleStatus(u)}
                                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${u.isActive
                                    ? "bg-red-500/10 text-red-400 hover:bg-red-500/20"
                                    : "bg-emerald-500/10 text-[#00A86B] hover:bg-emerald-500/20"
                                  }`}
                              >
                                {u.isActive ? "Block" : "Unblock"}
                              </button>
                            )}
                            {u.role === "user" && String(u._id || u.id) !== currentUserId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError("");
                                  setDeleteBlockers(null);
                                  setDeletingUser(u);
                                }}
                                aria-label={`Permanently delete ${u.name}`}
                                title="Permanently delete user"
                                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Delete
                              </button>
                            )}
                          </>
                        )}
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
                  <th className="p-4 font-semibold">Customer</th>
                  <th className="p-4 font-semibold">Payment method</th>
                  <th className="p-4 font-semibold">Account name</th>
                  <th className="p-4 font-semibold">Account number</th>
                  <th className="p-4 font-semibold">Approval status</th>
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
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${account.status === "Approved"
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
      {userFormMode && (
        <UserFormDialog
          key={userFormMode === "edit" ? formUser?._id || formUser?.id : "new-user"}
          user={userFormMode === "edit" ? formUser : null}
          saving={userFormSaving}
          error={userFormError}
          onClose={() => {
            setUserFormMode("");
            setFormUser(null);
          }}
          onSubmit={saveUser}
        />
      )}
      {deletingUser && (
        <DeleteUserDialog
          user={deletingUser}
          saving={deleteSaving}
          error={deleteError}
          blockers={deleteBlockers}
          onClose={() => setDeletingUser(null)}
          onSubmit={permanentlyDeleteUser}
        />
      )}
    </div>
  );
}
