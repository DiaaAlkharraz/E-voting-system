const ADMIN_TOKEN_KEY = "ulfg_admin_token_v1";

export function getAdminToken() {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setAdminToken(token) {
  try {
    if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // ignore
  }
}

async function request(path, options = {}, requiresAdmin = false) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (requiresAdmin) {
    const token = getAdminToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`/api${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

export const api = {
  health: () => request("/health"),
  publicData: () => request("/public-data"),
  state: () => request("/state"),
  studentLogin: (body) =>
    request("/student/login", { method: "POST", body: JSON.stringify(body) }),
  adminLogin: (password) =>
    request("/admin/login", { method: "POST", body: JSON.stringify({ password }) }),
  adminLogout: () => request("/admin/logout", { method: "POST" }, true),
  auditLog: () => request("/audit-log", {}, true),
  registerBlindSign: (body) =>
    request("/register-blind-sign", { method: "POST", body: JSON.stringify(body) }),
  relayCommit: (body) =>
    request("/relay-commit", { method: "POST", body: JSON.stringify(body) }),
  relayReveal: (body) =>
    request("/relay-reveal", { method: "POST", body: JSON.stringify(body) }),
  advancePhase: () => request("/advance-phase", { method: "POST" }, true),
  getReceipt: (receiptId) => request(`/receipt/${receiptId}`),
  verifyTally: () => request("/verify-tally"),
  redeploy: () => request("/admin/redeploy", { method: "POST" }, true),
};
