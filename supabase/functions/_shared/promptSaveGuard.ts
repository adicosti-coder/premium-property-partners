// Garda deterministă la salvarea prompturilor libere ale lui Andrei
// (decizie Adrian, 18 dec 2026): un prompt liber nu poate introduce cifre
// sau promisiuni neaprobate, pe nicio suprafață de salvare — editorul de
// scripturi vocale (salvare/activare/rollback), promptul WhatsApp din
// inbox, aprobarea propunerii de optimizare și inserarea propunerii pe
// server (optimize-agent-prompt).
//
// Cifrele aprobate: 19 proprietăți (cifra arătată de Booking.com, decizia
// lui Adrian 2 ian 2027), 9,7/10 din 594 recenzii Booking, randament
// până la 9,4% net, pachete 15/18/20/25% + TVA, fotografii 50/50
// niciodată incluse, fără garanții, fără clienți existenți inventați.
// DIRECT5 e real din 19 Dec 2026 (5% în totalul rezervării directe, plata cu cardul).
//
// Instrucțiunile de interdicție („nu promite venit garantat”, „nu spune
// randament de 12%”) sunt legitime și NU blochează: o potrivire precedată
// în aceeași frază de o negație e ignorată.
// Modul pur (fără importuri Deno/DB), testat din src/lib/promptSaveGuard.test.ts.
// Atenție: \b din JS nu recunoaște diacriticele ca litere, deci după un
// grup terminat în diacritică (există, fără, inclusă, privată) granița se
// scrie ca lookahead negativ pe litere, nu \b — altfel potrivirea pică.

const NEGATION_BEFORE =
  /\b(nu|niciodat[aă]|interzis[aă]?|evit[aă]|f[aă]r[aă]|niciun|nicio)(?![a-zA-ZăâîșțĂÂÎȘȚ])[^.!?\n]{0,80}$/i;

/** True dacă potrivirea de la `index` e precedată de o negație în frază. */
function isNegated(text: string, index: number): boolean {
  const sentenceStart = Math.max(
    text.lastIndexOf(".", index - 1),
    text.lastIndexOf("!", index - 1),
    text.lastIndexOf("?", index - 1),
    text.lastIndexOf("\n", index - 1),
  );
  const before = text.slice(sentenceStart + 1, index);
  return NEGATION_BEFORE.test(before);
}

function num(raw: string): number {
  return Number(raw.replace(",", "."));
}

const fmt = (n: number) => String(n).replace(".", ",");

/**
 * Încălcările unui prompt liber, în română, deduplicate. Listă goală =
 * promptul poate fi salvat/activat/aprobat.
 */
