import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubBrowser } from "../test/mocks/browser.js";
import {
  componentKeyCardHtml,
  jobCardHtml,
  renderFixture,
  resultsListHtml,
} from "../test/fixtures/jobCards.js";
import { FEED_URL, SEARCH_RESULTS_URL } from "../test/fixtures/urls.js";

const loadManager = () => import("./jobCardManager.js");

describe("jobCardManager", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.happyDOM.setURL(SEARCH_RESULTS_URL);
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("tags a card with a cached detected language", async () => {
    stubBrowser({ selectedLanguages: ["de"], detectedLanguages: { 12345678: "de" } });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { processAllCards } = await loadManager();
    await processAllCards("test");

    const item = document.querySelector("li");
    const title = document.querySelector("._4da622bc");
    expect(item.getAttribute("data-job-lang")).toBe("de");
    expect(title.getAttribute("data-lang-tagged")).toBe("de");
    expect(title.querySelector(".linkedin-lang-tag").textContent).toBe("DE · ");
    expect(item.hasAttribute("data-linkedin-filter-hidden")).toBe(false);
  });

  it("hides cards whose language is not selected and restores them afterwards", async () => {
    stubBrowser({ selectedLanguages: ["en"], detectedLanguages: { 12345678: "de" } });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { langsSelected, processAllCards } = await loadManager();
    await processAllCards("test");

    const item = document.querySelector("li");
    expect(item.getAttribute("data-linkedin-filter-hidden")).toBe("true");
    expect(item.style.display).toBe("none");

    langsSelected.splice(0, langsSelected.length, "de");
    await processAllCards("test");

    expect(item.hasAttribute("data-linkedin-filter-hidden")).toBe(false);
    expect(item.style.display).toBe("");
  });

  it("tags only the real title, never metadata or status labels", async () => {
    stubBrowser({ selectedLanguages: [], detectedLanguages: { 12345678: "de" } });
    renderFixture(
      resultsListHtml(
        jobCardHtml({
          extra: `
            <span aria-hidden="true">Posted 2 hours ago</span>
            <span aria-hidden="true">Applied</span>
            <span class="job-card-list__title">Short</span>
          `,
        }),
      ),
    );

    const { processAllCards } = await loadManager();
    await processAllCards("test");

    const title = document.querySelector("._4da622bc");
    const metadata = Array.from(document.querySelectorAll("span[aria-hidden='true']"));
    const shortTitle = document.querySelector(".job-card-list__title");

    expect(title.getAttribute("data-lang-tagged")).toBe("de");
    expect(title.getAttribute("data-job-lang")).toBe("de");
    for (const el of metadata) {
      expect(el.hasAttribute("data-lang-tagged")).toBe(false);
      expect(el.hasAttribute("data-job-lang")).toBe(false);
    }
    expect(shortTitle.hasAttribute("data-lang-tagged")).toBe(false);
  });

  it("removes tags, language markers, and hiding when effects are cleared", async () => {
    stubBrowser({ selectedLanguages: ["en"], detectedLanguages: { 12345678: "de" } });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { processAllCards, clearCardEffects } = await loadManager();
    await processAllCards("test");

    const item = document.querySelector("li");
    const title = document.querySelector("._4da622bc");
    expect(item.getAttribute("data-linkedin-filter-hidden")).toBe("true");

    clearCardEffects();

    expect(document.querySelector(".linkedin-lang-tag")).toBeNull();
    expect(item.hasAttribute("data-job-lang")).toBe(false);
    expect(item.hasAttribute("data-linkedin-filter-hidden")).toBe(false);
    expect(item.hasAttribute("data-linkedin-filter-id")).toBe(false);
    expect(title.hasAttribute("data-lang-tagged")).toBe(false);
    expect(title.hasAttribute("data-job-lang")).toBe(false);
    expect(item.style.display).toBe("");
  });

  it("requests a description once and tags the card when it arrives", async () => {
    const { sendMessage } = stubBrowser({ selectedLanguages: [] });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { processAllCards, processBatchJob } = await loadManager();
    await processAllCards("test");

    const item = document.querySelector("li");
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({
      type: "fetchJobDescription",
      jobId: "12345678",
    });
    expect(item.hasAttribute("data-job-lang")).toBe(false);

    await processAllCards("test");
    expect(sendMessage).toHaveBeenCalledTimes(1);

    const descriptionText =
      '1:{"data":"We are looking for an experienced software engineer to join our team in Berlin."}';
    await processBatchJob({ jobId: "12345678", descriptionText });

    expect(item.getAttribute("data-job-lang")).toBe("de");
  });

  it("resolves job IDs from componentkey cards", async () => {
    stubBrowser({ selectedLanguages: [], detectedLanguages: { 23456789: "fr" } });
    renderFixture(resultsListHtml(componentKeyCardHtml()));

    const { processAllCards } = await loadManager();
    await processAllCards("test");

    const item = document.querySelector("li");
    expect(item.getAttribute("data-job-lang")).toBe("fr");
    expect(item.querySelector(".linkedin-lang-tag").textContent).toBe("FR · ");
  });

  it("does nothing outside the search-results route", async () => {
    window.happyDOM.setURL(FEED_URL);
    stubBrowser({ selectedLanguages: [], detectedLanguages: { 12345678: "de" } });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { processAllCards } = await loadManager();
    await processAllCards("test");

    const item = document.querySelector("li");
    expect(item.hasAttribute("data-job-lang")).toBe(false);
    expect(item.querySelector(".linkedin-lang-tag")).toBeNull();
  });
});
