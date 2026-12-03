import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreProvider, useStore } from "@/lib/store";
import type { ChatMessage } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  insert: vi.fn(() => Promise.resolve({ error: null })),
  remove: vi.fn(() => Promise.resolve({ error: null })),
  upsert: vi.fn(() => Promise.resolve({ error: null })),
}));

vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }),
        order: (_column: string, options?: { ascending: boolean }) =>
          options
            ? { limit: () => Promise.resolve({ data: [], error: null }) }
            : Promise.resolve({ data: [], error: null }),
      }),
      insert: mocks.insert,
      upsert: mocks.upsert,
      delete: () => ({ gte: mocks.remove }),
    }),
  },
}));

function Harness() {
  const { ready, chat, setChat, addWatch } = useStore();
  const send = () => {
    const message: ChatMessage = { role: "user", text: "Hello" };
    setChat([...chat, message]);
  };
  return (
    <>
      <span>{ready ? "ready" : "loading"}</span>
      <output data-testid="chat-count">{chat.length}</output>
      <button onClick={send}>Send test message</button>
      <button onClick={() => addWatch("AAPL")}>Add test ticker</button>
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
  beforeEach(() => vi.clearAllMocks());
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
});
