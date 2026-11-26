import { describe, it, expect } from "vitest";
import {
  CONTENT_MESSAGE_TYPES,
  hasPostingObjects,
  isValidBatchJob,
  isValidContentMessage,
  normalizeJobIds,
} from "./messages.js";
import { isValidJobId } from "./jobUtils.js";

describe("message validation", () => {
  it("accepts every allowlisted type", () => {
    for (const type of CONTENT_MESSAGE_TYPES) {
      expect(isValidContentMessage({ type })).toBe(true);
    }
  });

  it("rejects unknown types and prototype keys", () => {
    expect(isValidContentMessage({ type: "unknown" })).toBe(false);
    expect(isValidContentMessage({ type: "constructor" })).toBe(false);
    expect(isValidContentMessage({ type: "__proto__" })).toBe(false);
    expect(isValidContentMessage({ type: "toString" })).toBe(false);
  });

  it("rejects non-object messages", () => {
    expect(isValidContentMessage(null)).toBe(false);
    expect(isValidContentMessage(undefined)).toBe(false);
    expect(isValidContentMessage("batchJob")).toBe(false);
    expect(isValidContentMessage({})).toBe(false);
  });
});

describe("normalizeJobIds", () => {
  it("returns an empty array for non-arrays", () => {
    expect(normalizeJobIds(undefined)).toEqual([]);
    expect(normalizeJobIds("4433959879")).toEqual([]);
    expect(normalizeJobIds({ 0: "4433959879" })).toEqual([]);
  });

  it("filters invalid ids and removes duplicates", () => {
    expect(normalizeJobIds(["4433959879", "4433959879", "123", 42, null, "1600000000"])).toEqual([
      "4433959879",
    ]);
  });
});

describe("isValidJobId", () => {
  it("accepts 8-12 digit ids outside the timestamp window", () => {
    expect(isValidJobId("12345678")).toBe(true);
    expect(isValidJobId("4433959879")).toBe(true);
    expect(isValidJobId("123456789012")).toBe(true);
  });

  it("rejects wrong lengths, timestamps, and non-strings", () => {
    expect(isValidJobId("1234567")).toBe(false);
    expect(isValidJobId("1234567890123")).toBe(false);
    expect(isValidJobId("1600000000")).toBe(false);
    expect(isValidJobId("1899999999")).toBe(false);
    expect(isValidJobId(4433959879)).toBe(false);
    expect(isValidJobId("44339a9879")).toBe(false);
  });
});

describe("isValidBatchJob", () => {
  it("requires a valid job id and a description", () => {
    expect(isValidBatchJob({ jobId: "4433959879", descriptionText: "text" })).toBe(true);
    expect(isValidBatchJob({ jobId: "4433959879", description: "text" })).toBe(true);
    expect(isValidBatchJob({ jobId: "not-a-job", descriptionText: "text" })).toBe(false);
    expect(isValidBatchJob({ jobId: "4433959879" })).toBe(false);
  });
});

describe("hasPostingObjects", () => {
  it("requires obj.included to be an array", () => {
    expect(hasPostingObjects({ obj: { included: [] } })).toBe(true);
    expect(hasPostingObjects({ obj: {} })).toBe(false);
    expect(hasPostingObjects({})).toBe(false);
    expect(hasPostingObjects({ obj: { included: "nope" } })).toBe(false);
  });
});
