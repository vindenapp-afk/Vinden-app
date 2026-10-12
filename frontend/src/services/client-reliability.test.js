import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiClient, createSessionScope } from "@hatch/api/client";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("bounded API requests", () => {
  const client = () =>
    createApiClient({
      baseUrl: "https://api.example.test",
      timeoutMs: 100,
      uploadTimeoutMs: 300,
    });
  it("bounds stalled headers without retrying writes", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetch);
    const result = client()
      .post("/posts", { content: "draft" })
      .catch((e) => e);
    await vi.advanceTimersByTimeAsync(100);
    expect(await result).toMatchObject({ status: 0, detail: "timeout" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  });
  it("bounds stalled bodies and token lookups", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, text: () => new Promise(() => {}) })),
    );
    const response = client()
      .get("/profile")
      .catch((e) => e);
    const token = createApiClient({
      baseUrl: "",
      timeoutMs: 100,
      getToken: () => new Promise(() => {}),
    })
      .get("/profile")
      .catch((e) => e);
    await vi.advanceTimersByTimeAsync(100);
    expect(await response).toMatchObject({ detail: "timeout" });
    expect(await token).toMatchObject({ detail: "timeout" });
  });
  it("preserves explicit cancellation and sends no request when already cancelled", async () => {
    const fetch = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    const response = client()
      .get("/feed", { signal: controller.signal })
      .catch((e) => e);
    controller.abort();
    expect(await response).toMatchObject({ name: "AbortError" });
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    await expect(
      client().get("/feed", { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("bounds text and uploads separately without forwarding API auth to storage", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetch);
    const api = createApiClient({
      baseUrl: "",
      getToken: async () => "token",
      timeoutMs: 100,
      uploadTimeoutMs: 300,
    });
    const text = api.getText("/calendar").catch((e) => e);
    const upload = api
      .putBinary(
        "https://storage.example.test/signed",
        new Blob(["file"]),
        "image/png",
      )
      .catch((e) => e);
    await vi.advanceTimersByTimeAsync(100);
    expect(await text).toMatchObject({ detail: "timeout" });
    expect(
      fetch.mock.calls.find(([url]) => url.includes("storage"))[1].headers,
    ).toEqual({ "Content-Type": "image/png" });
    await vi.advanceTimersByTimeAsync(200);
    expect(await upload).toMatchObject({ detail: "timeout" });
  });
  it("cleans deadlines after successful empty responses and keeps HTTP errors", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, status: 204, text: async () => "" })),
    );
    await expect(client().get("/empty")).resolves.toEqual({});
    expect(vi.getTimerCount()).toBe(0);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 401,
        json: async () => ({ message: "Expired session" }),
      })),
    );
    await expect(client().get("/private")).rejects.toMatchObject({
      status: 401,
      message: "Expired session",
    });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("session-safe mutation keys", () => {
  it("keeps the operation key across failed retries and starts a new key after success", async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("lost response"))
      .mockResolvedValue({
        ok: true,
        status: 201,
        text: async () => '{"id":"post"}',
      });
    vi.stubGlobal("fetch", fetch);
    const api = createApiClient({ baseUrl: "", getToken: async () => "token" });
    await api.post("/posts", { text: "hello" }).catch(() => {});
    await api.post("/posts", { text: "hello" });
    await api.post("/posts", { text: "hello" });
    const keys = fetch.mock.calls.map(([, opts]) =>
      opts.headers.get("Idempotency-Key"),
    );
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });
  it("cancels old-session requests even if fetch ignores abort", async () => {
    const scope = createSessionScope();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    const api = createApiClient({
      baseUrl: "",
      getSessionSignal: () => scope.signal,
    });
    const pending = api.get("/private").catch((e) => e);
    scope.advance();
    expect(await pending).toMatchObject({ name: "AbortError" });
  });
  it("does not treat a storage signature failure as expired app credentials", async () => {
    const onUnauthorized = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 401 })),
    );
    const api = createApiClient({ baseUrl: "", onUnauthorized });
    await api
      .putBinary("https://storage.example.test", new Blob(["file"]))
      .catch(() => {});
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe("sliding session renewal", () => {
  const respond = (headers = {}, body = "{}") => ({
    ok: true,
    status: 200,
    headers: new Headers(headers),
    text: async () => body,
    json: async () => JSON.parse(body),
  });

  it("hands a renewed token to the caller without failing the request", async () => {
    const renewed = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => respond({ "X-Session-Token": "fresh.jwt" })),
    );
    const client = createApiClient({
      baseUrl: "https://api.example.test",
      getToken: async () => "old.jwt",
      onSessionRenewed: renewed,
    });

    await expect(client.get("/auth/me")).resolves.toEqual({});

    expect(renewed).toHaveBeenCalledWith("fresh.jwt");
  });

  it("does nothing when the server sends no renewal, or an unauthenticated request gets one", async () => {
    const renewed = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async () => respond()));
    const authed = createApiClient({
      baseUrl: "https://api.example.test",
      getToken: async () => "old.jwt",
      onSessionRenewed: renewed,
    });
    await authed.get("/feed/home");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => respond({ "X-Session-Token": "unexpected" })),
    );
    const anon = createApiClient({
      baseUrl: "https://api.example.test",
      getToken: async () => null,
      onSessionRenewed: renewed,
    });
    await anon.get("/health");

    expect(renewed).not.toHaveBeenCalled();
  });

  it("a storage failure in the callback does not fail the request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => respond({ "X-Session-Token": "fresh.jwt" })),
    );
    const client = createApiClient({
      baseUrl: "https://api.example.test",
      getToken: async () => "old.jwt",
      onSessionRenewed: () => {
        throw new Error("QuotaExceededError");
      },
    });

    await expect(client.get("/auth/me")).resolves.toEqual({});
  });
});
