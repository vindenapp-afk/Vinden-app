import { act, cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import {
  AuthProvider as WebProvider,
  useAuth as useWebAuth,
} from "./AuthProvider.jsx";
import {
  AuthProvider as ExpoProvider,
  useAuth as useExpoAuth,
} from "../../../mobile/src/state/AuthProvider";

vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  Platform.OS = "web";
});
const reply = (body) => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify(body),
});
const session = (name) => ({
  token: "token-" + name,
  user: { id: name, username: name },
  route: "home",
});

for (const [name, Provider, useAuth, key] of [
  ["web", WebProvider, useWebAuth, "hatch:auth-token"],
  ["expo", ExpoProvider, useExpoAuth, "hatch-auth-token"],
]) {
  describe(name + " session recovery", () => {
    function mount() {
      let current;
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      function Probe() {
        current = useAuth();
        return <div>{current.status}</div>;
      }
      render(
        <QueryClientProvider client={client}>
          <Provider>
            <Probe />
          </Provider>
        </QueryClientProvider>,
      );
      return { auth: () => current, client };
    }
    it("keeps a saved token during offline startup and retries without signing in again", async () => {
      localStorage.setItem(key, "token-a");
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockRejectedValueOnce(new TypeError("offline"))
          .mockResolvedValue(reply(session("a"))),
      );
      const app = mount();
      await waitFor(() => expect(app.auth().status).toBe("unavailable"));
      expect(localStorage.getItem(key)).toBe("token-a");
      await act(async () => {
        await app.auth().refresh();
      });
      expect(app.auth().status).toBe("authenticated");
      expect(app.auth().user.id).toBe("a");
    });
    it("ignores a stale startup response after logout and another account login", async () => {
      localStorage.setItem(key, "token-a");
      let release;
      vi.stubGlobal(
        "fetch",
        vi.fn((url) =>
          url.endsWith("/auth/me")
            ? new Promise((resolve) => {
                release = resolve;
              })
            : Promise.resolve(reply(session("b"))),
        ),
      );
      const app = mount();
      await waitFor(() => expect(release).toBeTypeOf("function"));
      app.client.setQueryData(["private"], { owner: "a" });
      await act(async () => {
        app.auth().signOut();
        await app
          .auth()
          .signIn({ email: "b@example.test", password: "secret" });
      });
      await act(async () => {
        release(reply(session("a")));
        await Promise.resolve();
      });
      expect(app.auth().user.id).toBe("b");
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/auth/logout'),
        expect.objectContaining({ headers: { Authorization: 'Bearer token-a' } }),
      );
      expect(app.client.getQueryData(["private"])).toBeUndefined();
      expect(localStorage.getItem(key)).toBe("token-b");
    });
    it("expires sessions on failed mutation authorization and clears private caches", async () => {
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValueOnce(reply(session("a")))
          .mockResolvedValueOnce({
            ok: false,
            status: 401,
            json: async () => ({ message: "Expired" }),
          }),
      );
      const app = mount();
      await waitFor(() => expect(app.auth().status).toBe("anonymous"));
      await act(async () => {
        await app
          .auth()
          .signIn({ email: "a@example.test", password: "secret" });
      });
      app.client.setQueryData(["private"], { owner: "a" });
      await act(async () => {
        await app
          .auth()
          .client.post("/posts", {})
          .catch(() => {});
      });
      expect(app.auth().status).toBe("anonymous");
      expect(localStorage.getItem(key)).toBeNull();
      expect(app.client.getQueryData(["private"])).toBeUndefined();
    });
  });
}

it("serializes native secure-storage writes through a slow login, logout and second login", async () => {
  Platform.OS = "android";
  SecureStore.getItemAsync.mockResolvedValue(null);
  SecureStore.deleteItemAsync.mockClear().mockResolvedValue(undefined);
  let release;
  SecureStore.setItemAsync
    .mockReset()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    )
    .mockResolvedValue(undefined);
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(reply(session("a")))
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce(reply(session("b"))),
  );
  let auth;
  function Probe() {
    auth = useExpoAuth();
    return <div>{auth.status}</div>;
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ExpoProvider>
        <Probe />
      </ExpoProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(auth.status).toBe("anonymous"));
  await act(async () => {
    await auth.signIn({ email: "a@example.test", password: "secret" });
  });
  await act(async () => {
    auth.signOut();
    await auth.signIn({ email: "b@example.test", password: "secret" });
  });
  expect(fetch).toHaveBeenCalledWith(
    expect.stringContaining('/auth/logout'),
    expect.objectContaining({ headers: { Authorization: 'Bearer token-a' } }),
  );
  expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
  expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  await act(async () => {
    release();
    await Promise.resolve();
  });
  await waitFor(() =>
    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(2),
  );
  expect(SecureStore.deleteItemAsync).toHaveBeenCalledOnce();
  expect(SecureStore.setItemAsync.mock.calls[1]).toEqual([
    "hatch-auth-token",
    "token-b",
  ]);
  expect(auth.user.id).toBe("b");
});
