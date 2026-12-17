import { describe, expect, it } from "vitest";
import {
  AUTHOR_BYLINE_EN,
  AUTHOR_BYLINE_RO,
  AUTHOR_ID,
  AUTHOR_NAME,
  AUTHOR_REF,
  AUTHOR_URL,
  ORGANIZATION_REF,
  ORGANIZATION_SCHEMA,
  ORG_ID,
} from "./orgIdentity";
import { generateArticleSchema } from "@/utils/schemaGenerators";
import {
  buildArticleRoutes,
  buildBlogHubRoutes,
} from "../../plugins/prerender-extra-routes";
import { LOW_SCORE_PAGE_SEO } from "./lowScorePageSeo";

/**
 * Adrian's decision (2026-12-17): blog articles are signed by
 * "Adrian Costi, fondator", with RealTrust as publisher in the schema,
 * so the person carries E-E-A-T and the brand stays visible.
 */
describe("blog author schema", () => {
  it("declares Adrian Costi, founder, as the canonical Person author", () => {
    expect(AUTHOR_REF["@type"]).toBe("Person");
    expect(AUTHOR_REF.name).toBe("Adrian Costi");
    expect(AUTHOR_REF.jobTitle).toContain("Fondator");
    expect(AUTHOR_REF.jobTitle).toContain("RealTrust");
    expect(AUTHOR_REF["@id"]).toBe(AUTHOR_ID);
    expect(AUTHOR_REF.url).toBe(AUTHOR_URL);
    expect(AUTHOR_URL).toBe("https://realtrust.ro/autor/adrian-costi");
    expect(AUTHOR_REF.worksFor["@id"]).toBe(ORG_ID);
    expect(AUTHOR_REF.worksFor.name).toBe("RealTrust");
  });

  it("links the Organization to its founder and keeps RealTrust as publisher node", () => {
    expect(ORGANIZATION_SCHEMA.founder).toEqual(AUTHOR_REF);
    expect(ORGANIZATION_REF["@type"]).toBe("Organization");
    expect(ORGANIZATION_REF.name).toBe("RealTrust");
    expect(ORGANIZATION_REF["@id"]).toBe(ORG_ID);
    expect(ORGANIZATION_REF.logo.url).toContain("realtrust.ro");
  });

  it("article pages: BlogPosting author is the founder, publisher is RealTrust", () => {
    const schema = generateArticleSchema({
      headline: "Ghid test",
      description: "Descriere test",
      datePublished: "2026-12-17",
      author: AUTHOR_NAME,
      url: "https://realtrust.ro/blog/ghid-test",
    }) as Record<string, any>;
    expect(schema["@type"]).toBe("BlogPosting");
    expect(schema.author).toEqual(AUTHOR_REF);
    expect(schema.publisher).toEqual(ORGANIZATION_REF);
    expect(schema.publisher.name).toBe("RealTrust");
  });

  it("a different stored author name stays a plain Person, publisher unchanged", () => {
    const schema = generateArticleSchema({
      headline: "Ghid test",
      description: "Descriere test",
      datePublished: "2026-12-17",
      author: "Alt Autor",
      url: "https://realtrust.ro/blog/ghid-test",
    }) as Record<string, any>;
    expect(schema.author).toEqual({
      "@type": "Person",
      name: "Alt Autor",
      url: "https://realtrust.ro",
    });
    expect(schema.publisher).toEqual(ORGANIZATION_REF);
  });

  const article = {
    slug: "ghid-test",
    title: "Ghid test",
    excerpt: "Rezumat test",
    content: "Conținut test",
    category: null,
    author_name: "Echipa RealTrust",
    published_at: "2026-12-17T08:00:00Z",
    updated_at: "2026-12-17T08:00:00Z",
    created_at: "2026-12-17T08:00:00Z",
    title_en: null,
    excerpt_en: null,
    content_en: null,
    meta_title: null,
    meta_description: null,
    cover_image: null,
    main_image_url: null,
    faq_items: null,
    geo_location: null,
    tags: null,
  } as any;

  it("prerendered article: schema and visible byline both say Adrian Costi, fondator RealTrust", () => {
    const [route] = buildArticleRoutes([article]);
    const articleLd = (route.jsonLd as Record<string, any>[]).find(
      (node) => node["@type"] === "Article",
    );
    expect(articleLd.author).toEqual(AUTHOR_REF);
    expect(articleLd.publisher["@type"]).toBe("Organization");
    expect(articleLd.publisher.name).toBe("RealTrust");
    expect(articleLd.publisher["@id"]).toBe(ORG_ID);
    expect(route.seoBody).toContain("Adrian Costi, fondator RealTrust");
    expect(route.seoBody).not.toContain("Echipa RealTrust");
  });

  it("prerendered /blog: every BlogPosting has the founder as author and RealTrust as publisher", () => {
    const routes = buildBlogHubRoutes([article]);
    const blog = routes.find((route) => route.path === "/blog");
    const blogLd = blog?.jsonLd as Record<string, any>;
    expect(blogLd["@type"]).toBe("Blog");
    expect(blogLd.author).toEqual(AUTHOR_REF);
    expect(blogLd.publisher).toEqual(ORGANIZATION_REF);
    expect(blogLd.blogPost).toHaveLength(1);
    for (const post of blogLd.blogPost) {
      expect(post["@type"]).toBe("BlogPosting");
      expect(post.author).toEqual(AUTHOR_REF);
      expect(post.publisher).toEqual(ORGANIZATION_REF);
    }
    expect(blog?.seoBody).toContain("Adrian Costi, fondator RealTrust");
    expect(blog?.seoBody).toContain("publicate de RealTrust");
  });

  it("visible /blog hero carries the signature, not only the collapsed guide", () => {
    // Regression: the signature lived only inside PageSeoGuide's closed
    // <details>, so visitors (and text extraction) never saw it on /blog.
    expect(AUTHOR_BYLINE_RO).toBe("Adrian Costi, fondator RealTrust");
    expect(AUTHOR_BYLINE_EN).toContain("Adrian Costi");
    const blogPage = Object.values(
      import.meta.glob("/src/pages/Blog.tsx", {
        query: "?raw",
        import: "default",
        eager: true,
      }),
    )[0] as string;
    expect(blogPage).toContain("AUTHOR_BYLINE_RO");
    expect(blogPage).toContain('to="/autor/adrian-costi"');
    expect(blogPage).toContain("publicate de RealTrust");
    // Hero byline renders before the collapsed guide at the page bottom.
    const heroByline = blogPage.indexOf("Articole semnate de");
    expect(heroByline).toBeGreaterThan(blogPage.indexOf("{t.subtitle}"));
    expect(heroByline).toBeLessThan(blogPage.indexOf("<PageSeoGuide"));
  });

  it("visible /blog guide (prerender + PageSeoGuide) carries the same signature", () => {
    // The low-score guide replaces the hub seoBody at prerender time, so the
    // signature must live in the guide itself, not only in the hub route.
    const guide = LOW_SCORE_PAGE_SEO["/blog"].body;
    expect(guide).toContain("semnate de");
    expect(guide).toContain("Adrian Costi, fondator RealTrust");
    expect(guide).toContain("https://realtrust.ro/autor/adrian-costi");
    expect(guide).toContain("publicate de RealTrust");
  });
});
