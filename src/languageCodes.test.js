import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("languageCodes", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("navigator", { language: "en-US" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("normalizes BCP-47 codes to their primary subtag", async () => {
    const { normalizeLanguageCode } = await import("./languageCodes.js");
    expect(normalizeLanguageCode("EN-us")).toBe("en");
    expect(normalizeLanguageCode("zh-Hans")).toBe("zh");
    expect(normalizeLanguageCode("haw")).toBe("haw");
  });

  it("rejects empty, malformed, and non-string codes", async () => {
    const { normalizeLanguageCode } = await import("./languageCodes.js");
    expect(normalizeLanguageCode("")).toBeNull();
    expect(normalizeLanguageCode("e")).toBeNull();
    expect(normalizeLanguageCode("english")).toBeNull();
    expect(normalizeLanguageCode("und")).toBeNull();
    expect(normalizeLanguageCode("zxx")).toBeNull();
    expect(normalizeLanguageCode(null)).toBeNull();
    expect(normalizeLanguageCode(42)).toBeNull();
  });

  it("returns localized language names", async () => {
    const { getLanguageName } = await import("./languageCodes.js");
    expect(getLanguageName("de")).toBe("German");
    expect(getLanguageName("en")).toBe("English");
    expect(getLanguageName("haw")).toBe("Hawaiian");
  });

  it("falls back to the code when no display name exists", async () => {
    const { getLanguageName } = await import("./languageCodes.js");
    expect(getLanguageName("zz")).toBe("zz");
    expect(getLanguageName("not a code")).toBe("not a code");
  });
});
