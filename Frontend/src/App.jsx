import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import Verify from "./pages/auth/Verify";
import ResetPassword from "./pages/auth/ResetPassword";
import Dashboard from "./pages/user/Dashboard";
import Home from "./pages/user/Home";
import Mine from "./pages/user/Mine";
import Tasks from "./pages/user/Tasks";
import MyTasks from "./pages/user/MyTasks";
import Support from "./pages/user/Support";
import Profile from "./pages/user/Profile";
import Referrals from "./pages/user/Referrals";
import Wallet from "./pages/user/Wallet";
import Recharge from "./pages/user/Recharge";
import Products from "./pages/user/Products";
import ProductDetail from "./pages/user/ProductDetail";
import InvestmentProducts from "./pages/user/InvestmentProducts";
import InvestmentProductDetail from "./pages/user/InvestmentProductDetail";
import Cart from "./pages/user/Cart";
import Checkout from "./pages/user/Checkout";
import MyOrders from "./pages/user/MyOrders";
import StoreOrderDetail from "./pages/user/StoreOrderDetail";
import MyInvestments from "./pages/user/MyInvestments";
import MyTaskPlans from "./pages/user/MyTaskPlans";
import AdminDashboard from "./pages/admin/AdminDashboard";
import ManageTasks from "./pages/admin/ManageTasks";
import ManageUsers from "./pages/admin/ManageUsers";
import SubmissionsReview from "./pages/admin/SubmissionsReview";
import SystemSettings from "./pages/admin/SystemSettings";
import Withdrawals from "./pages/admin/Withdrawals";
import Reports from "./pages/admin/Reports";
import Deposits from "./pages/admin/Deposits";
import Reconciliation from "./pages/admin/Reconciliation";
import ManageInvestmentProducts from "./pages/admin/ManageInvestmentProducts";
import ManageStoreProducts from "./pages/admin/ManageStoreProducts";
import ManageStoreOrders from "./pages/admin/ManageStoreOrders";
import StoreOrderAdminDetail from "./pages/admin/StoreOrderAdminDetail";
import VipMemberships from "./pages/admin/VipMemberships";
import SupportTickets from "./pages/admin/SupportTickets";
import AgentManagement from "./pages/admin/AgentManagement";
import AgentSettlements from "./pages/admin/AgentSettlements";
import ReferralReview from "./pages/admin/ReferralReview";
import AgentDashboard from "./pages/agent/AgentDashboard";
import { StoreCartProvider } from "./context/StoreCartContext";
import { useAuth } from "./context/useAuth";

const userOnly = (page) => (
  <ProtectedRoute allowedRoles={["user", "admin"]}>{page}</ProtectedRoute>
);
const adminOnly = (page) => (
  <ProtectedRoute allowedRoles={["admin"]}>{page}</ProtectedRoute>
);
const agentOnly = (page) => (
  <ProtectedRoute allowedRoles={["support_agent", "finance_operator"]}>{page}</ProtectedRoute>
);

function HomeRedirect() {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="p-8 text-center text-slate-400">Loading session…</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const destination = user.role === "admin"
    ? "/admin"
    : ["support_agent", "finance_operator"].includes(user.role)
      ? "/agent"
      : "/dashboard";
  return <Navigate to={destination} replace />;
}

export default function App() {
  return (
    <Router>
      <StoreCartProvider>
        <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/verify" element={<Verify />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route
          path="/dashboard"
          element={userOnly(<Home />)}
        />
        <Route path="/wealth" element={userOnly(<Dashboard />)} />
        <Route path="/mine" element={userOnly(<Mine />)} />

        {/* User Routes */}
        <Route path="/tasks" element={userOnly(<Tasks />)} />
        <Route path="/my-tasks" element={userOnly(<MyTasks />)} />
        <Route path="/support" element={userOnly(<Support />)} />
        <Route path="/wallet" element={userOnly(<Wallet />)} />
        <Route path="/recharge" element={userOnly(<Recharge />)} />
        <Route path="/profile" element={userOnly(<Profile />)} />
        <Route path="/referrals" element={userOnly(<Referrals />)} />

        {/* Merchandise marketplace */}
        <Route path="/products" element={userOnly(<Products />)} />
        <Route path="/products/:id" element={userOnly(<ProductDetail />)} />
        <Route path="/cart" element={userOnly(<Cart />)} />
        <Route path="/checkout" element={userOnly(<Checkout />)} />
        <Route path="/orders" element={userOnly(<MyOrders />)} />
        <Route path="/orders/:id" element={userOnly(<StoreOrderDetail />)} />

        {/* Investment routes remain separate from merchandise */}
        <Route path="/investment-products" element={userOnly(<InvestmentProducts />)} />
        <Route path="/investment-products/:id" element={userOnly(<InvestmentProductDetail />)} />
        <Route path="/my-investments" element={userOnly(<MyInvestments />)} />
        <Route path="/my-plans" element={userOnly(<MyTaskPlans />)} />

        {/* Admin Routes */}
        <Route path="/admin" element={adminOnly(<AdminDashboard />)} />
        <Route path="/agent" element={agentOnly(<AgentDashboard />)} />
        <Route path="/admin/tasks" element={adminOnly(<ManageTasks />)} />
        <Route path="/admin/products" element={adminOnly(<ManageInvestmentProducts />)} />
        <Route path="/admin/store-products" element={adminOnly(<ManageStoreProducts />)} />
        <Route path="/admin/store-orders" element={adminOnly(<ManageStoreOrders />)} />
        <Route path="/admin/store-orders/:id" element={adminOnly(<StoreOrderAdminDetail />)} />
        <Route path="/admin/vip" element={adminOnly(<VipMemberships />)} />
        <Route path="/admin/support" element={adminOnly(<SupportTickets />)} />
        <Route path="/admin/agents" element={adminOnly(<AgentManagement />)} />
        <Route path="/admin/agent-settlements" element={adminOnly(<AgentSettlements />)} />
        <Route path="/admin/referrals" element={adminOnly(<ReferralReview />)} />
        <Route path="/admin/users" element={adminOnly(<ManageUsers />)} />
        <Route
          path="/admin/submissions"
          element={adminOnly(<SubmissionsReview />)}
        />
        <Route path="/admin/settings" element={adminOnly(<SystemSettings />)} />
        <Route path="/admin/withdrawals" element={adminOnly(<Withdrawals />)} />
        <Route path="/admin/deposits" element={adminOnly(<Deposits />)} />
        <Route path="/admin/reports" element={adminOnly(<Reports />)} />
        <Route path="/admin/reconciliation" element={adminOnly(<Reconciliation />)} />
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </StoreCartProvider>
    </Router>
  );
}
