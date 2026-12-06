import { describe, expect, it } from "vitest";
import { buildPortfolioContext } from "@/lib/context";

const holding = { id: "1", ticker: "AAPL", shares: 2, price: 100, addedAt: 0 };
const quote = { c: 150, d: 5, dp: 3.45, h: 151, l: 144, o: 145, pc: 145 };

describe("AI portfolio context", () => {
  it("marks performance unknown instead of break-even when a live price is missing", () => {
    const context = buildPortfolioContext([holding], [], {});

    expect(context).toContain("current value, total P/L and today's change are UNKNOWN");
    expect(context).toContain("missing for AAPL");
    expect(context).toContain("Never describe the portfolio as flat or break-even");
  });

  it("includes real performance when the live price is available", () => {
    const context = buildPortfolioContext([holding], [], { AAPL: quote });

    expect(context).toContain("value $300.00");
    expect(context).toContain("total P/L +$100.00");
    expect(context).not.toContain("UNKNOWN");
  });

  it("includes trade history and total tracked profit", () => {
    const context = buildPortfolioContext([], [], {}, {}, [], 300, [{ id: "s", kind: "sell", at: 0, ticker: "TSLA", total: 350, realized: 47, cashAfter: 350 }], "TSLA");
    expect(context).toContain("TRACKED REALIZED PROFIT: +$47.00 from 1 sale(s)");
    expect(context).toContain("sell TSLA");
    expect(context).toContain("CHART OPEN RIGHT NOW: TSLA");
  });
});
