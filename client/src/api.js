const API = import.meta.env.VITE_API_URL || "http://localhost:4000";

export const getToken = () => localStorage.getItem("krikbuzz_token");

/* ---------------- HTTP requests ---------------- */

export async function api(path, { method = "GET", body, auth = true } = {}) {
  const headers = { "Content-Type": "application/json" };

  if (auth && getToken()) {
    headers.Authorization = `Bearer ${getToken()}`;
  }

  let r;

  try {
    r = await fetch(`${API}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    // Still a TypeError, which the sign-in screen checks for.
    throw new TypeError("Cannot reach the server. Check your connection and try again.");
  }

  const data = await r.json().catch(() => ({}));

  if (!r.ok) {
    throw new Error(data.error || `Request failed (${r.status})`);
  }

  return data;
}

/* ---------------- Live match connection ---------------- */

export function connectMatch(
  matchId = "demo",
  since = 0,
  onMessage = () => {},
  onStatus = () => {}
) {
  const base = API.replace(/^http/, "ws");

  const ws = new WebSocket(
    `${base}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`
  );

  ws.onopen = () => onStatus(true);
  ws.onclose = () => onStatus(false);
  ws.onerror = () => onStatus(false);

  ws.onmessage = (e) => {
    try {
      onMessage(JSON.parse(e.data));
    } catch {}
  };

  return ws;
}

/* ---------------- Live fan chat connection ---------------- */

export function connectChat(matchId, onMessage) {
  const base = API.replace(/^http/, "ws");
  const ws = new WebSocket(
    `${base}/ws?matchId=${encodeURIComponent(matchId)}&channel=chat`
  );

  ws.onmessage = (e) => {
    try {
      const event = JSON.parse(e.data);
      if (event.type === "chat") onMessage(event.message);
    } catch {}
  };

  return ws;
}