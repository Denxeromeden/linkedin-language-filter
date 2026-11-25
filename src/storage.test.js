import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createStorage = (initial = {}) => {
  const data = { ...initial };
  return {
    data,
    get: vi.fn(async (keys) => {
      if (Array.isArray(keys)) {
        return Object.fromEntries(
          keys
            .filter((key) => Object.prototype.hasOwnProperty.call(data, key))
            .map((key) => [key, data[key]]),
        );
      }
      if (typeof keys === "string") {
        return Object.prototype.hasOwnProperty.call(data, keys) ? { [keys]: data[keys] } : {};
      }
      return { ...data };
    }),
    set: vi.fn(async (values) => {
      Object.assign(data, values);
    }),
  };
};

describe("storage", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("loads and normalizes stored selections", async () => {
    const storage = createStorage({ selectedLanguages: ["es", "PT-br", "EN", "invalid"] });
    vi.stubGlobal("browser", { storage: { local: storage } });

    const { loadState } = await import("./storage.js");
    await expect(loadState()).resolves.toEqual({
      selectedLanguages: ["es", "pt", "en"],
    });
    expect(storage.set).not.toHaveBeenCalled();
  });

  it("loads and normalizes cached detected languages", async () => {
    const storage = createStorage({
      detectedLanguages: {
        12345678: "DE",
        87654321: "fr-FR",
        invalid: "en",
        123456789: "123",
      },
    });
    vi.stubGlobal("browser", { storage: { local: storage } });

    const { loadState, getCachedLanguage } = await import("./storage.js");
    await loadState();
    expect(getCachedLanguage("12345678")).toBe("de");
    expect(getCachedLanguage("87654321")).toBe("fr");
    expect(getCachedLanguage("invalid")).toBeNull();
    expect(getCachedLanguage("123456789")).toBeNull();
  });

  it("lists unique cached language codes", async () => {
    const storage = createStorage({
      detectedLanguages: {
        12345678: "en",
        87654321: "en",
        23456789: "de",
      },
    });
    vi.stubGlobal("browser", { storage: { local: storage } });

    const { loadState, getCachedLanguageCodes } = await import("./storage.js");
    await loadState();
    expect(getCachedLanguageCodes().sort()).toEqual(["de", "en"]);
  });

  it("stores detected languages in a debounced cache", async () => {
    vi.useFakeTimers();
    const storage = createStorage();
    vi.stubGlobal("browser", { storage: { local: storage } });

    const { loadState, setCachedLanguage, getCachedLanguage, flushLanguageCache } =
      await import("./storage.js");
    await loadState();

    setCachedLanguage("12345678", "DE");
    expect(getCachedLanguage("12345678")).toBe("de");
    expect(storage.set).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(storage.set).toHaveBeenCalledWith({
      detectedLanguages: { 12345678: "de" },
    });

    setCachedLanguage("87654321", "fr");
    flushLanguageCache();
    expect(storage.set).toHaveBeenLastCalledWith({
      detectedLanguages: { 12345678: "de", 87654321: "fr" },
    });
  });

  it("saves normalized selected languages", async () => {
    const storage = createStorage();
    vi.stubGlobal("browser", { storage: { local: storage } });

    const { saveSelectedLanguages } = await import("./storage.js");
    saveSelectedLanguages(["EN", "de", "PT-br", "de"]);
    expect(storage.set).toHaveBeenCalledWith({
      selectedLanguages: ["en", "de", "pt"],
    });
  });

  it("caps the detected-language cache", async () => {
    vi.useFakeTimers();
    const storage = createStorage();
    vi.stubGlobal("browser", { storage: { local: storage } });

    const { loadState, setCachedLanguage, getCachedLanguage, flushLanguageCache } =
      await import("./storage.js");
    await loadState();

    for (let i = 0; i < 2005; i++) {
      setCachedLanguage(String(10000000 + i), "en");
    }
    expect(getCachedLanguage("10000000")).toBeNull();
    expect(getCachedLanguage("10002004")).toBe("en");

    flushLanguageCache();
    expect(Object.keys(storage.data.detectedLanguages)).toHaveLength(2000);
  });
});
