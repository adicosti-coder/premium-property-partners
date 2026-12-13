import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { CalculatorSensitivity } from "./CalculatorSensitivity";
import type { SensitivityScenarios } from "@/lib/calculatorSensitivity";

vi.mock("jspdf", () => ({ default: class {} }));
vi.mock("@/utils/pdf/ensureInvestorGuideFonts", () => ({ ensureInvestorGuideFonts: vi.fn() }));

const data: SensitivityScenarios = {
  occupancy: [
    { occupancy: 0.55, netMonthly: 700, yieldPct: 8.4, current: false },
    { occupancy: 0.7, netMonthly: 1026, yieldPct: 12.4, current: true },
    { occupancy: 0.85, netMonthly: 1271, yieldPct: 15.3, current: false },
  ],
  packages: [
    { key: "starter", ro: "Starter", en: "Starter", rate: 0.15, netMonthly: 1098, yieldPct: 13.2 },
    { key: "premium", ro: "Premium", en: "Premium", rate: 0.25, netMonthly: 760, yieldPct: 9.2 },
  ],
  aboveHistoricRange: true,
};

describe("CalculatorSensitivity — randament plafonat la afișare", () => {
  it("cardul: peste 9,4% apare „până la 9,4%”, sub prag rămâne cifra, venitul nu e plafonat", () => {
    render(<CalculatorSensitivity data={data} language="ro" />);
    const row = (name: string) => within(screen.getByRole("row", { name: new RegExp(name) }));
    expect(row("^55%").getByText("8,4%")).toBeInTheDocument();
    expect(row("^70%").getByText("până la 9,4%")).toBeInTheDocument();
    expect(row("^85%").getByText("până la 9,4%")).toBeInTheDocument();
    expect(row("^85%").getByText("~1.271 €")).toBeInTheDocument();
    expect(screen.queryByText(/12,4%|15,3%|13,2%/)).toBeNull();
  });

  it("pachetele: aceeași plafonare, în engleză", () => {
    render(<CalculatorSensitivity data={data} language="en" />);
    const table = screen.getByRole("columnheader", { name: "Package", hidden: true }).closest("table")!;
    expect(within(table).getByText("up to 9.4%")).toBeInTheDocument();
    expect(within(table).getByText("9.2%")).toBeInTheDocument();
    expect(within(table).getByText("~1.098 €")).toBeInTheDocument();
  });

  it("PDF: rândurile de scenarii folosesc aceeași plafonare", async () => {
    const { sensitivityPdfRows } = await import("@/utils/exportCalculatorReportPdf");
    const ro = sensitivityPdfRows(data, "ro").map((r) => `${r.label}: ${r.value}`);
    expect(ro).toContain("Ocupare 55%: ~700 €/lună · 8,4% net/an");
    expect(ro).toContain("Ocupare 85%: ~1.271 €/lună · până la 9,4% net/an");
    expect(ro).toContain("Starter 15% + TVA: ~1.098 €/lună · până la 9,4% net/an");
    expect(sensitivityPdfRows(data, "en").map((r) => r.value)).toContain("~1.098 €/month · up to 9.4% net/yr");
    expect(ro.join(" ")).not.toMatch(/12,4|15,3|13,2/);
  });
});
