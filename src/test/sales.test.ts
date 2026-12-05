import { describe, expect, it } from "vitest";
import { budgetLeft, sellPosition } from "@/lib/portfolio";
import { allInSize } from "@/lib/indicators";

const buy = (id: string, shares: number, price: number, addedAt = 0, ticker = "AAPL") => ({ id, ticker, shares, price, addedAt });

describe("stock sales", () => {
  it("adds $350 to cash for a stock bought for $200 and sold for $350", () => {
    const account = { budget: 200, holdings: [buy("old", 2, 100)] };
    const sale = sellPosition(account, "AAPL", 2, 175);
    expect(sale.holdings).toEqual([]);
    expect(sale.proceeds).toBe(350);
    expect(budgetLeft(sale.budget, sale.holdings)?.left).toBe(350);
  });

  it("uses the bigger $350 cash amount to size the next all-in trade", () => {
    const sale = sellPosition({ budget: 200, holdings: [buy("old", 2, 100)] }, "AAPL", 2, 175);
    const cash = budgetLeft(sale.budget, sale.holdings)?.left ?? 0;
    const size = allInSize(cash, { entry: 5, stop: 1, target: 15 });
    expect(size.shares).toBe(70);
    expect(size.cost).toBe(350);
    expect(size.riskUsd).toBe(280);
    expect(cash).toBe(350);
  });

  it("removes oldest buys first even when lots are supplied out of order", () => {
    const account = { budget: 1000, holdings: [buy("new", 3, 200, 20), buy("old", 2, 100, 10), buy("other", 1, 50, 0, "MSFT")] };
    const before = budgetLeft(account.budget, account.holdings)?.left ?? 0;
    const sale = sellPosition(account, "AAPL", 3, 250);
    expect(sale.holdings).toEqual([buy("new", 2, 200, 20), buy("other", 1, 50, 0, "MSFT")]);
    expect(sale.realized).toBe(350);
    expect(budgetLeft(sale.budget, sale.holdings)?.left).toBe(before + 750);
    expect(account.holdings[1]?.shares).toBe(2);
  });

  it("adds actual proceeds, not cost basis, on a losing sale", () => {
    const sale = sellPosition({ budget: 200, holdings: [buy("old", 2, 100)] }, "AAPL", 2, 50);
    expect(budgetLeft(sale.budget, sale.holdings)?.left).toBe(100);
  });

  it("keeps fractional shares when only part of the oldest buy is sold", () => {
    const sale = sellPosition({ budget: 200, holdings: [buy("old", 0.3, 100), buy("new", 1, 100, 10)] }, "AAPL", 0.1, 150);
    expect(sale.holdings[0]?.shares).toBe(0.2);
    expect(sale.holdings[1]?.shares).toBe(1);
    expect(budgetLeft(sale.budget, sale.holdings)?.left).toBeCloseTo(85);
  });

  it("rejects overselling and invalid quantities or prices", () => {
    const account = { budget: 200, holdings: [buy("old", 2, 100)] };
    for (const shares of [0, -1, 3, NaN, Infinity]) expect(() => sellPosition(account, "AAPL", shares, 175)).toThrow();
    for (const price of [0, -1, NaN, Infinity]) expect(() => sellPosition(account, "AAPL", 1, price)).toThrow();
    expect(() => sellPosition(account, "MSFT", 1, 175)).toThrow();
  });

  it("removes fractional lots fully without leaving floating-point dust", () => {
    const sale = sellPosition({ budget: 200, holdings: [buy("old", 0.1, 100), buy("new", 0.2, 100, 10)] }, "AAPL", 0.3, 150);
    expect(sale.holdings).toEqual([]);
    expect(budgetLeft(sale.budget, sale.holdings)?.left).toBeCloseTo(215);
  });

  it("starts cash tracking with the proceeds when no budget was set", () => {
    const sale = sellPosition({ budget: null, holdings: [buy("old", 2, 100)] }, "AAPL", 1, 175);
    expect(budgetLeft(sale.budget, sale.holdings)?.left).toBe(175);
  });
});
describe("trade history", () => {
  it("records the sale's average cost so profit can be shown ($200 paid, $350 sold = +$150)", () => {
    const sale = sellPosition({ budget: 200, holdings: [buy("old", 2, 100)] }, "AAPL", 2, 175);
    expect(sale.cost / 2).toBe(100);
    expect(sale.realized).toBe(150);
  });
});
