import { describe, expect, it } from "vitest";
import { computeTotals, scoreToSignal } from "@/lib/portfolio";
import { budgetLeft } from "@/lib/portfolio";

describe("portfolio totals", () => {
  it("computes value, cost basis and P/L from live prices", () => {
    const t = computeTotals(
      [
        { id: "1", ticker: "AAPL", shares: 2, price: 100, addedAt: 0 },
        { id: "2", ticker: "TSLA", shares: 1, price: 200, addedAt: 0 },
      ],
      { AAPL: { c: 150, d: 0, dp: 0, h: 0, l: 0, o: 0, pc: 0 }, TSLA: { c: 100, d: 0, dp: 0, h: 0, l: 0, o: 0, pc: 0 } },
    );
    expect(t.cost).toBe(400);
    expect(t.value).toBe(400);
    expect(t.pl).toBe(0);
  });
  it("reports percentage gain against cost basis", () => {
    const t = computeTotals([{ id: "1", ticker: "X", shares: 10, price: 10, addedAt: 0 }], {
      X: { c: 12, d: 0, dp: 0, h: 0, l: 0, o: 0, pc: 0 },
    });
    expect(t.pl).toBe(20);
    expect(t.plPct).toBeCloseTo(20);
  });
  it("maps scores to the five signal labels", () => {
    expect(scoreToSignal(80)).toBe("STRONG BUY");
    expect(scoreToSignal(20)).toBe("BUY");
    expect(scoreToSignal(0)).toBe("HOLD");
    expect(scoreToSignal(-20)).toBe("SELL");
    expect(scoreToSignal(-80)).toBe("STRONG SELL");
  });
});

describe("budget", () => {
  it("subtracts logged buys from the budget", () => {
    const b = budgetLeft(500, [{ shares: 10, price: 12 }, { shares: 2, price: 40 }]);
    expect(b).toEqual({ budget: 500, spent: 200, left: 300 });
    expect(budgetLeft(null, [])).toBeNull();
  });
});
