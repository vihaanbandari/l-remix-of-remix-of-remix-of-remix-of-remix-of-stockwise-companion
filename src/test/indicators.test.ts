import { describe, expect, it } from "vitest";
import { allInSize, atr, computeSetup, positionSize, rankMovers, rsi, setupSignal, sma } from "@/lib/indicators";

const bar = (c: number, i: number, v = 1e6) => ({ t: Date.UTC(2024, 0, 1 + i), o: c, h: c + 1, l: c - 1, c, v });

describe("indicators", () => {
  it("averages the last n closes", () => expect(sma([1, 2, 3, 4], 2)).toBe(3.5));
  it("RSI is 100 when price only rises and below 50 when it falls", () => {
    expect(rsi(Array.from({ length: 20 }, (_, i) => 10 + i))).toBe(100);
    expect(rsi(Array.from({ length: 20 }, (_, i) => 50 - i))).toBeLessThan(50);
  });
  it("ATR equals the daily range for flat bars", () => expect(atr(Array.from({ length: 20 }, (_, i) => bar(50, i)))).toBe(2));
});

describe("trade setups", () => {
  const up = Array.from({ length: 60 }, (_, i) => bar(100 + i, i));
  it("puts the stop below and target above the entry", () => {
    const s = computeSetup(up)!;
    expect(s.stop).toBeLessThan(s.entry);
    expect(s.target).toBeGreaterThan(s.entry);
    expect(s.trend).toBe("UP");
  });
  it("never calls a buy below 1.5:1 reward/risk", () => {
    const s = { ...computeSetup(up)!, score: 80, rr: 1.2 };
    expect(setupSignal(s, false)).toBe("HOLD");
  });
  it("says sell when an owned stock is at its stop", () => {
    const s = { ...computeSetup(up)!, score: 80 };
    expect(setupSignal({ ...s, entry: s.stop }, true, 100)).toBe("STRONG SELL");
  });
});

describe("position sizing", () => {
  it("risks 2% of the account at the stop", () => {
    const p = positionSize(10_000, { entry: 50, stop: 48 }); // $200 risk / $2 = 100 sh, cap 25% = 50 sh
    expect(p.shares).toBe(50);
    const q = positionSize(10_000, { entry: 50, stop: 40 }); // $200 / $10 = 20 sh
    expect(q.shares).toBe(20);
    expect(q.riskUsd).toBe(200);
  });
});

describe("all-in sizing", () => {
  it("puts all available cash into one trade", () => {
    const p = allInSize(300, { entry: 4, stop: 3.5, target: 6 });
    expect(p.shares).toBe(75);
    expect(p.riskUsd).toBe(37.5);
    expect(p.rewardUsd).toBe(150);
    expect(allInSize(0, { entry: 4, stop: 3.5, target: 6 }).shares).toBe(0);
  });
});

describe("market scan", () => {
  it("keeps stocks at any price from $0.50 up that are up 3%+ and ranks them", () => {
    const rows = [
      { T: "AAA", t: 0, o: 10, h: 11, l: 10, c: 11, v: 5e6 },
      { T: "BBB", t: 0, o: 10, h: 10.2, l: 10, c: 10.1, v: 5e6 }, // only +1%
      { T: "CCC", t: 0, o: 2, h: 2.5, l: 2, c: 2.5, v: 9e7 }, // cheap runner, +25%
      { T: "DDD", t: 0, o: 0.3, h: 0.4, l: 0.3, c: 0.4, v: 9e7 }, // under $0.50
    ];
    const m = rankMovers(rows, { AAA: 10, BBB: 10, CCC: 2, DDD: 0.3 });
    expect(m.map((x) => x.ticker).sort()).toEqual(["AAA", "CCC"]);
  });
});
