import axios from "axios";

const API = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "/api",
  withCredentials: true,
});

const readCookie = (name) => {
  const cookie = document.cookie
    .split("; ")
    .find((item) => item.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : null;
};

let refreshRequest = null;

API.interceptors.request.use((config) => {
  if (["post", "put", "patch", "delete"].includes(config.method?.toLowerCase())) {
    const userId = sessionStorage.getItem("auth-user-id") || "anonymous";
    const storageKey = `idempotency:${userId}:${config.method.toLowerCase()}:${config.url}`;
    config.idempotencyStorageKey = storageKey;
    const key = sessionStorage.getItem(storageKey) || window.crypto.randomUUID();
    sessionStorage.setItem(storageKey, key);
    config.headers["Idempotency-Key"] = key;
    const csrfToken = readCookie("earning_csrf");
    if (csrfToken) config.headers["X-CSRF-Token"] = csrfToken;
  }
  return config;
});

API.interceptors.response.use(
  (response) => {
    if (response.config.idempotencyStorageKey) {
      sessionStorage.removeItem(response.config.idempotencyStorageKey);
    }
    return response;
  },
  async (error) => {
    const request = error.config;
    if (request?.idempotencyStorageKey && error.response?.status < 500) {
      sessionStorage.removeItem(request.idempotencyStorageKey);
    }
    const isAuthRequest = request?.url?.startsWith("/auth/");
    if (error.response?.status !== 401 || !request || request._retry || isAuthRequest) {
      return Promise.reject(error);
    }

    request._retry = true;
    try {
      refreshRequest ??= API.post("/auth/refresh").finally(() => {
        refreshRequest = null;
      });
      await refreshRequest;
      return API(request);
    } catch (refreshError) {
      window.dispatchEvent(new Event("auth:expired"));
      return Promise.reject(refreshError);
    }
  },
);

export default API;
