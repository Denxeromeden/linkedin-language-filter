import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLanguageName } from "./languageCodes.js";
import { stubBrowser } from "../test/mocks/browser.js";
import { jobCardHtml, renderFixture, searchResultsPageHtml } from "../test/fixtures/jobCards.js";
import { FEED_URL, SEARCH_RESULTS_URL } from "../test/fixtures/urls.js";

describe("uiInjector", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.happyDOM.setURL(SEARCH_RESULTS_URL);
    renderFixture(searchResultsPageHtml(jobCardHtml()));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("injects the filter pill with an option per detected language", async () => {
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    const { buttonAdder, teardownPageEffects } = await import("./uiInjector.js");

    await buttonAdder();

    const pill = document.querySelector("#searchFilter_lang");
    expect(pill).not.toBeNull();
    expect(document.querySelector("#linkedin-lang-filter-root")).not.toBeNull();
    expect(pill.getAttribute("aria-expanded")).toBe("false");

    const checkbox = document.querySelector("input[name='lang-filter-value'][value='de']");
    expect(checkbox).not.toBeNull();
    expect(checkbox.checked).toBe(false);
    expect(document.querySelector("label[for='lang-de']").textContent).toBe(getLanguageName("de"));

    teardownPageEffects();

    expect(document.querySelector("#searchFilter_lang")).toBeNull();
    expect(document.querySelector("#linkedin-lang-filter-root")).toBeNull();
  });

  it("applies a selected language and saves it", async () => {
    const { storage } = stubBrowser({
      selectedLanguages: ["en"],
      detectedLanguages: { 12345678: "de" },
    });
    const { buttonAdder, teardownPageEffects } = await import("./uiInjector.js");

    await buttonAdder();

    const item = document.querySelector(".scaffold-layout__list li");
    await vi.waitFor(() => {
      expect(item.getAttribute("data-linkedin-filter-hidden")).toBe("true");
    });

    const checkbox = document.querySelector("input[name='lang-filter-value'][value='de']");
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event("change", { bubbles: true }));

    await vi.waitFor(() => {
      expect(item.hasAttribute("data-linkedin-filter-hidden")).toBe(false);
    });
    expect(storage.set).toHaveBeenCalledWith({ selectedLanguages: ["en", "de"] });

    teardownPageEffects();
    expect(document.querySelector(".linkedin-lang-tag")).toBeNull();
  });

  it("does not inject the pill outside the search-results route", async () => {
    window.happyDOM.setURL(FEED_URL);
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    const { buttonAdder } = await import("./uiInjector.js");

    await buttonAdder();

    expect(document.querySelector("#searchFilter_lang")).toBeNull();
  });
});
