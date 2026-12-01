import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jobCardHtml, renderFixture, resultsListHtml } from "../test/fixtures/jobCards.js";
import { FEED_URL, SEARCH_RESULTS_URL } from "../test/fixtures/urls.js";
import { RESULTS_CONTAINER_SELECTOR } from "./selectors.js";

vi.mock("./uiInjector.js", () => ({
  buttonAdder: vi.fn(async () => {}),
  teardownPageEffects: vi.fn(),
}));

vi.mock("./jobCardManager.js", () => ({
  cachedJobDescriptions: new Map(),
  processPosting: vi.fn(async () => {}),
  processAllCards: vi.fn(async () => {}),
}));

const SEARCH_URL = SEARCH_RESULTS_URL;

class FakeMutationObserver {
  static instances = [];

  constructor(callback) {
    this.callback = callback;
    this.target = null;
    FakeMutationObserver.instances.push(this);
  }

  observe(target) {
    this.target = target;
  }

  disconnect() {
    this.target = null;
  }

  trigger(addedNodes = []) {
    this.callback([{ addedNodes }]);
  }
}

const renderResults = () => {
  renderFixture(resultsListHtml(jobCardHtml()));
};

const loadListener = async () => {
  const { initDomListeners } = await import("./domListener.js");
  initDomListeners();
  return FakeMutationObserver.instances;
};

describe("domListener route transitions", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    FakeMutationObserver.instances = [];
    vi.stubGlobal("MutationObserver", FakeMutationObserver);
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.happyDOM.setURL(SEARCH_URL);
    renderResults();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("tears down page effects when leaving the search-results route", async () => {
    const [routeObserver, resultsObserver] = await loadListener();
    const { teardownPageEffects } = await import("./uiInjector.js");

    window.happyDOM.setURL(FEED_URL);
    routeObserver.trigger();

    expect(teardownPageEffects).toHaveBeenCalled();
    expect(resultsObserver.target).toBeNull();
  });

  it("adds the filter pill when entering the search-results route", async () => {
    window.happyDOM.setURL(FEED_URL);
    const [routeObserver] = await loadListener();
    const { buttonAdder } = await import("./uiInjector.js");

    expect(FakeMutationObserver.instances).toHaveLength(1);

    window.happyDOM.setURL(SEARCH_URL);
    routeObserver.trigger();

    expect(buttonAdder).toHaveBeenCalled();
  });

  it("rescans and reapplies cached postings when the result set changes", async () => {
    const [routeObserver] = await loadListener();
    const { cachedJobDescriptions, processAllCards, processPosting } =
      await import("./jobCardManager.js");
    const posting = {
      entityUrn: "urn:li:fsd_jobPosting:12345678",
      description: "Senior engineer role",
    };
    cachedJobDescriptions.set("12345678", posting);

    window.happyDOM.setURL("https://www.linkedin.com/jobs/search-results/?keywords=designer");
    routeObserver.trigger();

    expect(processAllCards).toHaveBeenCalledWith("route-change");
    expect(processPosting).toHaveBeenCalledWith(posting);
  });

  it("does not rescan when only the selected job changes", async () => {
    const [routeObserver] = await loadListener();
    const { processAllCards } = await import("./jobCardManager.js");

    window.happyDOM.setURL(`${SEARCH_URL}&currentJobId=12345678&position=1`);
    routeObserver.trigger();

    expect(processAllCards).not.toHaveBeenCalled();
  });

  it("attaches the results observer when the results container appears", async () => {
    document.body.innerHTML = "";
    const [routeObserver] = await loadListener();

    expect(FakeMutationObserver.instances).toHaveLength(1);

    renderResults();
    routeObserver.trigger();

    const resultsObserver = FakeMutationObserver.instances[1];
    expect(resultsObserver.target).toBe(document.querySelector(RESULTS_CONTAINER_SELECTOR));

    const { processAllCards } = await import("./jobCardManager.js");
    await new Promise((resolve) => setTimeout(resolve, 450));

    expect(processAllCards).toHaveBeenCalledWith("mutation");
  });

  it("reattaches the results observer after the results container is replaced", async () => {
    const [routeObserver, resultsObserver] = await loadListener();
    const oldTarget = document.querySelector(RESULTS_CONTAINER_SELECTOR);

    renderResults();
    const newTarget = document.querySelector(RESULTS_CONTAINER_SELECTOR);

    expect(newTarget).not.toBe(oldTarget);
    expect(oldTarget.isConnected).toBe(false);

    routeObserver.trigger();

    expect(resultsObserver.target).toBe(newTarget);

    const { processAllCards } = await import("./jobCardManager.js");
    resultsObserver.trigger([document.createElement("li")]);
    await new Promise((resolve) => setTimeout(resolve, 450));

    expect(processAllCards).toHaveBeenCalledWith("mutation");
  });

  it("rescanning is debounced after results are added", async () => {
    const [, resultsObserver] = await loadListener();
    const { processAllCards } = await import("./jobCardManager.js");

    resultsObserver.trigger([document.createElement("li")]);
    await new Promise((resolve) => setTimeout(resolve, 450));

    expect(processAllCards).toHaveBeenCalledTimes(1);
    expect(processAllCards).toHaveBeenCalledWith("mutation");
  });

  it("suppresses rescans right after a card click", async () => {
    const [, resultsObserver] = await loadListener();
    const { processAllCards } = await import("./jobCardManager.js");

    document.querySelector("li").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    resultsObserver.trigger([document.createElement("li")]);
    await new Promise((resolve) => setTimeout(resolve, 600));

    expect(processAllCards).not.toHaveBeenCalled();
  });
});
