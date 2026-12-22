import { describe, expect, it } from "vitest";
import {
  renderWaTemplateBody,
  templateParamsForMessage,
  waMessageDisplayText,
} from "./waTemplateDisplay";

describe("afișarea șablonului în fir", () => {
  it("pasul 1 arată textul real cu variabilele completate", () => {
    expect(
      waMessageDisplayText("[template:outreach_disponibilitate_v1]", "outreach_disponibilitate_v1", [
        "închiriere",
        "zona Torontalului",
      ]),
    ).toBe(
      "Bună ziua! În legătură cu anunțul dumneavoastră de închiriere din zona Torontalului, mai este valabil?",
    );
  });

  it("fără parametri salvați, variabilele rămân marcate clar", () => {
    expect(waMessageDisplayText("[template:outreach_disponibilitate_v1]", "outreach_disponibilitate_v1", null))
      .toContain("[variabila 1 nesalvată]");
  });

  it("mesajele obișnuite rămân ca atare", () => {
    expect(waMessageDisplayText("Buna ziua! Cel cu 550 euro?", null)).toBe("Buna ziua! Cel cu 550 euro?");
  });

  it("șablon necunoscut: parametrii, nu placeholder-ul", () => {
    expect(waMessageDisplayText("[template:necunoscut_v1]", "necunoscut_v1", ["a", "b"])).toBe("a | b");
  });

  it("parametrii se potrivesc după șablon și apropierea în timp", () => {
    const rows = [
      { template_name: "outreach_disponibilitate_v1", template_params: ["vânzare", "zona Lipovei"], sent_at: "2026-12-21T08:30:05Z", created_at: null },
      { template_name: "outreach_disponibilitate_v1", template_params: ["închiriere", "zona Torontalului"], sent_at: "2026-12-21T07:30:05Z", created_at: null },
    ];
    expect(templateParamsForMessage(rows, "outreach_disponibilitate_v1", "2026-12-21T07:30:10Z"))
      .toEqual(["închiriere", "zona Torontalului"]);
    expect(templateParamsForMessage(rows, "alt_sablon", "2026-12-21T07:30:10Z")).toBeNull();
  });

  it("renderWaTemplateBody nu inventează valori", () => {
    expect(renderWaTemplateBody("{{1}} din {{2}}", ["vânzare"])).toBe("vânzare din [variabila 2 nesalvată]");
  });
});