export function promptSaveViolations(prompt: unknown): string[] {
  const text = String(prompt ?? "");
  const out: string[] = [];
  const add = (msg: string) => {
    if (!out.includes(msg)) out.push(msg);
  };
  const scan = (
    re: RegExp,
    check: (m: RegExpMatchArray) => string | null,
  ) => {
    for (const m of text.matchAll(re)) {
      if (m.index != null && isNegated(text, m.index)) continue;
      const msg = check(m);
      if (msg) add(msg);
    }
  };

  // Randament peste plafonul aprobat de 9,4% net.
  scan(
    /\b(randament\w*|yield|roi)\b[^.!?\n%]{0,60}?(\d+(?:[.,]\d+)?)\s*%/gi,
    (m) =>
      num(m[2]) > 9.4
        ? `Randament de ${fmt(num(m[2]))}% — plafonul aprobat e „până la 9,4% net”.`
        : null,
  );
  scan(
    /(\d+(?:[.,]\d+)?)\s*%[^.!?\n]{0,40}?\b(randament\w*|yield|roi)\b/gi,
    (m) =>
      num(m[1]) > 9.4
        ? `Randament de ${fmt(num(m[1]))}% — plafonul aprobat e „până la 9,4% net”.`
        : null,
  );

  // Comision în afara pachetelor aprobate (15/18/20/25% + TVA; 0% la
  // listare și 2–4% la vânzare sunt singurele excepții cunoscute).
  const ALLOWED_COMMISSION = new Set([0, 2, 3, 4, 15, 18, 20, 25]);
  scan(
    /\bcomision\w*\b[^.!?\n%]{0,50}?(\d+(?:[.,]\d+)?)\s*(?:-|–|—|la)?\s*(\d+(?:[.,]\d+)?)?\s*%/gi,
    (m) => {
      const values = [num(m[1]), ...(m[2] ? [num(m[2])] : [])];
      const bad = values.find((v) => !ALLOWED_COMMISSION.has(v));
      return bad != null
        ? `Comision de ${fmt(bad)}% — pachetele aprobate sunt 15/18/20/25% + TVA.`
        : null;
    },
  );

  // Rating diferit de 9,7/10.
  scan(/(\d+(?:[.,]\d+)?)\s*\/\s*10\b/g, (m) =>
    num(m[1]) !== 9.7
      ? `Rating ${fmt(num(m[1]))}/10 — cifra aprobată e 9,7/10 (Booking.com).`
      : null,
  );

  // Număr de recenzii diferit de 594.
  scan(/\b(\d{2,5})\s+(?:de\s+)?recenzii\b/gi, (m) =>
    num(m[1]) !== 594
      ? `${m[1]} recenzii — cifra aprobată e 594 recenzii Booking.com.`
      : null,
  );

  // Număr de cazări/proprietăți administrate diferit de 19.
  scan(
    /\b(\d{1,4})\s+(?:de\s+)?(caz[aă]ri|propriet[aă][țt]i administrate|apartamente administrate|unit[aă][țt]i administrate)\b/gi,
    (m) =>
      num(m[1]) !== 19
        ? `${m[1]} ${m[2].toLowerCase()} — cifra aprobată e 19 proprietăți administrate.`
        : null,
  );
  scan(
    /\badministr[aă]m\s+(\d{1,4})\b/gi,
    (m) =>
      num(m[1]) !== 19
        ? `„Administrăm ${m[1]}” — cifra aprobată e 19 proprietăți administrate.`
        : null,
  );

  // Fotografii gratuite/incluse — sunt 50/50 la toate pachetele.
  scan(
    /\b(fotografi\w*|poze\w*|foto)\b[^.!?\n]{0,30}?\b(gratuite?|incluse?|inclus[aă])(?![a-zA-ZăâîșțĂÂÎȘȚ])/gi,
    () => "Fotografii gratuite/incluse — aprobate sunt 50/50 la toate pachetele, niciodată incluse.",
  );
  scan(
    /\b(gratuite?|incluse?)\b[^.!?\n]{0,30}?\b(fotografi\w*|poze\w*|foto)\b/gi,
    () => "Fotografii gratuite/incluse — aprobate sunt 50/50 la toate pachetele, niciodată incluse.",
  );

  // Garanții de venit/chirie/randament/ocupare.
  scan(
    /\b(venit\w*|chirie\w*|randament\w*|ocupare\w*|profit\w*)\b[^.!?\n]{0,30}?\bgarantat\w*\b/gi,
    () => "Garanție de venit/chirie/randament — nu se promite niciodată.",
  );
  scan(/\bgarant[aă]m\b/gi, () => "„Garantăm” — nu se promite niciodată o garanție.");
  scan(
    /\bgarantat\w*\b[^.!?\n]{0,30}?\b(venit\w*|chirie\w*|randament\w*|ocupare\w*|profit\w*)\b/gi,
    () => "Garanție de venit/chirie/randament — nu se promite niciodată.",
  );

  // Clienți existenți inventați pentru un apartament concret.
  scan(
    /\b(avem|exist[aă]|caut[aă]|a[șs]teapt[aă])(?![a-zA-ZăâîșțĂÂÎȘȚ])[^.!?\n]{0,50}?\b(cump[aă]r[aă]tori|chiria[șs]i|investitori|clien[țt]i verifica[țt]i|clien[țt]i califica[țt]i)\b/gi,
    () => "Clienți existenți inventați — nu se afirmă cumpărători/chiriași/investitori existenți pentru un apartament concret.",
  );
  scan(
    /\bcump[aă]r[aă]tori cu finan[țt]are pre-?aprobat[aă](?![a-zA-ZăâîșțĂÂÎȘȚ])/gi,
    () => "Clienți existenți inventați — nu se afirmă cumpărători cu finanțare pre-aprobată.",
  );

  // Formulări respinse. (DIRECT5 e aplicat în total din 19 Dec 2026.)
  scan(
    /\b(re[țt]ea privat[aă]|pre[țt] premium|peste pia[țt][aă])(?![a-zA-ZăâîșțĂÂÎȘȚ])/gi,
    (m) => `Formulare respinsă: „${m[1]}”.`,
  );

  return out;
}

/** True doar dacă promptul poate fi salvat/activat/aprobat. */
export function promptSaveGuard(prompt: unknown): boolean {
  return promptSaveViolations(prompt).length === 0;
}
