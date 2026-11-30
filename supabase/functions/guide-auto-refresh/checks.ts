// Verificări deterministe pentru revizia automată a ghidului turistic.
export function checkGuideRevision(prev: string, next: string): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!next || next.length < prev.length * 0.8) reasons.push("Text scurtat prea mult");
  if (next.length > prev.length * 1.5) reasons.push("Text crescut prea mult");
  const imgs = prev.match(/!\[[^\]]*\]\([^)]+\)/g) ?? [];
  for (const i of imgs) if (!next.includes(i)) reasons.push("Imagine eliminată");
  const heads = (s: string) => (s.match(/^#{1,3} /gm) ?? []).length;
  if (heads(next) < heads(prev)) reasons.push("Secțiuni eliminate");
  if (/bucure[sș]ti/i.test(next) && !/bucure[sș]ti/i.test(prev)) reasons.push("Mențiune București");
  return { ok: reasons.length === 0, reasons };
}
