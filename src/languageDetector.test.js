import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const detectLanguageMock = vi.fn();
const loadDetector = () => import("./languageDetector.js");

describe("detectLanguage", () => {
  beforeEach(() => {
    vi.resetModules();
    detectLanguageMock.mockReset();
    vi.stubGlobal("browser", { i18n: { detectLanguage: detectLanguageMock } });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns the normalized top language for a reliable result", async () => {
    detectLanguageMock.mockResolvedValue({
      isReliable: true,
      languages: [{ language: "DE", percentage: 92 }],
    });
    const { detectLanguage } = await loadDetector();
    await expect(detectLanguage("Wir suchen eine erfahrene Entwicklerin.")).resolves.toBe("de");
  });

  it("ignores low-confidence results", async () => {
    detectLanguageMock.mockResolvedValue({
      isReliable: true,
      languages: [{ language: "de", percentage: 40 }],
    });
    const { detectLanguage } = await loadDetector();
    await expect(detectLanguage("Kurz")).resolves.toBeNull();
  });

  it("requires higher confidence when CLD2 is not reliable", async () => {
    detectLanguageMock.mockResolvedValue({
      isReliable: false,
      languages: [{ language: "de", percentage: 60 }],
    });
    const { detectLanguage } = await loadDetector();
    await expect(detectLanguage("Ein kurzer deutscher Text.")).resolves.toBeNull();
  });

  it("accepts a high-confidence result even when CLD2 is not reliable", async () => {
    detectLanguageMock.mockResolvedValue({
      isReliable: false,
      languages: [{ language: "de", percentage: 75 }],
    });
    const { detectLanguage } = await loadDetector();
    await expect(detectLanguage("Ein etwas längerer deutscher Text.")).resolves.toBe("de");
  });

  it("does not call the detector for empty or non-string text", async () => {
    const { detectLanguage } = await loadDetector();
    await expect(detectLanguage("   \n ")).resolves.toBeNull();
    await expect(detectLanguage(null)).resolves.toBeNull();
    expect(detectLanguageMock).not.toHaveBeenCalled();
  });

  it("returns null when no languages are returned", async () => {
    detectLanguageMock.mockResolvedValue({ isReliable: true, languages: [] });
    const { detectLanguage } = await loadDetector();
    await expect(detectLanguage("Some English job description.")).resolves.toBeNull();
  });

  it("treats undetermined codes as unknown", async () => {
    detectLanguageMock.mockResolvedValue({
      isReliable: true,
      languages: [{ language: "und", percentage: 99 }],
    });
    const { detectLanguage } = await loadDetector();
    await expect(detectLanguage("??")).resolves.toBeNull();
  });

  it("memoizes concurrent and repeated detections", async () => {
    detectLanguageMock.mockResolvedValue({
      isReliable: true,
      languages: [{ language: "fr", percentage: 90 }],
    });
    const { detectLanguage } = await loadDetector();
    const first = detectLanguage("Nous cherchons un ingénieur logiciel.");
    const second = detectLanguage("Nous cherchons un ingénieur logiciel.");

    expect(first).toBe(second);
    await expect(first).resolves.toBe("fr");
    await expect(detectLanguage("Nous cherchons un ingénieur logiciel.")).resolves.toBe("fr");
    expect(detectLanguageMock).toHaveBeenCalledTimes(1);
  });

  it("returns null when the detector rejects", async () => {
    detectLanguageMock.mockRejectedValue(new Error("detector unavailable"));
    const { detectLanguage } = await loadDetector();
    await expect(detectLanguage("Some English job description.")).resolves.toBeNull();
  });

  it("returns null when the API is unavailable", async () => {
    vi.unstubAllGlobals();
    vi.stubGlobal("browser", {});
    const { detectLanguage } = await loadDetector();
    await expect(detectLanguage("Some English job description.")).resolves.toBeNull();
  });
});
