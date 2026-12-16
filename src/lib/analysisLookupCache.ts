// Reafișarea unei analize salvate (/analiza-anunt) e legată de vizitatorul care a făcut-o:
// serverul întoarce la salvare un bilet semnat, păstrat doar în acest browser, pe link.
const KEY = "rt-analysis-lookup";
const TTL_MS = 48 * 3600_000;

export interface AnalysisLookupEntry { id: string; ticket: string; savedAt: number }
type Store = Record<string, AnalysisLookupEntry>;

const norm = (url: string) => url.trim().replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase();

function read(now: number): Store {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}") as Store;
    const out: Store = {};
    for (const [k, v] of Object.entries(raw)) {
      if (v && typeof v.id === "string" && typeof v.ticket === "string" && now - Number(v.savedAt) < TTL_MS) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function getAnalysisLookup(url: string, now = Date.now()): AnalysisLookupEntry | null {
  return read(now)[norm(url)] ?? null;
}

export function rememberAnalysisLookup(url: string, id: unknown, ticket: unknown, now = Date.now()): void {
  if (typeof id !== "string" || typeof ticket !== "string" || !id || !ticket) return;
  try {
    const store = read(now);
    store[norm(url)] = { id, ticket, savedAt: now };
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch { /* stocare indisponibilă */ }
}
