import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
describe("viteza pagina proprietari", () => {
  it("shell-ul de homepage nu se descarcă pe rutele non-homepage", () => {
    const s = read("plugins/vite-prerender-seo.ts");
    expect(s).toContain('html.replace(/<div id="app-shell-placeholder">[\\s\\S]*?(?=<div id="root">)/');
    expect(s).toContain("ownerAdsPhotoMobile.url");
  });
  it("pagina proprietari e măsurată în Lighthouse CI", () => {
    expect(read("lighthouserc.cjs")).toContain("proprietari-timisoara.html");
  });
});
