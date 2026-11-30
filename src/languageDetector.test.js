import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowserMock } from "../test/mocks/browser.js";

const detectLanguageMock = vi.fn();
const loadDetector = () => import("./languageDetector.js");

describe("detectLanguage", () => {
  beforeEach(() => {
    vi.resetModules();
    detectLanguageMock.mockReset();
    const { browser } = createBrowserMock({ detectLanguage: detectLanguageMock });
    vi.stubGlobal("browser", browser);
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

describe("extractTextFromRsc", () => {
  it("extracts nested strings and ignores internal component fields", async () => {
    const { extractTextFromRsc } = await loadDetector();
    const payload =
      '1:{"data":{"description":"We are hiring a senior engineer in Berlin.","componentId":"com.linkedin.sdui.Job","id":"123456789012","className":"foo"}}';
    expect(extractTextFromRsc(payload)).toBe("We are hiring a senior engineer in Berlin.");
  });

  it("joins text from multiple RSC lines", async () => {
    const { extractTextFromRsc } = await loadDetector();
    const payload = [
      '1:{"data":"First line of the description."}',
      '2:{"data":"Second line of the description."}',
    ].join("\n");
    expect(extractTextFromRsc(payload)).toBe(
      "First line of the description. Second line of the description.",
    );
  });

  it("skips malformed lines but keeps valid ones", async () => {
    const { extractTextFromRsc } = await loadDetector();
    const payload = ["1:{not-json", '2:{"data":"A valid job description line."}'].join("\n");
    expect(extractTextFromRsc(payload)).toBe("A valid job description line.");
  });

  it("falls back to parsing the whole payload as JSON", async () => {
    const { extractTextFromRsc } = await loadDetector();
    expect(extractTextFromRsc('{"data":"Plain JSON description text."}')).toBe(
      "Plain JSON description text.",
    );
  });

  it("returns an empty string for text that is not JSON", async () => {
    const { extractTextFromRsc } = await loadDetector();
    expect(extractTextFromRsc("Just a plain description.")).toBe("");
  });
});
