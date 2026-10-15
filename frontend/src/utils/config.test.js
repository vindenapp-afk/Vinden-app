import { afterEach, describe, expect, it, vi } from "vitest";

// config.js reads import.meta.env once at module load, so each case stubs the
// environment and imports a fresh copy of the module.
async function loadConfig(env) {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  vi.resetModules();
  return import("./config.js");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("development token", () => {
  const TOKEN = "SENTINEL-not-a-real-token";

  it("seeds the session on the development server", async () => {
    const { DEV_TOKEN } = await loadConfig({ DEV: true, VITE_DEV_TOKEN: TOKEN });
    expect(DEV_TOKEN).toBe(TOKEN);
  });

  it("is never used by a production build, even when the variable is set", async () => {
    const { DEV_TOKEN } = await loadConfig({ DEV: false, PROD: true, VITE_DEV_TOKEN: TOKEN });
    expect(DEV_TOKEN).toBe("");
  });

  it("is empty when unset in development", async () => {
    const { DEV_TOKEN } = await loadConfig({ DEV: true, VITE_DEV_TOKEN: "" });
    expect(DEV_TOKEN).toBe("");
  });
});

describe("other settings are unaffected by the build mode", () => {
  it("reads the API, socket and Google settings in production", async () => {
    const config = await loadConfig({
      DEV: false,
      PROD: true,
      VITE_API_URL: "https://api.example.test/api/v1",
      VITE_WS_URL: "",
      VITE_GOOGLE_CLIENT_ID: "client-id",
    });
    expect(config.API_URL).toBe("https://api.example.test/api/v1");
    expect(config.WS_URL).toBe("https://api.example.test");
    expect(config.GOOGLE_CLIENT_ID).toBe("client-id");
  });

  it("falls back to the same-origin proxy", async () => {
    const config = await loadConfig({ VITE_API_URL: "", VITE_WS_URL: "" });
    expect(config.API_URL).toBe("/api/v1");
    expect(config.WS_URL).toBe("");
  });
});
