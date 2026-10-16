import { act, cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { SocketProvider as WebSocketProvider } from "../realtime/SocketProvider.jsx";
import { SocketProvider as ExpoSocketProvider } from "../../../mobile/src/realtime/SocketProvider";

const state = vi.hoisted(() => ({ auth: null, sockets: [], lifecycle: null }));
vi.mock("./AuthProvider.jsx", () => ({ useAuth: () => state.auth }));
vi.mock("../../../mobile/src/state/AuthProvider", () => ({
  useAuth: () => state.auth,
}));
vi.mock("react-native", () => ({
  AppState: {
    addEventListener: (_event, callback) => {
      state.lifecycle = callback;
      return { remove: vi.fn() };
    },
  },
}));
vi.mock("socket.io-client", () => ({
  io: vi.fn(() => {
    const handlers = {};
    const socket = {
      connected: false,
      on: vi.fn((event, callback) => {
        handlers[event] = callback;
      }),
      disconnect: vi.fn(),
      connect: vi.fn(),
      emit: vi.fn(),
      handlers,
    };
    state.sockets.push(socket);
    return socket;
  }),
}));
afterEach(() => {
  cleanup();
  state.sockets = [];
  vi.restoreAllMocks();
});

for (const [name, Provider] of [
  ["web", WebSocketProvider],
  ["expo", ExpoSocketProvider],
]) {
  it(
    name +
      " reconciles on reconnect and replaces the socket on account switching",
    async () => {
      state.auth = {
        status: "authenticated",
        user: { id: "a" },
        getToken: async () => "a-token",
      };
      const client = new QueryClient();
      const invalidate = vi
        .spyOn(client, "invalidateQueries")
        .mockResolvedValue();
      const tree = () => (
        <QueryClientProvider client={client}>
          <Provider>
            <div />
          </Provider>
        </QueryClientProvider>
      );
      const view = render(tree());
      await waitFor(() => expect(state.sockets).toHaveLength(1));
      const first = state.sockets[0];
      act(() => first.handlers.connect());
      expect(invalidate).toHaveBeenCalledOnce();
      if (name === "expo") {
        act(() => state.lifecycle("active"));
        expect(first.connect).toHaveBeenCalledOnce();
      }
      state.auth = {
        ...state.auth,
        user: { id: "b" },
        getToken: async () => "b-token",
      };
      view.rerender(tree());
      await waitFor(() => expect(state.sockets).toHaveLength(2));
      expect(first.disconnect).toHaveBeenCalledOnce();
      state.auth = { ...state.auth, status: "anonymous", user: null };
      view.rerender(tree());
      expect(state.sockets[1].disconnect).toHaveBeenCalledOnce();
    },
  );
}

// The realtime gateway accepts the transport and only then rejects (missing,
// suspended or not-onboarded user, revoked session, dependency outage) in an
// async handleConnection. A rejected client therefore sees "connect" right
// before every server disconnect, which must not restore the retry budget.
async function mountWithFakeTimers(Provider) {
  state.auth = {
    status: "authenticated",
    user: { id: "a" },
    getToken: async () => "a-token",
  };
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
  render(
    <QueryClientProvider client={client}>
      <Provider>
        <div />
      </Provider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(state.sockets).toHaveLength(1));
  vi.useFakeTimers();
  return { s: state.sockets[0], invalidate };
}

for (const [name, Provider] of [
  ["web", WebSocketProvider],
  ["expo", ExpoSocketProvider],
]) {
  it(
    name + " stays bounded when the gateway accepts and then rejects every handshake",
    async () => {
      const { s, invalidate } = await mountWithFakeTimers(Provider);
      try {
        const acceptThenReject = () => {
          s.connected = true;
          s.handlers.connect();
          s.connected = false;
          s.handlers.disconnect("io server disconnect");
        };
        s.connect.mockImplementation(acceptThenReject);
        act(acceptThenReject); // the initial handshake
        for (let i = 0; i < 20; i++) act(() => vi.advanceTimersByTime(40_000));
        // 6 handshakes in all: the initial one plus 5 retries (5, 10, 20, 30, 30 s).
        expect(s.connect).toHaveBeenCalledTimes(5);
        // One reconciling refetch per accepted handshake, so bounded too.
        expect(invalidate).toHaveBeenCalledTimes(6);
        // Retries reuse the same socket and listeners: no duplicates.
        expect(s.on.mock.calls.filter(([e]) => e === "disconnect")).toHaveLength(1);
        expect(s.on.mock.calls.filter(([e]) => e === "connect")).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it(
    name + " restores the retry budget only after a connection survives a heartbeat",
    async () => {
      const { s } = await mountWithFakeTimers(Provider);
      try {
        let attempts = 0;
        s.connect.mockImplementation(() => {
          attempts += 1;
          s.connected = true;
          s.handlers.connect();
          if (attempts < 3) {
            s.connected = false;
            s.handlers.disconnect("io server disconnect");
          }
        });
        act(() => {
          s.connected = true;
          s.handlers.connect();
          s.connected = false;
          s.handlers.disconnect("io server disconnect");
        });
        act(() => vi.advanceTimersByTime(5_000 + 10_000 + 20_000));
        expect(s.connect).toHaveBeenCalledTimes(3); // the third retry holds
        expect(s.connected).toBe(true);

        // Dropped before its first heartbeat: not proven stable, so the backoff
        // keeps escalating (4th step, capped at 30 s) instead of starting over.
        act(() => vi.advanceTimersByTime(10_000));
        s.connected = false;
        act(() => s.handlers.disconnect("io server disconnect"));
        act(() => vi.advanceTimersByTime(29_999));
        expect(s.connect).toHaveBeenCalledTimes(3);
        act(() => vi.advanceTimersByTime(1));
        expect(s.connect).toHaveBeenCalledTimes(4);

        // Survives a heartbeat: stable, so the budget is restored and a later
        // genuine disconnect reconnects from the first step (5 s).
        s.emit.mockClear();
        act(() => vi.advanceTimersByTime(30_000));
        expect(s.emit).toHaveBeenCalledWith("ping");
        s.connected = false;
        act(() => s.handlers.disconnect("io server disconnect"));
        act(() => vi.advanceTimersByTime(4_999));
        expect(s.connect).toHaveBeenCalledTimes(4);
        act(() => vi.advanceTimersByTime(1));
        expect(s.connect).toHaveBeenCalledTimes(5);
        expect(s.connected).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    },
  );
}
