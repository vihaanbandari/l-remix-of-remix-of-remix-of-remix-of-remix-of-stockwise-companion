import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreProvider, useStore } from "@/lib/store";
import type { ChatMessage } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  insert: vi.fn(() => Promise.resolve({ error: null })),
  remove: vi.fn(() => Promise.resolve({ error: null })),
  upsert: vi.fn((_row: unknown) => Promise.resolve({ error: null })),
  account: { budget: 200, holdings: [{ id: "old", ticker: "AAPL", shares: 2, price: 100, addedAt: 0 }] },
  failSave: false,
}));

vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: (_column: string, key: string) => ({ maybeSingle: () => Promise.resolve({ data: key === "trading_account" ? { value: mocks.account } : null, error: null }) }),
        order: (_column: string, options?: { ascending: boolean }) =>
          options
            ? { limit: () => Promise.resolve({ data: [], error: null }) }
            : Promise.resolve({ data: [], error: null }),
      }),
      insert: mocks.insert,
      upsert: (row: unknown) => {
        mocks.upsert(row);
        return Promise.resolve({ error: mocks.failSave ? { message: "Offline" } : null });
      },
      delete: () => ({ gte: mocks.remove }),
    }),
  },
}));

function Harness() {
  const { ready, chat, setChat, addWatch, holdings, budget, sellHolding, addHolding } = useStore();
  const send = () => {
    const message: ChatMessage = { role: "user", text: "Hello" };
    setChat([...chat, message]);
  };
  return (
    <>
      <span>{ready ? "ready" : "loading"}</span>
      <output data-testid="chat-count">{chat.length}</output>
      <output data-testid="account">{JSON.stringify({ holdings, budget })}</output>
      <button onClick={send}>Send test message</button>
      <button onClick={() => addWatch("AAPL")}>Add test ticker</button>
      <button onClick={() => { void sellHolding("AAPL", 2, 175).catch(() => {}); }}>Sell test stock</button>
      <button onClick={() => { void addHolding({ ticker: "MSFT", shares: 1, price: 100 }); }}>Buy test stock</button>
    </>
  );
}

function renderStore() {
  return render(
    <StrictMode>
      <StoreProvider>
        <Harness />
      </StoreProvider>
    </StrictMode>,
  );
}

describe("Supabase sync", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.failSave = false; localStorage.clear(); });
  afterEach(cleanup);

  it("inserts an appended chat message exactly once in Strict Mode", async () => {
    renderStore();
    await screen.findByText("ready");
    fireEvent.click(screen.getByRole("button", { name: "Send test message" }));

    await waitFor(() => expect(screen.getByTestId("chat-count")).toHaveTextContent("1"));
    expect(mocks.insert).toHaveBeenCalledTimes(1);
    expect(mocks.insert).toHaveBeenCalledWith([{ role: "user", text: "Hello" }]);
  });

  it("upserts a new watchlist ticker exactly once in Strict Mode", async () => {
    renderStore();
    await screen.findByText("ready");
    fireEvent.click(screen.getByRole("button", { name: "Add test ticker" }));

    await waitFor(() => expect(mocks.upsert).toHaveBeenCalledTimes(1));
    expect(mocks.upsert).toHaveBeenCalledWith({ ticker: "AAPL", position: 0 });
  });

  it("saves removed shares and $350 capital together exactly once", async () => {
    renderStore();
    await screen.findByText("ready");
    fireEvent.click(screen.getByRole("button", { name: "Sell test stock" }));
    await waitFor(() => expect(mocks.upsert).toHaveBeenCalledWith({ key: "trading_account", value: expect.objectContaining({ holdings: [], budget: 350, history: [expect.objectContaining({ kind: "sell", ticker: "AAPL", total: 350, cashAfter: 350 })] }) }));
    expect(mocks.upsert).toHaveBeenCalledTimes(1);
    expect(JSON.parse(screen.getByTestId("account").textContent ?? "{}")).toEqual({ holdings: [], budget: 350 });
  });

  it("does not change shares or cash if saving the sale fails", async () => {
    mocks.failSave = true;
    renderStore();
    await screen.findByText("ready");
    fireEvent.click(screen.getByRole("button", { name: "Sell test stock" }));
    await waitFor(() => expect(mocks.upsert).toHaveBeenCalledTimes(1));
    expect(JSON.parse(screen.getByTestId("account").textContent ?? "{}")).toEqual(mocks.account);
  });

  it("saves subsequent buys in the same financial snapshot", async () => {
    renderStore();
    await screen.findByText("ready");
    fireEvent.click(screen.getByRole("button", { name: "Sell test stock" }));
    await waitFor(() => expect(JSON.parse(screen.getByTestId("account").textContent ?? "{}").budget).toBe(350));
    fireEvent.click(screen.getByRole("button", { name: "Buy test stock" }));
    await waitFor(() => expect(mocks.upsert).toHaveBeenCalledTimes(2));
    const saved = JSON.parse(screen.getByTestId("account").textContent ?? "{}");
    expect(saved.budget).toBe(350);
    expect(saved.holdings).toEqual([expect.objectContaining({ ticker: "MSFT", shares: 1, price: 100 })]);
  });
});
