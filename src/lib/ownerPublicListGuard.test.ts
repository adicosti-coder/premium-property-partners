import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Lista publică de anunțuri ale proprietarilor trebuie să arate exact
// proprietățile efectiv publice: acord publicat sau acord vechi 'granted'
// cu dată de publicare, nerevocat, activ, fără needs_review. Cele
// nereconfirmate rămân ascunse, fără date de contact.
const page = readFileSync(resolve(process.cwd(), "src/pages/AnunturiProprietari.tsx"), "utf8");
const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261223190000_owner_published_properties_granted.sql"),
  "utf8",
);

describe("owner public list alignment", () => {
  it("page reads the aligned public view, not the empty separate table", () => {
    expect(page).toContain("owner_published_properties_public");
    expect(page).not.toContain('.from("owner_public_listings")');
  });

  it("view only exposes consented, active, reviewed properties", () => {
    expect(migration).toContain("c.status = 'published'");
    expect(migration).toContain("c.status = 'granted' AND c.published_at IS NOT NULL");
    expect(migration).toContain("c.revoked_at IS NULL");
    expect(migration).toContain("p.is_active = true");
    expect(migration).toContain("COALESCE(p.needs_review, false) = false");
  });

  it("view exposes no contact data", () => {
    expect(migration).not.toMatch(/phone|email|contact_/i);
  });
});
