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

  it("logs a state load failure", async () => {
    const { storage } = stubBrowser();
    storage.get.mockRejectedValue(new Error("storage unavailable"));

    const { stateReady } = await loadManager();
    await stateReady;

    expect(console.error).toHaveBeenCalledWith(
      "[LinkedInFilter]",
      "Could not load saved language state:",
      expect.any(Error),
    );
  });

  it("reads detected languages from marked elements", async () => {
    stubBrowser();
    renderFixture('<li data-job-lang="de"></li><li data-job-lang=""></li>');

    const { getDetectedLanguages } = await loadManager();

    expect(getDetectedLanguages()).toEqual(["de"]);
  });

  it("resolves cards from URNs, links, and fallback attributes", async () => {
    stubBrowser({
      detectedLanguages: { 11111111: "de", 22222222: "fr", 33333333: "es" },
    });
    renderFixture(
      resultsListHtml(
        `<li class="jobs-search-results__list-item" data-entity-urn="urn:li:fsd_jobPosting:11111111">
          <div class="card-body"><span class="_4da622bc">URN role</span></div>
        </li>`,
        `<li class="jobs-search-results__list-item">
          <div class="card-body">
            <span class="_4da622bc">Link role</span>
            <a href="/jobs/view/22222222/">View</a>
          </div>
        </li>`,
        `<li class="jobs-search-results__list-item" data-custom-id="33333333">
          <div class="card-body"><span class="_4da622bc">Attribute role</span></div>
        </li>`,
      ),
    );

    const { processAllCards } = await loadManager();
    await processAllCards("test");

    const cardByTitle = (text) =>
      Array.from(document.querySelectorAll("li")).find((li) => li.textContent.includes(text));
    expect(cardByTitle("URN role").getAttribute("data-job-lang")).toBe("de");
    expect(cardByTitle("Link role").getAttribute("data-job-lang")).toBe("fr");
    expect(cardByTitle("Attribute role").getAttribute("data-job-lang")).toBe("es");
  });

  it("uses search job IDs to resolve cards before falling back", async () => {
    stubBrowser({
      detectedLanguages: {
        44444444: "de",
        55555555: "fr",
        66666666: "es",
        77777777: "it",
      },
    });
    renderFixture(
      resultsListHtml(
        `<li data-occludable-job-id="44444444">
          <div class="card-body"><span class="_4da622bc">Occ role</span></div>
        </li>`,
        `<li class="jobs-search-results__list-item" data-entity-urn="urn:li:fsd_jobPosting:55555555">
          <div class="card-body"><span class="_4da622bc">URN role</span></div>
        </li>`,
        `<li class="jobs-search-results__list-item">
          <div class="card-body">
            <span class="_4da622bc">Link role</span>
            <a href="/jobs/view/66666666/">View</a>
          </div>
        </li>`,
        `<li class="jobs-search-results__list-item" data-extra-id="77777777">
          <div class="card-body"><span class="_4da622bc">Attribute role</span></div>
        </li>`,
      ),
    );

    const { processSearchJobIds } = await loadManager();
    await processSearchJobIds({
      jobIds: ["44444444", "55555555", "66666666", "77777777", "not-an-id"],
    });

    const cardByTitle = (text) =>
      Array.from(document.querySelectorAll("li")).find((li) => li.textContent.includes(text));
    expect(cardByTitle("Occ role").getAttribute("data-job-lang")).toBe("de");
    expect(cardByTitle("URN role").getAttribute("data-job-lang")).toBe("fr");
    expect(cardByTitle("Link role").getAttribute("data-job-lang")).toBe("es");
    expect(cardByTitle("Attribute role").getAttribute("data-job-lang")).toBe("it");
  });

  it("updates an existing language tag instead of adding another", async () => {
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    renderFixture(
      resultsListHtml(
        jobCardHtml({
          title: '<span class="linkedin-lang-tag">OLD · </span>Senior Software Engineer',
        }),
      ),
    );

    const { processAllCards } = await loadManager();
    await processAllCards("test");

    const tags = document.querySelectorAll(".linkedin-lang-tag");
    expect(tags).toHaveLength(1);
    expect(tags[0].textContent).toBe("DE · ");
  });

  it("ignores overlong titles and long status labels", async () => {
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    renderFixture(
      resultsListHtml(
        jobCardHtml({
          extra: `
            <span aria-hidden="true">${"A".repeat(160)}</span>
            <span aria-hidden="true">Applied to this job just now ${"x".repeat(60)}</span>
          `,
        }),
      ),
    );

    const { processAllCards } = await loadManager();
    await processAllCards("test");

    const title = document.querySelector("._4da622bc");
    const extra = Array.from(document.querySelectorAll("span[aria-hidden='true']"));
    expect(title.getAttribute("data-lang-tagged")).toBe("de");
    for (const el of extra) {
      expect(el.hasAttribute("data-lang-tagged")).toBe(false);
    }
  });

  it("finds a fresh card after the cached element leaves the document", async () => {
    stubBrowser({ detectedLanguages: { 12345678: "de" } });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { processAllCards } = await loadManager();
    await processAllCards("test");
    document.querySelector("li").remove();

    renderFixture(resultsListHtml(jobCardHtml({ title: "Replacement role" })));
    await processAllCards("test");

    expect(document.querySelector("li").getAttribute("data-job-lang")).toBe("de");
  });

  it("uses the component-key fallback when applying a batch description", async () => {
    stubBrowser({ selectedLanguages: [] });
    renderFixture(resultsListHtml(componentKeyCardHtml()));

    const { processBatchJob } = await loadManager();
    await processBatchJob({ jobId: "23456789", description: "A".repeat(60) });

    const item = document.querySelector("li");
    expect(item.getAttribute("data-job-lang")).toBe("de");
  });

  it("clears the resolved card ID marker", async () => {
    stubBrowser({ selectedLanguages: [] });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { processBatchJob, clearCardEffects } = await loadManager();
    await processBatchJob({ jobId: "12345678", description: "A".repeat(60) });

    const item = document.querySelector("li");
    expect(item.hasAttribute("data-linkedin-filter-id")).toBe(true);

    clearCardEffects();
    expect(item.hasAttribute("data-linkedin-filter-id")).toBe(false);
  });

  it("ignores descriptions for cards inside excluded regions", async () => {
    stubBrowser({ selectedLanguages: [] });
    renderFixture(
      `<aside class="scaffold-layout__detail">
        <a href="/jobs/view/12345678/">View job</a>
      </aside>`,
    );

    const { processBatchJob } = await loadManager();
    await processBatchJob({ jobId: "12345678", description: "A".repeat(60) });

    expect(document.querySelector(".linkedin-lang-tag")).toBeNull();
  });

  it("rejects postings without metadata or a matching card", async () => {
    stubBrowser({ selectedLanguages: [] });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { processPosting } = await loadManager();

    await processPosting({});
    await processPosting({
      entityUrn: "urn:li:fsd_jobPosting:99999999",
      description: "A".repeat(60),
    });

    expect(document.querySelector("li").hasAttribute("data-job-lang")).toBe(false);
  });

  it("does not tag when detection returns no language", async () => {
    stubBrowser({
      selectedLanguages: [],
      detectLanguage: vi.fn(async () => null),
    });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { processPosting } = await loadManager();
    await processPosting({
      entityUrn: "urn:li:fsd_jobPosting:12345678",
      description: "A".repeat(60),
    });

    expect(document.querySelector("li").hasAttribute("data-job-lang")).toBe(false);
  });

  it("uses cached descriptions during a scan", async () => {
    stubBrowser({
      selectedLanguages: [],
      detectLanguage: vi.fn(async () => ({
        isReliable: true,
        languages: [{ language: "fr", percentage: 95 }],
      })),
    });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { cachedJobDescriptions, processAllCards } = await loadManager();
    cachedJobDescriptions.set("12345678", { description: "A".repeat(60) });
    await processAllCards("test");

    expect(document.querySelector("li").getAttribute("data-job-lang")).toBe("fr");
  });

  it("restores cards that have no resolvable job ID", async () => {
    stubBrowser({ selectedLanguages: ["en"] });
    renderFixture(
      resultsListHtml(`<li
        class="jobs-search-results__list-item"
        data-linkedin-filter-hidden="true"
        style="display: none"
      >
        <div class="card-body"><span class="_4da622bc">Unknown role</span></div>
      </li>`),
    );

    const { processAllCards } = await loadManager();
    await processAllCards("test");

    const item = document.querySelector("li");
    expect(item.hasAttribute("data-linkedin-filter-hidden")).toBe(false);
    expect(item.style.display).toBe("");
  });

  it("logs failures while processing cards", async () => {
    stubBrowser({ selectedLanguages: [] });
    renderFixture("");
    vi.spyOn(document.body, "querySelectorAll").mockImplementationOnce(() => {
      throw new Error("scan failed");
    });

    const { processAllCards } = await loadManager();
    await processAllCards("test");

    expect(console.error).toHaveBeenCalledWith(
      "[LinkedInFilter]",
      "Could not process job cards:",
      expect.any(Error),
    );
  });

  it("retries a description request after messaging fails", async () => {
    const { sendMessage } = stubBrowser({ selectedLanguages: [] });
    sendMessage.mockRejectedValueOnce(new Error("no receiver"));
    renderFixture(resultsListHtml(jobCardHtml()));

    const { processAllCards } = await loadManager();
    await processAllCards("test");
    await new Promise((resolve) => setTimeout(resolve, 0));
    await processAllCards("test");

    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it("re-requests a description after the timeout", async () => {
    const { sendMessage } = stubBrowser({ selectedLanguages: [] });
    renderFixture(resultsListHtml(jobCardHtml()));
    const now = vi.spyOn(Date, "now").mockReturnValue(1000);

    const { processAllCards } = await loadManager();
    await processAllCards("test");
    expect(sendMessage).toHaveBeenCalledTimes(1);

    now.mockReturnValue(11001);
    await processAllCards("test");
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it("stops requesting after the retry limit", async () => {
    const { sendMessage } = stubBrowser({ selectedLanguages: [] });
    renderFixture(resultsListHtml(jobCardHtml()));
    const now = vi.spyOn(Date, "now").mockReturnValue(1000);

    const { processAllCards } = await loadManager();
    await processAllCards("test");
    now.mockReturnValue(11001);
    await processAllCards("test");
    now.mockReturnValue(22002);
    await processAllCards("test");

    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it("stops requesting once a batch response arrives", async () => {
    const { sendMessage } = stubBrowser({ selectedLanguages: [] });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { processAllCards, processBatchJob } = await loadManager();
    await processAllCards("test");
    expect(sendMessage).toHaveBeenCalledTimes(1);

    await processBatchJob({ jobId: "12345678", descriptionText: "short" });
    await processAllCards("test");
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it("clears description request state with card effects", async () => {
    const { sendMessage } = stubBrowser({ selectedLanguages: [] });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { processAllCards, clearCardEffects } = await loadManager();
    await processAllCards("test");
    expect(sendMessage).toHaveBeenCalledTimes(1);

    clearCardEffects();
    await processAllCards("test");
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it("applies prefetch and default postings", async () => {
    stubBrowser({ selectedLanguages: [] });
    renderFixture(
      resultsListHtml(
        jobCardHtml({ jobId: "12345678", title: "Prefetch role" }),
        jobCardHtml({ jobId: "87654321", title: "Default role" }),
      ),
    );

    const { processPrefetch, processDefault } = await loadManager();
    await processPrefetch({
      obj: {
        included: [
          {
            $type: "com.linkedin.voyager.dash.jobs.JobPosting",
            entityUrn: "urn:li:fsd_jobPosting:12345678",
            description: { text: "A".repeat(60) },
          },
          { $type: "com.linkedin.voyager.dash.jobs.Other" },
        ],
      },
    });
    await processDefault({
      obj: {
        included: [
          {
            entityUrn: "urn:li:fsd_jobPosting:87654321",
            descriptionText: { text: "A".repeat(60) },
          },
        ],
      },
    });

    const cardByTitle = (text) =>
      Array.from(document.querySelectorAll("li")).find((li) => li.textContent.includes(text));
    expect(cardByTitle("Prefetch role").getAttribute("data-job-lang")).toBe("de");
    expect(cardByTitle("Default role").getAttribute("data-job-lang")).toBe("de");
  });

  it("ignores short and malformed messages", async () => {
    stubBrowser({ selectedLanguages: [] });
    renderFixture(resultsListHtml(jobCardHtml()));

    const { processBatchJob, processDefault, processPrefetch } = await loadManager();
    await processBatchJob({ jobId: "12345678", descriptionText: "" });
    await processPrefetch({ obj: { included: [null, {}] } });
    await processDefault({ obj: { included: [] } });

    expect(document.querySelector("li").hasAttribute("data-job-lang")).toBe(false);
  });

  it("does nothing when message processors run outside the search route", async () => {
    window.happyDOM.setURL(FEED_URL);
    const { sendMessage } = stubBrowser({ selectedLanguages: [] });
    renderFixture(resultsListHtml(jobCardHtml()));

    const {
      processBatchJob,
      processDefault,
      processPrefetch,
      processSearchJobIds,
      processPosting,
    } = await loadManager();
    await processBatchJob({ jobId: "12345678", description: "A".repeat(60) });
    await processPrefetch({ obj: { included: [] } });
    await processDefault({ obj: { included: [] } });
    await processSearchJobIds({ jobIds: ["12345678"] });
    await processPosting({ entityUrn: "urn:li:fsd_jobPosting:12345678" });

    expect(document.querySelector("li").hasAttribute("data-job-lang")).toBe(false);
    expect(sendMessage).not.toHaveBeenCalled();
  });
});
