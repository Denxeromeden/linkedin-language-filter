import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jobCardHtml, renderFixture, searchResultsPageHtml } from "../test/fixtures/jobCards.js";
import { FEED_URL, SEARCH_RESULTS_URL } from "../test/fixtures/urls.js";
import { stubBrowser } from "../test/mocks/browser.js";

vi.mock("./domListener.js", () => ({
  initDomListeners: vi.fn(),
}));

vi.mock("./uiInjector.js", () => ({
  buttonAdder: vi.fn(),
}));

vi.mock("./jobCardManager.js", () => ({
  processDefault: vi.fn(),
  processPrefetch: vi.fn(),
  processBatchJob: vi.fn(),
  processSearchJobIds: vi.fn(),
  pushSearchJobIds: vi.fn(),
  processAllCards: vi.fn(),
}));

const pageWithPill = () =>
  `<div id="searchFilter_lang"></div>${searchResultsPageHtml(jobCardHtml())}`;

const loadMain = async () => {
  const browserMock = stubBrowser();
  await import("./main.js");

  const { initDomListeners } = await import("./domListener.js");
  const { buttonAdder } = await import("./uiInjector.js");
  const processors = await import("./jobCardManager.js");
  const listener = browserMock.browser.runtime.onMessage.addListener.mock.calls[0]?.[0];

  return {
    browserMock,
    listener,
    initDomListeners,
    buttonAdder,
    ...processors,
  };
};

const expectNoProcessing = (processors) => {
  for (const processor of [
    "processDefault",
    "processPrefetch",
    "processBatchJob",
    "processSearchJobIds",
    "pushSearchJobIds",
    "processAllCards",
  ]) {
    expect(processors[processor]).not.toHaveBeenCalled();
  }
};

describe("main bootstrap", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.happyDOM.setURL(SEARCH_RESULTS_URL);
    renderFixture(pageWithPill());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("initializes the DOM listeners and registers one message listener", async () => {
    const { browserMock, initDomListeners, listener } = await loadMain();

    expect(initDomListeners).toHaveBeenCalledTimes(1);
    expect(browserMock.browser.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
    expect(listener).toBeTypeOf("function");
  });

  it("adds the filter pill at startup when it is missing", async () => {
    renderFixture(searchResultsPageHtml(jobCardHtml()));

    const { buttonAdder } = await loadMain();

    expect(buttonAdder).toHaveBeenCalledTimes(1);
  });

  it("does not add a pill at startup when one already exists", async () => {
    const { buttonAdder } = await loadMain();

    expect(buttonAdder).not.toHaveBeenCalled();
  });

  it("does not add a pill at startup outside the search-results route", async () => {
    window.happyDOM.setURL(FEED_URL);

    const { buttonAdder } = await loadMain();

    expect(buttonAdder).not.toHaveBeenCalled();
  });

  it("ignores all messages outside the search-results route", async () => {
    const processors = await loadMain();
    window.happyDOM.setURL(FEED_URL);

    processors.listener({ type: "default", obj: { included: [] } });

    expectNoProcessing(processors);
    expect(processors.buttonAdder).not.toHaveBeenCalled();
  });

  it("ignores unknown messages and malformed payloads", async () => {
    const processors = await loadMain();
    const messages = [
      null,
      undefined,
      {},
      { type: "unknown" },
      { type: "batchJob", jobId: "bad", descriptionText: "description" },
      { type: "batchJob", jobId: "12345678", descriptionText: 42 },
      { type: "default", obj: null },
      { type: "prefetch", obj: { included: "not-an-array" } },
      { type: "searchJobIds", jobIds: "12345678" },
      { type: "graphqlSearch", obj: null },
    ];

    for (const message of messages) {
      processors.listener(message);
    }

    expectNoProcessing(processors);
    expect(processors.buttonAdder).not.toHaveBeenCalled();
  });

  it.each([
    ["default", { type: "default", obj: { included: [] } }, "processDefault"],
    ["prefetch", { type: "prefetch", obj: { included: [] } }, "processPrefetch"],
    [
      "batchJob",
      { type: "batchJob", jobId: "12345678", descriptionText: "description" },
      "processBatchJob",
    ],
    ["searchJobIds", { type: "searchJobIds", jobIds: ["12345678"] }, "processSearchJobIds"],
  ])("routes %s messages to the matching processor", async (_type, message, processor) => {
    const processors = await loadMain();

    processors.listener(message);

    expect(processors[processor]).toHaveBeenCalledWith(message);
  });

  it("adds the pill before dispatching a message if it disappeared", async () => {
    const processors = await loadMain();
    document.querySelector("#searchFilter_lang").remove();
    const message = { type: "default", obj: { included: [] } };

    processors.listener(message);

    expect(processors.buttonAdder).toHaveBeenCalledTimes(1);
    expect(processors.processDefault).toHaveBeenCalledWith(message);
  });

  it("extracts job IDs from GraphQL messages and processes cards", async () => {
    const processors = await loadMain();

    processors.listener({
      type: "graphqlSearch",
      obj: { data: "urn:li:fsd_jobPosting:12345678" },
    });

    expect(processors.pushSearchJobIds).toHaveBeenCalledWith(["12345678"]);
    expect(processors.processAllCards).toHaveBeenCalledWith("graphqlSearch");
  });

  it("does not process cards for GraphQL messages without job IDs", async () => {
    const processors = await loadMain();

    processors.listener({ type: "graphqlSearch", obj: { data: "no job IDs" } });

    expect(processors.pushSearchJobIds).not.toHaveBeenCalled();
    expect(processors.processAllCards).not.toHaveBeenCalled();
  });

  it("logs processor failures", async () => {
    const processors = await loadMain();
    const error = new Error("processor failed");
    processors.processDefault.mockRejectedValueOnce(error);

    processors.listener({ type: "default", obj: { included: [] } });

    await vi.waitFor(() => {
      expect(console.error).toHaveBeenCalledWith(
        "[LinkedInFilter]",
        "Could not process message:",
        error,
      );
    });
  });
});
