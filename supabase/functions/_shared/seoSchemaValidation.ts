// Validarea schemelor JSON-LD și normalizarea URL-ului citit de validator
// (decizie Adrian, 17 dec 2026).
//
// Cauza celor „35 de scheme invalide”: validatorul citea www.realtrust.ro,
// care răspunde 301 către domeniul fără www, iar fetch-ul cu redirect manual
// salva verdictul „HTTP 301” ca schemă invalidă. Domeniul canonic e
// realtrust.ro (fără www); validatorul citește pagina reală, nu redirectul.
//
// Avertismentele „lipsă @type” de pe /calculator-randament și /despre-noi
// erau fals-pozitive: un nod doar cu @id e o referință JSON-LD către un nod
// definit în altă parte (@graph), nu un nod fără tip.

export const SEO_SCHEMA_BASE_URL = "https://realtrust.ro";
export const SEO_SCHEMA_HOSTS = ["realtrust.ro", "www.realtrust.ro"] as const;

/**
 * Normalizează intrarea validatorului (cale sau URL complet) la URL-ul canonic
 * fără www. Întoarce null pentru gazde străine sau protocol nepermis.
 */
export function normalizeSeoSchemaUrl(input: unknown): string | null {
  if (typeof input !== "string" || !input.trim()) return null;
  try {
    const parsed = new URL(input.trim(), SEO_SCHEMA_BASE_URL);
    if (parsed.protocol !== "https:") return null;
    if (!(SEO_SCHEMA_HOSTS as readonly string[]).includes(parsed.hostname)) return null;
    parsed.hostname = "realtrust.ro";
    return parsed.toString();
  } catch {
    return null;
  }
}

export const SEO_SCHEMA_REQUIRED_FIELDS: Record<string, string[]> = {
  Article: ["headline", "author", "datePublished"],
  BlogPosting: ["headline", "author", "datePublished"],
  Product: ["name", "image"],
  Organization: ["name", "url"],
  LocalBusiness: ["name", "address"],
  Apartment: ["name", "address"],
  RealEstateListing: ["name", "url"],
  Person: ["name"],
  WebPage: ["name"],
  WebSite: ["name", "url"],
  BreadcrumbList: ["itemListElement"],
  FAQPage: ["mainEntity"],
  Question: ["name", "acceptedAnswer"],
  Event: ["name", "startDate", "location"],
  Review: ["author", "reviewBody"],
  AggregateRating: ["ratingValue", "reviewCount"],
};

export interface SeoSchemaNodeIssue {
  message: string;
  severity: "error" | "warning";
  field_path: string;
}

/** Nod doar cu @id: referință către alt nod, nu cere @type propriu. */
export function isSeoSchemaIdReference(node: Record<string, unknown>): boolean {
  const keys = Object.keys(node);
  return keys.length === 1 && keys[0] === "@id";
}

export function validateSeoSchemaNode(
  node: unknown,
  parent = "",
): { issues: SeoSchemaNodeIssue[]; types: string[] } {
  const issues: SeoSchemaNodeIssue[] = [];
  const types: string[] = [];
  if (!node || typeof node !== "object") return { issues, types };
  if (Array.isArray(node)) {
    node.forEach((it, i) => {
      const r = validateSeoSchemaNode(it, `${parent}[${i}]`);
      issues.push(...r.issues);
      types.push(...r.types);
    });
    return { issues, types };
  }
  const record = node as Record<string, unknown>;
  if (isSeoSchemaIdReference(record)) return { issues, types };
  const t = record["@type"];
  const typeList = Array.isArray(t) ? t : (t ? [t] : []);
  types.push(...(typeList as string[]));
  for (const tt of typeList as string[]) {
    const required = SEO_SCHEMA_REQUIRED_FIELDS[tt];
    if (required) {
      for (const f of required) {
        if (record[f] === undefined || record[f] === null || record[f] === "") {
          issues.push({
            message: `${tt}: lipsește câmpul obligatoriu "${f}"`,
            severity: "error",
            field_path: parent ? `${parent}.${f}` : f,
          });
        }
      }
    }
  }
  if (typeList.length === 0 && !record["@graph"]) {
    issues.push({
      message: `${parent || "root"}: lipsă @type`,
      severity: "warning",
      field_path: parent || "@type",
    });
  }
  if (record["@graph"] && Array.isArray(record["@graph"])) {
    record["@graph"].forEach((g: unknown, i: number) => {
      const r = validateSeoSchemaNode(g, `@graph[${i}]`);
      issues.push(...r.issues);
      types.push(...r.types);
    });
  }
  for (const [k, v] of Object.entries(record)) {
    if (k.startsWith("@")) continue;
    if (v && typeof v === "object") {
      const r = validateSeoSchemaNode(v, parent ? `${parent}.${k}` : k);
      issues.push(...r.issues);
      types.push(...r.types);
    }
  }
  return { issues, types };
}
