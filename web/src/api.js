// Client HTTP minimal : toutes les pages passent par ces fonctions.

async function request(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!response.ok) {
    // FastAPI renvoie { detail: "message" } en cas d'erreur
    let detail = "";
    try {
      detail = (await response.json()).detail;
    } catch {
      /* corps vide ou non JSON */
    }
    throw new Error(detail || `Erreur ${response.status}`);
  }
  return response.json();
}

export const getHealth = () => request("/api/health");
export const getOverview = () => request("/api/overview");
export const getPerformance = () => request("/api/performance");
export const getSqlPresets = () => request("/api/sql/presets");

export const predict = (profile, signal) =>
  request("/api/predict", { method: "POST", body: JSON.stringify(profile), signal });

export const runSql = (query) =>
  request("/api/sql/run", { method: "POST", body: JSON.stringify({ query }) });
