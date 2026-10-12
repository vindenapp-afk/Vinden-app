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
