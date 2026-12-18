import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gardă contra reapariției funcției temporare Ember de test
 * (Adrian, 18 dec 2026): clasificarea și verificarea pe Ember rămân
 * pe căile vii, pragul 85; funcția de test a rămas deployată după
 * test și se șterge.
 */
const DEAD = [
  "supabase/functions/ember-qualification-test/index.ts",
  "supabase/functions/ember-qualification-test/emberTestPolicy.ts",
  "src/lib/emberTestPolicy.test.ts",
];

describe("temporary Ember test function stays deleted", () => {
  it.each(DEAD)("%s does not exist", (file) => {
    expect(existsSync(resolve(process.cwd(), file))).toBe(false);
  });
});
