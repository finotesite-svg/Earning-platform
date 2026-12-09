import { Navigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";

const ProtectedRoute = ({ children, allowedRoles }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="p-8 text-center text-slate-400">Loading session…</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const destination = user.role === "admin"
      ? "/admin"
      : ["support_agent", "finance_operator"].includes(user.role)
        ? "/agent"
        : "/dashboard";
    return <Navigate to={destination} replace />;
  }

  return children;
};

export default ProtectedRoute;
