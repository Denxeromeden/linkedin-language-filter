import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FEED_URL, SEARCH_RESULTS_URL } from "../test/fixtures/urls.js";

const jobUtilsState = vi.hoisted(() => ({ failExtraction: false }));

vi.mock("./jobUtils.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    extractJobIds: (...args) => {
      if (jobUtilsState.failExtraction) throw new Error("boom");
      return actual.extractJobIds(...args);
    },
  };
});

const JOB_ID = "12345678";
const OTHER_JOB_ID = "87654321";
const LONG_TEXT = "x".repeat(201);
const REFERER = "https://www.linkedin.com/jobs/search-results/";

const createFilter = () => ({
  ondata: null,
  onstop: null,
  write: vi.fn(),
  disconnect: vi.fn(),
});

const createBackgroundBrowser = () => {
  const listeners = {};
  const filters = [];
  const browser = {
    runtime: {
      id: "test-extension",
      onMessage: {
        addListener: vi.fn((listener) => {
          listeners.message = listener;
        }),
      },
    },
    tabs: { sendMessage: vi.fn(async () => {}) },
    cookies: { get: vi.fn(async () => null) },
    webRequest: {
      onBeforeSendHeaders: {
        addListener: vi.fn((listener) => {
          listeners.beforeSendHeaders = listener;
        }),
      },
      onHeadersReceived: {
        addListener: vi.fn((listener) => {
          listeners.headersReceived = listener;
        }),
      },
      onBeforeRequest: {
        addListener: vi.fn((listener) => {
          listeners.beforeRequest = listener;
        }),
      },
      filterResponseData: vi.fn(() => {
        const filter = createFilter();
        filters.push(filter);
        return filter;
      }),
    },
  };

  return { browser, listeners, filters };
};

const jsonResponse = (text, { ok = true, status = 200 } = {}) => ({
  ok,
  status,
  text: vi.fn(async () => text),
});

const emitFilter = (filter, chunks) => {
  const encoder = new TextEncoder();
  for (const chunk of chunks) {
    filter.ondata({ data: encoder.encode(chunk) });
  }
  filter.onstop();
};

