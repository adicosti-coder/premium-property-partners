// Lecțiile aprobate ale lui Andrei, unificate pe toate canalele (decizie
// Adrian, 17 dec 2026): voce, site, WhatsApp și mesajul de continuare către
// proprietari citesc ACEEAȘI listă — maximum 5 lecții, doar cele aprobate de
// Adrian (is_active și NU awaiting_approval), trecute prin gărzi
// deterministe. Lecțiile WhatsApp aprobate anterior (app_settings
// wa_conversation_lessons) se unesc în aceeași selecție, fără duplicare.
// Nicio lecție generată automat nu devine activă fără aprobare.
// Modul pur (fără importuri Deno/DB), testat din src/lib/andreiLessons.test.ts.

export const ANDREI_MAX_LESSONS = 5;

export interface AndreiLessonRow {
  lesson?: unknown;
  is_active?: unknown;
  awaiting_approval?: unknown;
}

// Formulări interzise în orice lecție, pe orice canal: promisiuni neacoperite,
// fotografii „gratuite/incluse”, termeni respinși. DIRECT5 e real din 19 Dec 2026.
const BANNED_LESSON =
  /rețea privată|retea privata|preț premium|pret premium|peste piață|peste piata|chirie garantată|chirie garantata|venit garantat|randament garantat|garantăm|garantam|fotografii(le)?[^.]{0,20}(gratuite|incluse)|poze(le)?[^.]{0,20}(gratuite|incluse)|suport 24\/7|doi minute|doi camere|doi opțiuni|doi optiuni/i;

// Singurele procente permise într-o lecție: pachetele 15/18/20/25% + TVA,
// comisionul de vânzare 2–4%, intermedierea 50–100% din prima chirie și
// randamentul „până la 9,4% net” (interval istoric 6,5–9,4%).
const ALLOWED_PCTS = new Set([2, 4, 15, 18, 20, 25, 50, 100, 6.5, 9.4]);

function pctValues(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:-|–|—|la)?\s*(\d+(?:[.,]\d+)?)?\s*%/gi)) {
    out.push(Number(m[1].replace(",", ".")));
    if (m[2]) out.push(Number(m[2].replace(",", ".")));
  }
  return out;
}

/** Garda deterministă a unei lecții: true doar dacă poate ajunge la Andrei. */
export function andreiLessonGuard(lesson: unknown): boolean {
  const text = String(lesson ?? "").trim();
  if (text.length < 10 || text.length > 400) return false;
  if (BANNED_LESSON.test(text)) return false;
  // Fără telefoane, linkuri sau e-mailuri generate în lecții.
  if (/https?:\/\/|www\.|@[\w.-]+\.[a-z]{2,}|\b0\d{9}\b|\+\d{10,}/i.test(text)) return false;
  // Orice procent trebuie să fie unul aprobat; randamentul nu trece de 9,4%.
  for (const pct of pctValues(text)) {
    if (!ALLOWED_PCTS.has(pct)) return false;
  }
  if (/randament/i.test(text) && pctValues(text).some((p) => p > 9.4)) return false;
  return true;
}

const normLesson = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

/**
 * Selecția unică de lecții pentru toate canalele: doar aprobate
 * (is_active, fără awaiting_approval), gardate, deduplicate, maximum 5.
 * Lecțiile WhatsApp aprobate anterior intră după cele din playbook.
 */
export function selectApprovedAndreiLessons(
  rows: AndreiLessonRow[] | null | undefined,
  waLessons: unknown[] = [],
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (raw: unknown) => {
    const text = String(raw ?? "").trim();
    if (!andreiLessonGuard(text)) return;
    const key = normLesson(text);
    if (seen.has(key)) return;
    seen.add(key);
    if (out.length < ANDREI_MAX_LESSONS) out.push(text);
  };
  for (const row of rows ?? []) {
    if (row?.is_active !== true || row?.awaiting_approval === true) continue;
    push(row.lesson);
  }
  for (const lesson of waLessons ?? []) push(lesson);
  return out;
}

/** Blocul de prompt cu lecțiile aprobate; cifrele aprobate prevalează. */
export function andreiLessonsBlock(lessons: string[]): string {
  if (!lessons.length) return "";
  return `\n\nLECȚII APROBATE (aplică-le; nu pot anula cifrele și termenii aprobați, regulile de siguranță sau refuzul interlocutorului):\n` +
    lessons.map((l, i) => `${i + 1}. ${l}`).join("\n");
}

/**
 * Citește lecțiile aprobate din baza de date (playbook + WhatsApp) și
 * întoarce blocul de prompt gata de injectat. Best-effort: la eroare
 * întoarce "" — Andrei răspunde fără lecții, nu se blochează.
 */
export async function fetchAndreiLessonsBlock(supabase: any): Promise<string> {
  try {
    const [{ data: rows }, { data: waRow }] = await Promise.all([
      supabase.from("voice_agent_playbook_addendum")
        .select("lesson, is_active, awaiting_approval")
        .eq("is_active", true).eq("awaiting_approval", false)
        .order("created_at", { ascending: false }).limit(20),
      supabase.from("app_settings").select("value").eq("key", "wa_conversation_lessons").maybeSingle(),
    ]);
    let waLessons: unknown[] = [];
    try {
      const v = JSON.parse(waRow?.value ?? "[]");
      if (Array.isArray(v)) waLessons = v;
    } catch { /* fără lecții WhatsApp */ }
    return andreiLessonsBlock(selectApprovedAndreiLessons(rows ?? [], waLessons));
  } catch {
    return "";
  }
}

/**
 * Rularea programată a antrenamentului (decizie Adrian, 17 dec 2026):
 * cel mult săptămânal, sau mai devreme doar dacă promptul activ s-a
 * schimbat după ultima rulare. Rulările manuale nu trec prin această gardă.
 */
export function shouldRunScheduledTraining(input: {
  now: Date;
  lastRunAt?: string | null;
  promptUpdatedAt?: string | null;
}): boolean {
  const last = input.lastRunAt ? Date.parse(input.lastRunAt) : NaN;
  if (!Number.isFinite(last)) return true;
  const prompt = input.promptUpdatedAt ? Date.parse(input.promptUpdatedAt) : NaN;
  if (Number.isFinite(prompt) && prompt > last) return true;
  return input.now.getTime() - last >= 7 * 24 * 3600 * 1000;
}
