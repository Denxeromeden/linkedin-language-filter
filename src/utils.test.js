import { describe, it, expect } from "vitest";
import { extractJobIds, getSignificantUrl, isSearchResultsUrl, isValidJobId } from "./jobUtils.js";
import { extractTextFromRsc } from "./languageDetector.js";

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

    it("should ignore timestamp-like values and non-string input", () => {
      const text = "started 1700000000 and 1899999999 with job 12345678";
      expect(extractJobIds(text)).toEqual(["12345678"]);
      expect(extractJobIds(null)).toEqual([]);
      expect(extractJobIds({})).toEqual([]);
    });

    it("should prefer job-keyed IDs over unrelated bare numbers", () => {
      const text = '{"companyId":55555555,"trk":98765432} urn:li:fsd_jobPosting:12345678';
      expect(extractJobIds(text)).toEqual(["12345678"]);
    });

    it("should read IDs from job URLs and currentJobId parameters", () => {
      const text =
        'href="/jobs/view/senior-dev-3912345678/" and ?currentJobId=4987654321&position=1 unrelated 55555555';
      expect(extractJobIds(text)).toEqual(["3912345678", "4987654321"]);
    });

    it("should ignore numbers that are too short or too long", () => {
      expect(extractJobIds("1234567 1234567890123 87654321")).toEqual(["87654321"]);
    });
  });

  describe("isValidJobId", () => {
    it("should accept 8-12 digit ids outside the timestamp window", () => {
      expect(isValidJobId("12345678")).toBe(true);
      expect(isValidJobId("4433959879")).toBe(true);
      expect(isValidJobId("123456789012")).toBe(true);
    });

    it("should reject timestamps, wrong lengths, and non-strings", () => {
      expect(isValidJobId("1600000000")).toBe(false);
      expect(isValidJobId("1899999999")).toBe(false);
      expect(isValidJobId("1234567")).toBe(false);
      expect(isValidJobId("1234567890123")).toBe(false);
      expect(isValidJobId(4433959879)).toBe(false);
    });
  });

  describe("isSearchResultsUrl", () => {
    it("should accept LinkedIn job search-results URLs", () => {
      expect(isSearchResultsUrl("https://www.linkedin.com/jobs/search-results/")).toBe(true);
      expect(isSearchResultsUrl("https://www.linkedin.com/jobs/search-results")).toBe(true);
      expect(isSearchResultsUrl("https://www.linkedin.com/jobs/search-results?keywords=dev")).toBe(
        true,
      );
      expect(isSearchResultsUrl("https://ie.linkedin.com/jobs/search-results/")).toBe(true);
      expect(isSearchResultsUrl("https://linkedin.com/jobs/search-results")).toBe(true);
    });

    it("should reject other routes, lookalike hosts, and invalid input", () => {
      expect(isSearchResultsUrl("https://www.linkedin.com/jobs/search")).toBe(false);
      expect(isSearchResultsUrl("https://www.linkedin.com/jobs/collections/recommended")).toBe(
        false,
      );
      expect(isSearchResultsUrl("https://www.linkedin.com/jobs/search-results-extra")).toBe(false);
      expect(isSearchResultsUrl("https://notlinkedin.com/jobs/search-results")).toBe(false);
      expect(isSearchResultsUrl("https://linkedin.com.evil.test/jobs/search-results")).toBe(false);
      expect(isSearchResultsUrl("https://www.linkedin.com/feed/")).toBe(false);
      expect(isSearchResultsUrl("")).toBe(false);
      expect(isSearchResultsUrl(null)).toBe(false);
      expect(isSearchResultsUrl("/jobs/search-results")).toBe(false);
      expect(isSearchResultsUrl("not a url")).toBe(false);
    });
  });

  describe("getSignificantUrl", () => {
    it("should strip currentJobId, position, and refId query parameters", () => {
      const url =
        "https://www.linkedin.com/jobs/search/?keywords=Developer&currentJobId=12345678&position=1&refId=abc123xyz";
      const sig = getSignificantUrl(url);
      expect(sig).toBe("/jobs/search/?keywords=Developer");
    });

    it("should keep changes that select a different result set", () => {
      const first = "https://www.linkedin.com/jobs/search-results/?keywords=developer";
      const second = "https://www.linkedin.com/jobs/search-results/?keywords=designer";
      expect(getSignificantUrl(first)).not.toBe(getSignificantUrl(second));
    });

    it("should handle invalid URLs gracefully", () => {
      const invalid = "not-a-valid-url";
      expect(getSignificantUrl(invalid)).toBe("not-a-valid-url");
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
