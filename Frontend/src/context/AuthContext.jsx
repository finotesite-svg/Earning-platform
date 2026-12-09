import { useEffect, useState } from "react";
import API from "../services/api";
import { AuthContext } from "./auth-context";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const hasSessionHint =
      localStorage.getItem("auth-session-present") === "true" ||
      Boolean(
        sessionStorage.getItem("auth-user-id") &&
        sessionStorage.getItem("auth-user-id") !== "anonymous",
      );
    const handleExpiredSession = () => {
      if (active) {
        setUser(null);
        localStorage.removeItem("auth-session-present");
      }
    };
    window.addEventListener("auth:expired", handleExpiredSession);

    API.get("/auth/csrf")
      .then(() => {
        if (!hasSessionHint) return null;
        return API.get("/users/me");
      })
      .then((response) => {
        if (active && response) {
          const currentUser = response.data.user || response.data;
          setUser(currentUser);
          sessionStorage.setItem("auth-user-id", currentUser.id || currentUser._id);
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
          sessionStorage.setItem("auth-user-id", "anonymous");
          localStorage.removeItem("auth-session-present");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      window.removeEventListener("auth:expired", handleExpiredSession);
    };
  }, []);

  const login = (userData) => {
    setUser(userData);
    sessionStorage.setItem("auth-user-id", userData.id || userData._id);
    localStorage.setItem("auth-session-present", "true");
  };

  const logout = async () => {
    await API.post("/auth/logout");
    setUser(null);
    sessionStorage.setItem("auth-user-id", "anonymous");
    localStorage.removeItem("auth-session-present");
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
