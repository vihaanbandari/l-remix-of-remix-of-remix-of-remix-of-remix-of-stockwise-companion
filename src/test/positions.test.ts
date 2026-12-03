import { describe, expect, it } from "vitest";
import { aggregatePositions, dayChange, isBigMove } from "@/lib/portfolio";

const q = (c: number, d = 0, pc = c - d) => ({ c, d, dp: 0, h: 0, l: 0, o: 0, pc });

describe("positions", () => {
  it("averages cost across several buys of the same stock", () => {
    const [p] = aggregatePositions(
      [
        { id: "1", ticker: "AAPL", shares: 1, price: 100, addedAt: 0 },
        { id: "2", ticker: "AAPL", shares: 3, price: 200, addedAt: 0 },
      ],
      { AAPL: q(250) },
    );
    expect(p!.shares).toBe(4);
    expect(p!.avgCost).toBe(175);
    expect(p!.pl).toBe(300);
    expect(p!.plPct).toBeCloseTo((300 / 700) * 100);
  });
  it("uses price paid when no live price, so P/L is zero", () => {
    const [p] = aggregatePositions([{ id: "1", ticker: "X", shares: 2, price: 10, addedAt: 0 }], {});
    expect(p!.pl).toBe(0);
  });
  it("measures today's move against yesterday's close", () => {
    const r = dayChange([{ id: "1", ticker: "X", shares: 10, price: 5, addedAt: 0 }], { X: q(110, 10, 100) });
    expect(r.d).toBe(100);
    expect(r.dp).toBeCloseTo(10);
  });
  it("flags a big move at 2% since the last AI check", () => {
    expect(isBigMove(100, 101.9)).toBe(false);
    expect(isBigMove(100, 98)).toBe(true);
    expect(isBigMove(undefined, 50)).toBe(true);
  });
});

import { actionFor } from "@/lib/portfolio";
describe("signal actions", () => {
  it("tells owners to hold or sell, and non-owners whether to buy", () => {
    expect(actionFor("HOLD", true)).toMatch(/^Hold/);
    expect(actionFor("STRONG SELL", true)).toMatch(/selling/);
    expect(actionFor("BUY", false)).toMatch(/buy/);
    expect(actionFor("SELL", false)).toMatch(/Don't buy/);
  });
});
