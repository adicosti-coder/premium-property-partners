import { describe, expect, it } from "vitest";
import { normalizeSeoSchemaUrl, validateSeoSchemaNode } from "./seoSchemaValidation";

describe("normalizeSeoSchemaUrl", () => {
  it("citește domeniul fără www, nu redirectul de pe www", () => {
    expect(normalizeSeoSchemaUrl("/blog")).toBe("https://realtrust.ro/blog");
    expect(normalizeSeoSchemaUrl("https://www.realtrust.ro/blog")).toBe("https://realtrust.ro/blog");
    expect(normalizeSeoSchemaUrl("https://realtrust.ro/complexe")).toBe("https://realtrust.ro/complexe");
  });

  it("respinge gazde străine și protocol nepermis", () => {
    expect(normalizeSeoSchemaUrl("https://example.com/blog")).toBeNull();
    expect(normalizeSeoSchemaUrl("http://realtrust.ro/blog")).toBeNull();
    expect(normalizeSeoSchemaUrl("")).toBeNull();
    expect(normalizeSeoSchemaUrl(null)).toBeNull();
  });
});

describe("validateSeoSchemaNode", () => {
  it("semnalează WebPage fără name și Organization fără url", () => {
    const r = validateSeoSchemaNode({
      "@type": "BlogPosting",
      headline: "Titlu",
      author: { "@type": "Organization", name: "RealTrust" },
      datePublished: "2026-01-01",
      mainEntityOfPage: { "@id": "https://realtrust.ro/blog", "@type": "WebPage" },
    });
    expect(r.issues.map((i) => i.message)).toEqual([
      'Organization: lipsește câmpul obligatoriu "url"',
      'WebPage: lipsește câmpul obligatoriu "name"',
    ]);
  });

  it("nu avertizează pe referințe doar cu @id", () => {
    const r = validateSeoSchemaNode({
      "@graph": [
        {
          "@type": "WebApplication",
          name: "Calculator",
          provider: { "@id": "https://realtrust.ro/#organization" },
        },
        {
          "@type": "AboutPage",
          name: "Despre",
          mainEntity: { "@id": "https://realtrust.ro/#organization" },
        },
      ],
    });
    expect(r.issues).toEqual([]);
  });

  it("schemele reparate trec fără erori", () => {
    const r = validateSeoSchemaNode({
      "@type": "LocalBusiness",
      name: "RealTrust",
      address: { "@type": "PostalAddress", addressLocality: "Timișoara" },
      brand: { "@type": "Organization", name: "RealTrust & ApArt Hotel", url: "https://realtrust.ro" },
      mainEntityOfPage: { "@id": "https://realtrust.ro/blog", "@type": "WebPage", name: "Blog" },
    });
    expect(r.issues).toEqual([]);
  });
});
