import { describe, expect, it } from "vitest";
import { isAllowedRedirect } from "./redirect";

describe("tracked e-mail link destinations", () => {
  it("allows only the site's own addresses", () => {
    expect(isAllowedRedirect("https://realtrust.ro/calculator-randament")).toBe(true);
    expect(isAllowedRedirect("https://www.realtrust.ro/")).toBe(true);
  });
  it("refuses localhost and any localhost subdomain", () => {
    expect(isAllowedRedirect("http://localhost:3000/")).toBe(false);
    expect(isAllowedRedirect("https://localhost/")).toBe(false);
    expect(isAllowedRedirect("http://evil.localhost/")).toBe(false);
    expect(isAllowedRedirect("https://a.b.localhost/x")).toBe(false);
  });
  it("refuses look-alike and foreign addresses", () => {
    expect(isAllowedRedirect("https://realtrust.ro.evil.com/")).toBe(false);
    expect(isAllowedRedirect("https://evil.realtrust.ro/")).toBe(false);
    expect(isAllowedRedirect("https://realtrust.ro@evil.com/")).toBe(false);
    expect(isAllowedRedirect("http://realtrust.ro/")).toBe(false);
    expect(isAllowedRedirect("javascript:alert(1)")).toBe(false);
    expect(isAllowedRedirect("not a url")).toBe(false);
  });
});
