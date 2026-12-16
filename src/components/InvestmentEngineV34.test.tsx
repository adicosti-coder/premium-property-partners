import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import InvestmentEngineV34 from "./InvestmentEngineV34";

vi.mock("@/i18n/LanguageContext", () => ({ useLanguage: () => ({ language: "ro" }) }));
vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => Promise.resolve({ data: [], error: null }),
      }),
    }),
  },
}));

describe("InvestmentEngineV34", () => {
  it("se randează cu calculul implicit fără eroare", () => {
    const { container } = render(<InvestmentEngineV34 hideRecommendations />);
    expect(container.textContent?.length).toBeGreaterThan(0);
  });
});