const decodeWritten = (filter) => {
  const decoder = new TextDecoder();
  return filter.write.mock.calls.map(([chunk]) => decoder.decode(chunk, { stream: true })).join("");
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("background", () => {
  let browser;
  let listeners;
  let filters;
  let fetchMock;
  let consoleError;

  beforeEach(async () => {
    vi.resetModules();
    ({ browser, listeners, filters } = createBackgroundBrowser());
    fetchMock = vi.fn();
    vi.stubGlobal("browser", browser);
    vi.stubGlobal("fetch", fetchMock);
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await import("./background.js");
  });

  afterEach(() => {
    jobUtilsState.failExtraction = false;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const interceptSearch = (payload, { url = SEARCH_RESULTS_URL, tabId = 7 } = {}) => {
    listeners.headersReceived({ requestId: "search-1", tabId, url });
    const filter = filters.at(-1);
    emitFilter(filter, Array.isArray(payload) ? payload : [payload]);
    return filter;
  };

  it("adds a Referer header only when one is missing", () => {
    const withHeaders = listeners.beforeSendHeaders({
      requestHeaders: [{ name: "Accept", value: "*/*" }],
    });
    expect(withHeaders.requestHeaders).toEqual([
      { name: "Accept", value: "*/*" },
      { name: "Referer", value: REFERER },
    ]);

    const existing = listeners.beforeSendHeaders({
      requestHeaders: [{ name: "referer", value: "https://example.com/" }],
    });
    expect(existing.requestHeaders).toHaveLength(1);
    expect(existing.requestHeaders[0].name).toBe("referer");

    const noHeaders = listeners.beforeSendHeaders({});
    expect(noHeaders.requestHeaders).toEqual([{ name: "Referer", value: REFERER }]);
  });

  it("streams search responses, extracts job IDs, and fetches descriptions", async () => {
    browser.cookies.get.mockResolvedValue({ value: '"csrf-token"' });
    fetchMock.mockResolvedValue(jsonResponse(LONG_TEXT));

    const filter = interceptSearch(['{"jobId":"1234', '5678"}']);

    expect(decodeWritten(filter)).toBe('{"jobId":"12345678"}');
    expect(filter.disconnect).toHaveBeenCalledOnce();
    expect(browser.tabs.sendMessage).toHaveBeenCalledWith(7, {
      type: "searchJobIds",
      jobIds: [JOB_ID],
    });

    await vi.waitFor(() => {
      expect(browser.tabs.sendMessage).toHaveBeenCalledWith(7, {
        type: "batchJob",
        jobId: JOB_ID,
        descriptionText: LONG_TEXT,
      });
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain("/flagship-web/rsc-action/actions/component");
    expect(options).toMatchObject({
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/plain, */*",
        "csrf-token": "csrf-token",
        "x-li-csrf-token": "csrf-token",
        "X-Requested-With": "XMLHttpRequest",
      },
    });
    expect(JSON.parse(options.body).clientArguments.payload.jobId).toBe(JOB_ID);
  });

  it("skips interception for selected-job URL variants", () => {
    expect(
      listeners.headersReceived({
        requestId: "search-1",
        tabId: 7,
        url: `${SEARCH_RESULTS_URL}&currentJobId=${JOB_ID}`,
      }),
    ).toEqual({});
    expect(
      listeners.headersReceived({
        requestId: "search-2",
        tabId: 7,
        url: "https://www.linkedin.com/jobs/search-results/?jobCard=1",
      }),
    ).toEqual({});
    expect(browser.webRequest.filterResponseData).not.toHaveBeenCalled();
  });

  it("passes through search responses without job IDs", () => {
    const filter = interceptSearch("nothing useful");

    expect(decodeWritten(filter)).toBe("nothing useful");
    expect(browser.tabs.sendMessage).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("caches short RSC responses without sending or refetching them", async () => {
    fetchMock.mockResolvedValue(jsonResponse("short"));

    interceptSearch(JSON.stringify({ jobId: JOB_ID }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    await flush();

    listeners.message(
      { type: "fetchJobDescription", jobId: JOB_ID },
      { id: "test-extension", tab: { id: 5, url: SEARCH_RESULTS_URL } },
    );
    await flush();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(browser.tabs.sendMessage).not.toHaveBeenCalledWith(
      5,
      expect.objectContaining({ type: "batchJob" }),
    );
  });

  it("does not refetch descriptions that already succeeded", async () => {
    fetchMock.mockResolvedValue(jsonResponse(LONG_TEXT));

    interceptSearch(JSON.stringify({ jobId: JOB_ID }));
    await vi.waitFor(() => {
      expect(browser.tabs.sendMessage).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ type: "batchJob" }),
      );
    });

    interceptSearch(JSON.stringify({ jobId: JOB_ID }));
    await flush();

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("re-sends a cached description when the content script asks later", async () => {
    fetchMock.mockResolvedValue(jsonResponse(LONG_TEXT));

    interceptSearch(JSON.stringify({ jobId: JOB_ID }));
    await vi.waitFor(() => {
      expect(browser.tabs.sendMessage).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ type: "batchJob", jobId: JOB_ID }),
      );
    });

    listeners.message(
      { type: "fetchJobDescription", jobId: JOB_ID },
      { id: "test-extension", tab: { id: 5, url: SEARCH_RESULTS_URL } },
    );

    await vi.waitFor(() => {
      expect(browser.tabs.sendMessage).toHaveBeenCalledWith(5, {
        type: "batchJob",
        jobId: JOB_ID,
        descriptionText: LONG_TEXT,
      });
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("answers a request that arrives while the fetch is in flight", async () => {
    let resolveFetch;
    fetchMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = () => resolve(jsonResponse(LONG_TEXT));
        }),
    );

    listeners.message(
      { type: "fetchJobDescription", jobId: JOB_ID },
      { id: "test-extension", tab: { id: 5, url: SEARCH_RESULTS_URL } },
    );
    listeners.message(
      { type: "fetchJobDescription", jobId: JOB_ID },
      { id: "test-extension", tab: { id: 6, url: SEARCH_RESULTS_URL } },
    );

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    resolveFetch();

    await vi.waitFor(() => {
      expect(browser.tabs.sendMessage).toHaveBeenCalledWith(
        5,
        expect.objectContaining({ type: "batchJob" }),
      );
      expect(browser.tabs.sendMessage).toHaveBeenCalledWith(
        6,
        expect.objectContaining({ type: "batchJob" }),
      );
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("skips failed RSC responses", async () => {
    fetchMock.mockResolvedValue(jsonResponse("", { ok: false, status: 500 }));

    interceptSearch(JSON.stringify({ jobId: JOB_ID }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    await flush();

    expect(browser.tabs.sendMessage).not.toHaveBeenCalledWith(
      7,
      expect.objectContaining({ type: "batchJob" }),
    );
  });

  it("retries a failed RSC response on a later request", async () => {
    fetchMock.mockResolvedValue(jsonResponse("", { ok: false, status: 500 }));

    interceptSearch(JSON.stringify({ jobId: JOB_ID }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    await flush();

    listeners.message(
      { type: "fetchJobDescription", jobId: JOB_ID },
      { id: "test-extension", tab: { id: 5, url: SEARCH_RESULTS_URL } },
    );
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("logs network failures and skips the description", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));

    interceptSearch(JSON.stringify({ jobId: JOB_ID }));
    await vi.waitFor(() => {
      expect(consoleError).toHaveBeenCalledWith(
        "RSC fetch failed for job",
        JOB_ID,
        expect.any(Error),
      );
    });
    await flush();

    expect(browser.tabs.sendMessage).not.toHaveBeenCalledWith(
      7,
      expect.objectContaining({ type: "batchJob" }),
    );
  });

  it("continues with an empty CSRF token when the cookie lookup fails", async () => {
    browser.cookies.get.mockRejectedValue(new Error("denied"));
    fetchMock.mockResolvedValue(jsonResponse(LONG_TEXT));

    interceptSearch(JSON.stringify({ jobId: JOB_ID }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

    expect(consoleError).toHaveBeenCalledWith("Failed to get JSESSIONID cookie:", "denied");
    expect(fetchMock.mock.calls[0][1].headers["csrf-token"]).toBe("");
  });

  it("scans GraphQL search responses and forwards only the job IDs", async () => {
    fetchMock.mockResolvedValue(jsonResponse(LONG_TEXT));
    listeners.beforeRequest({
      requestId: "graphql-1",
      tabId: 9,
      url: "https://www.linkedin.com/voyager/api/graphql?query=abc",
      documentUrl: SEARCH_RESULTS_URL,
    });
    const filter = filters.at(-1);
    const payload = JSON.stringify({ data: { jobPosting: JOB_ID } });

    emitFilter(filter, [payload]);

    expect(decodeWritten(filter)).toBe(payload);
    expect(browser.tabs.sendMessage).toHaveBeenCalledWith(9, {
      type: "searchJobIds",
      jobIds: [JOB_ID],
    });
    expect(browser.tabs.sendMessage).toHaveBeenCalledWith(9, {
      type: "graphqlSearch",
      jobIds: [JOB_ID],
    });
    await vi.waitFor(() => {
      expect(browser.tabs.sendMessage).toHaveBeenCalledWith(
        9,
        expect.objectContaining({ type: "batchJob" }),
      );
    });
  });

  it("passes GraphQL responses without job IDs through and sends nothing", () => {
    listeners.beforeRequest({
      requestId: "graphql-1",
      tabId: 9,
      url: "https://www.linkedin.com/voyager/api/graphql?query=abc",
      documentUrl: SEARCH_RESULTS_URL,
    });
    const filter = filters.at(-1);
    const payload = JSON.stringify({ data: {} });

    emitFilter(filter, [payload]);

    expect(decodeWritten(filter)).toBe(payload);
    expect(browser.tabs.sendMessage).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes through malformed GraphQL responses", () => {
    listeners.beforeRequest({
      requestId: "graphql-1",
      tabId: 9,
      url: "https://www.linkedin.com/voyager/api/graphql?query=abc",
      documentUrl: SEARCH_RESULTS_URL,
    });
    const filter = filters.at(-1);

    emitFilter(filter, ["not json"]);

    expect(decodeWritten(filter)).toBe("not json");
    expect(browser.tabs.sendMessage).not.toHaveBeenCalledWith(
      9,
      expect.objectContaining({ type: "graphqlSearch" }),
    );
  });

  it("writes each chunk through immediately and finds IDs split across chunks", async () => {
    fetchMock.mockResolvedValue(jsonResponse(LONG_TEXT));
    const filter = interceptSearch("");
    filter.write.mockClear();
    browser.tabs.sendMessage.mockClear();

    listeners.headersReceived({
      requestId: "search-split",
      tabId: 7,
      url: SEARCH_RESULTS_URL,
    });
    const split = filters.at(-1);
    const encoder = new TextEncoder();
    split.ondata({ data: encoder.encode('{"jobId":"1234') });
    expect(split.write).toHaveBeenCalledTimes(1);
    split.ondata({ data: encoder.encode('5678"}') });
    expect(split.write).toHaveBeenCalledTimes(2);
    split.onstop();

    expect(decodeWritten(split)).toBe('{"jobId":"12345678"}');
    expect(split.disconnect).toHaveBeenCalledOnce();
    expect(browser.tabs.sendMessage).toHaveBeenCalledWith(7, {
      type: "searchJobIds",
      jobIds: [JOB_ID],
    });
  });

  it("still passes oversized responses through but skips scanning them", () => {
    listeners.headersReceived({
      requestId: "search-big",
      tabId: 7,
      url: SEARCH_RESULTS_URL,
    });
    const filter = filters.at(-1);
    const chunk = new TextEncoder().encode(`{"jobId":"${JOB_ID}"}`.padEnd(9 * 1024 * 1024, " "));
    filter.ondata({ data: chunk });
    filter.onstop();

    expect(filter.write).toHaveBeenCalledTimes(1);
    expect(filter.disconnect).toHaveBeenCalledOnce();
    expect(browser.tabs.sendMessage).not.toHaveBeenCalled();
  });

  it("disconnects the response when the intercepted request errors", () => {
    listeners.headersReceived({
      requestId: "search-error",
      tabId: 7,
      url: SEARCH_RESULTS_URL,
    });
    const filter = filters.at(-1);

    filter.onerror();

    expect(filter.disconnect).toHaveBeenCalledOnce();
  });

  it("ignores errors when the response is already disconnected", () => {
    listeners.headersReceived({
      requestId: "search-error",
      tabId: 7,
      url: SEARCH_RESULTS_URL,
    });
    const filter = filters.at(-1);
    filter.disconnect.mockImplementationOnce(() => {
      throw new Error("already disconnected");
    });

    expect(() => filter.onerror()).not.toThrow();
  });

  it("logs and continues when processing an intercepted response fails", () => {
    jobUtilsState.failExtraction = true;
    listeners.headersReceived({
      requestId: "search-broken",
      tabId: 7,
      url: SEARCH_RESULTS_URL,
    });
    const filter = filters.at(-1);
    filter.ondata({
      data: new TextEncoder().encode(JSON.stringify({ jobId: JOB_ID })),
    });

    expect(() => filter.onstop()).not.toThrow();

    expect(filter.disconnect).toHaveBeenCalledOnce();
    expect(consoleError).toHaveBeenCalledWith(
      "Could not process intercepted response",
      expect.any(Error),
    );
  });

  it("ignores GraphQL requests outside the search page or for a selected job", () => {
    expect(
      listeners.beforeRequest({
        requestId: "graphql-1",
        tabId: 9,
        url: "https://www.linkedin.com/voyager/api/graphql?query=abc",
        documentUrl: FEED_URL,
      }),
    ).toEqual({});
    expect(
      listeners.beforeRequest({
        requestId: "graphql-2",
        tabId: 9,
        url: "https://www.linkedin.com/voyager/api/graphql?jobCard=1",
        documentUrl: SEARCH_RESULTS_URL,
      }),
    ).toEqual({});
    expect(browser.webRequest.filterResponseData).not.toHaveBeenCalled();
  });

  it("fetches descriptions only for valid content-script messages", async () => {
    fetchMock.mockResolvedValue(jsonResponse(LONG_TEXT));

    listeners.message(
      { type: "fetchJobDescription", jobId: JOB_ID },
      { id: "test-extension", tab: { id: 5, url: SEARCH_RESULTS_URL } },
    );
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

    listeners.message(
      { type: "fetchJobDescription", jobId: "123" },
      { id: "test-extension", tab: { id: 5, url: SEARCH_RESULTS_URL } },
    );
    listeners.message(
      { type: "fetchJobDescription", jobId: OTHER_JOB_ID },
      { id: "another-extension", tab: { id: 5, url: SEARCH_RESULTS_URL } },
    );
    listeners.message(
      { type: "fetchJobDescription", jobId: OTHER_JOB_ID },
      { id: "test-extension", tab: { id: 5, url: FEED_URL } },
    );
    listeners.message(
      { type: "fetchJobDescription", jobId: OTHER_JOB_ID },
      { id: "test-extension" },
    );
    await flush();

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("ignores expected tab messaging failures and reports unexpected ones", async () => {
    fetchMock.mockResolvedValue(jsonResponse(LONG_TEXT));
    browser.tabs.sendMessage.mockRejectedValueOnce(
      new Error("Could not establish connection. Receiving end does not exist."),
    );

    interceptSearch(JSON.stringify({ jobId: JOB_ID }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    await flush();

    expect(consoleError).not.toHaveBeenCalledWith(
      "Could not send message to tab",
      expect.anything(),
      expect.anything(),
    );

    browser.tabs.sendMessage.mockRejectedValueOnce(new Error("boom"));
    interceptSearch(JSON.stringify({ jobId: OTHER_JOB_ID }));
    await vi.waitFor(() => {
      expect(consoleError).toHaveBeenCalledWith(
        "Could not send message to tab",
        7,
        expect.any(Error),
      );
    });
  });
});
