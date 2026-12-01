import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLanguageName } from "./languageCodes.js";
import { stubBrowser } from "../test/mocks/browser.js";
import {
  jobCardHtml,
  renderFixture,
  resultsListHtml,
  searchResultsPageHtml,
} from "../test/fixtures/jobCards.js";
import { FEED_URL, SEARCH_RESULTS_URL } from "../test/fixtures/urls.js";

describe("uiInjector", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.happyDOM.setURL(SEARCH_RESULTS_URL);
    renderFixture(searchResultsPageHtml(jobCardHtml()));
  });

  afterEach(() => {
    vi.useRealTimers();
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

  it.each([
    [
      "a list",
      `<div id="JobsSearchFilters"><ul><li><button>Learn more</button></li></ul></div>`,
      "ul",
    ],
    [
      "the bar itself",
      `<div id="JobsSearchFilters"><button>Learn more</button></div>`,
      "#JobsSearchFilters",
    ],
  ])("injects into %s when the radiogroup is missing", async (_name, filterBar, target) => {
    renderFixture(`${filterBar}${resultsListHtml(jobCardHtml())}`);
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    const { buttonAdder, teardownPageEffects } = await import("./uiInjector.js");

    await buttonAdder();

    const root = document.querySelector("#linkedin-lang-filter-root");
    expect(root).not.toBeNull();
    expect(root.parentElement.matches(target)).toBe(true);
    teardownPageEffects();
  });

  it("shows an empty state when no languages are detected", async () => {
    stubBrowser();
    const { buttonAdder, teardownPageEffects } = await import("./uiInjector.js");

    await buttonAdder();

    const options = document.querySelector("#lang-options-container");
    expect(options.textContent).toContain("No languages detected yet");
    teardownPageEffects();
  });

  it("ignores change events that do not come from a language checkbox", async () => {
    const { storage } = stubBrowser({ detectedLanguages: { 12345678: "de" } });
    const { buttonAdder, teardownPageEffects } = await import("./uiInjector.js");
    await buttonAdder();

    const options = document.querySelector("#lang-options-container");
    const other = document.createElement("div");
    options.appendChild(other);
    other.dispatchEvent(new Event("change", { bubbles: true }));

    expect(storage.set).not.toHaveBeenCalled();
    teardownPageEffects();
  });

  it("deselects a language and saves the remaining selection", async () => {
    const { storage } = stubBrowser({
      selectedLanguages: ["en", "de"],
      detectedLanguages: { 12345678: "de" },
    });
    const { buttonAdder, teardownPageEffects } = await import("./uiInjector.js");
    await buttonAdder();

    const item = document.querySelector(".scaffold-layout__list li");
    const checkbox = document.querySelector("input[name='lang-filter-value'][value='de']");
    expect(checkbox.checked).toBe(true);
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event("change", { bubbles: true }));

    await vi.waitFor(() => {
      expect(item.getAttribute("data-linkedin-filter-hidden")).toBe("true");
    });
    expect(storage.set).toHaveBeenLastCalledWith({ selectedLanguages: ["en"] });
    teardownPageEffects();
  });

  it("toggles the dropdown and closes it from its buttons and outside clicks", async () => {
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    const { buttonAdder, teardownPageEffects } = await import("./uiInjector.js");
    await buttonAdder();

    const pill = document.querySelector("#searchFilter_lang");
    const dropdown = document.querySelector("#lang-dropdown-panel");
    expect(dropdown.style.display).toBe("none");

    pill.click();
    expect(dropdown.style.display).toBe("block");
    expect(pill.getAttribute("aria-expanded")).toBe("true");

    pill.click();
    expect(dropdown.style.display).toBe("none");
    expect(pill.getAttribute("aria-expanded")).toBe("false");

    pill.click();
    document.querySelector("#lang_show").click();
    expect(dropdown.style.display).toBe("none");

    pill.click();
    document.querySelector("#lang_cancel").click();
    expect(dropdown.style.display).toBe("none");

    pill.click();
    document.body.click();
    expect(dropdown.style.display).toBe("none");
    teardownPageEffects();
  });

  it("inserts the pill before the Learn more wrapper", async () => {
    renderFixture(`
      <div id="JobsSearchFilters">
        <div role="radiogroup">
          <div class="e7a47a56"><button type="button">Learn more</button></div>
        </div>
      </div>
      ${resultsListHtml(jobCardHtml())}
    `);
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    const { buttonAdder, teardownPageEffects } = await import("./uiInjector.js");

    await buttonAdder();

    const root = document.querySelector("#linkedin-lang-filter-root");
    expect(root.nextElementSibling.classList.contains("e7a47a56")).toBe(true);
    teardownPageEffects();
  });

  it("retries when the filter bar is missing", async () => {
    vi.useFakeTimers();
    renderFixture(resultsListHtml(jobCardHtml()));
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    const { buttonAdder, teardownPageEffects } = await import("./uiInjector.js");

    await buttonAdder();
    expect(document.querySelector("#searchFilter_lang")).toBeNull();

    renderFixture(searchResultsPageHtml(jobCardHtml()));
    await vi.advanceTimersByTimeAsync(500);

    expect(document.querySelector("#searchFilter_lang")).not.toBeNull();
    teardownPageEffects();
  });

  it("retries when the filter bar is inside the global navigation", async () => {
    vi.useFakeTimers();
    renderFixture(`
      <header id="global-nav">
        <div id="JobsSearchFilters"><div role="radiogroup"></div></div>
      </header>
      ${resultsListHtml(jobCardHtml())}
    `);
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    const { buttonAdder, teardownPageEffects } = await import("./uiInjector.js");

    await buttonAdder();
    expect(document.querySelector("#searchFilter_lang")).toBeNull();

    renderFixture(searchResultsPageHtml(jobCardHtml()));
    await vi.advanceTimersByTimeAsync(500);

    expect(document.querySelector("#searchFilter_lang")).not.toBeNull();
    teardownPageEffects();
  });

  it("does not add a second pill when one already exists", async () => {
    renderFixture(`<div id="searchFilter_lang"></div>${searchResultsPageHtml(jobCardHtml())}`);
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    const { buttonAdder } = await import("./uiInjector.js");

    await buttonAdder();

    expect(document.querySelectorAll("#searchFilter_lang")).toHaveLength(1);
    expect(document.querySelector("#linkedin-lang-filter-root")).toBeNull();
  });

  it("handles concurrent injection attempts", async () => {
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    const { buttonAdder, teardownPageEffects } = await import("./uiInjector.js");

    await Promise.all([buttonAdder(), buttonAdder()]);

    expect(document.querySelectorAll("#linkedin-lang-filter-root")).toHaveLength(1);
    expect(document.querySelectorAll("#searchFilter_lang")).toHaveLength(1);
    teardownPageEffects();
  });

  it("stops the watchdog during teardown", async () => {
    vi.useFakeTimers();
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    const { buttonAdder, teardownPageEffects } = await import("./uiInjector.js");
    await buttonAdder();

    teardownPageEffects();
    await vi.advanceTimersByTimeAsync(2000);

    expect(document.querySelector("#searchFilter_lang")).toBeNull();
  });

  it("logs injection failures", async () => {
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    const { buttonAdder } = await import("./uiInjector.js");
    vi.spyOn(document, "createElement").mockImplementationOnce(() => {
      throw new Error("DOM unavailable");
    });

    await buttonAdder();

    expect(console.error).toHaveBeenCalledWith(
      "[LinkedInFilter]",
      "Could not add the language filter:",
      expect.any(Error),
    );
    expect(document.querySelector("#linkedin-lang-filter-root")).toBeNull();
  });
});
