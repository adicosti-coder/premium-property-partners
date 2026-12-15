import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { CalculatorEstimateCards } from "./CalculatorEstimateCards";
import { estimateSale, gridSaleBenchmark, yieldDisplay } from "@/lib/calculatorValuation";

const base = { sale: estimateSale(gridSaleBenchmark("central", 2), 55, "2-camere"), saleSample: 0, saleSource: "VDI.ro", classicRent: 500, rentNote: "", netMin: 923, netMax: 1129, netMid: 1026 };

describe("CalculatorEstimateCards — randamentul principal plafonat la afișare", () => {
  it("peste 9,4% arată „până la 9,4% net” cu media istorică, iar venitul rămâne calculat", () => {
    render(<CalculatorEstimateCards {...(base as any)} language="ro" yieldDisplay={yieldDisplay(12.4)} />);
    expect(screen.getByTestId("calculator-yield")).toHaveTextContent("până la 9,4% net");
    expect(screen.getByTestId("calculator-yield-note")).toHaveTextContent("(media istorică a portofoliului: 6,5% – 9,4%)");
    expect(screen.getByTestId("calculator-yield-explanation")).toHaveTextContent("nu o garanție de venit");
    expect(document.body.textContent).not.toContain("12,4");
    expect(document.body.textContent).toContain("923");
  });
  it("în engleză: “up to 9.4% net”", () => {
    render(<CalculatorEstimateCards {...(base as any)} language="en" yieldDisplay={yieldDisplay(12.4)} />);
    expect(screen.getByTestId("calculator-yield")).toHaveTextContent("up to 9.4% net");
    expect(document.body.textContent).not.toContain("12.4");
  });
  it("9,4% sau mai puțin se afișează exact, fără notă", () => {
    render(<CalculatorEstimateCards {...(base as any)} language="ro" yieldDisplay={yieldDisplay(8.2)} />);
    expect(screen.getByTestId("calculator-yield")).toHaveTextContent("8,2% net");
    expect(screen.queryByTestId("calculator-yield-note")).toBeNull();
    expect(screen.queryByTestId("calculator-yield-explanation")).toBeNull();
  });

  it("cât sursa €/mp se încarcă, nu arată cifrele provizorii de vânzare/randament", () => {
    render(<CalculatorEstimateCards {...(base as any)} language="ro" yieldDisplay={yieldDisplay(12.4)} benchmarkPending />);
    expect(screen.getByTestId("calculator-sale-pending")).toBeTruthy();
    expect(screen.getByTestId("calculator-yield-pending")).toHaveTextContent("se calculează…");
    expect(screen.queryByTestId("calculator-yield")).toBeNull();
    expect(document.body.textContent).not.toContain("€/mp");
    // Venitul net lunar nu depinde de benchmark și rămâne afișat.
    expect(document.body.textContent).toContain("923");
  });
});
