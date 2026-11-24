import { describe, it, expect } from "vitest";
import { extractJobIds, getSignificantUrl } from "./jobCardManager.js";
import { detectLanguageMemoized, extractTextFromRsc } from "./languageDetector.js";

describe("LinkedIn Language Filter Utilities", () => {
  describe("extractJobIds", () => {
    it("should extract 8-12 digit job IDs from raw text", () => {
      const text = "Some job text with id 12345678 and another 9876543210 inside.";
      const ids = extractJobIds(text);
      expect(ids).toContain("12345678");
      expect(ids).toContain("9876543210");
    });

    it("should extract job IDs from URN patterns", () => {
      const text = "urn:li:fsd_jobPosting:3912345678 and jobPosting:4987654321";
      const ids = extractJobIds(text);
      expect(ids).toContain("3912345678");
      expect(ids).toContain("4987654321");
    });

    it("should return unique IDs", () => {
      const text = "12345678 12345678 urn:li:fsd_jobPosting:12345678";
      const ids = extractJobIds(text);
      expect(ids).toEqual(["12345678"]);
    });
  });

  describe("getSignificantUrl", () => {
    it("should strip currentJobId, position, and refId query parameters", () => {
      const url =
        "https://www.linkedin.com/jobs/search/?keywords=Developer&currentJobId=12345678&position=1&refId=abc123xyz";
      const sig = getSignificantUrl(url);
      expect(sig).toBe("/jobs/search/?keywords=Developer");
    });

    it("should handle invalid URLs gracefully", () => {
      const invalid = "not-a-valid-url";
      expect(getSignificantUrl(invalid)).toBe("not-a-valid-url");
    });
  });

  describe("detectLanguageMemoized", () => {
    it("should return null for empty text", () => {
      expect(detectLanguageMemoized("")).toBeNull();
      expect(detectLanguageMemoized(null)).toBeNull();
    });

    it("should detect English text correctly", () => {
      const text =
        "About the job We are looking for a Senior Software Engineer to build scalable web applications and backend systems using modern JavaScript and TypeScript.";
      const lang = detectLanguageMemoized(text);
      expect(lang).toBe("ENG");
    });

    it("should detect German text correctly", () => {
      const text =
        "Über den Job Wir suchen einen erfahrenen Softwareentwickler für die Entwicklung von skalierbaren Webanwendungen und Backend-Systemen.";
      const lang = detectLanguageMemoized(text);
      expect(lang).toBe("DEU");
    });
  });

  describe("extractTextFromRsc", () => {
    it("should extract text from RSC payloads", () => {
      const rscText =
        '1:{"data":"This is a test job description payload for testing RSC text extraction."}';
      const extracted = extractTextFromRsc(rscText);
      expect(extracted).toContain("test job description payload");
    });
  });
});
