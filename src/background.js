import { extractJobIds, isSearchResultsUrl, isValidJobId } from "./jobUtils.js";

// Injected by webpack. Production builds set this to false; use
// `npm run build:debug` when you need the diagnostic logs.
const DEBUG = typeof __DEBUG__ === "boolean" ? __DEBUG__ : false;

const debug = (...args) => {
  if (DEBUG) {
    // eslint-disable-next-line no-console
    console.log("[LinkedInFilterBg]", ...args);
  }
};

debug("Background service started.");

const LINKEDIN_JOBS_REFERER = "https://www.linkedin.com/jobs/search-results/";

// Fetch a few descriptions at a time so a search page fills in quickly without
// hammering LinkedIn. Each worker still pauses between jobs.
const FETCH_CONCURRENCY = 8;
const FETCH_DELAY_MS = 50;

// LinkedIn's flagship-web page-data endpoints now reject requests that have no
// Referer header (observed 2026-11-22; they answer 500 with an empty body).
// Requests made by the extension itself do not carry a Referer, so add one.
browser.webRequest.onBeforeSendHeaders.addListener(
  (requestDetails) => {
    const headers = requestDetails.requestHeaders || [];
    if (!headers.some((h) => h.name.toLowerCase() === "referer")) {
      headers.push({ name: "Referer", value: LINKEDIN_JOBS_REFERER });
    }
    return { requestHeaders: headers };
  },
  {
    urls: ["https://www.linkedin.com/flagship-web/*", "https://www.linkedin.com/voyager/api/*"],
  },
  ["blocking", "requestHeaders"],
);

// sending message to content script
const sendMessage = async (message, tabId) => {
  try {
    await browser.tabs.sendMessage(tabId, message);
  } catch (error) {
    // Expected when the tab has no content script: closed, reloading, or not on
    // the search page. Anything else is a real messaging failure.
    const reason = error?.message || "";
    if (!/Receiving end does not exist|Could not establish connection/i.test(reason)) {
      console.error("Could not send message to tab", tabId, error);
    }
  }
};

// Secure Cookie Handling: Retrieve JSESSIONID strictly for transient API header
// authentication; never log or persist the cookie value.
const getCsrfToken = async () => {
  try {
    const cookie = await browser.cookies.get({
      url: LINKEDIN_JOBS_REFERER,
      name: "JSESSIONID",
    });
    if (cookie?.value) {
      return cookie.value.replace(/^"|"$/g, "");
    }
  } catch (e) {
    console.error("Failed to get JSESSIONID cookie:", e?.message || e);
  }
  return "";
};

const fetchRscJobDescription = async (jobId, csrfToken) => {
  const response = await fetch(
    `https://www.linkedin.com/flagship-web/rsc-action/actions/component?componentId=com.linkedin.sdui.generated.jobseeker.dsl.impl.aboutTheJob&sduiid=com.linkedin.sdui.generated.jobseeker.dsl.impl.aboutTheJob`,
    {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/plain, */*",
        "csrf-token": csrfToken,
        "x-li-csrf-token": csrfToken,
        "X-Requested-With": "XMLHttpRequest",
      },
      body: JSON.stringify({
        clientArguments: {
          payload: {
            jobId: jobId,
            renderAsCard: false,
          },
          states: [],
          requestMetadata: {
            $type: "proto.sdui.common.RequestMetadata",
          },
          screenId: "com.linkedin.sdui.flagshipnav.jobs.SemanticJobDetails",
          knownTemplateIds: [],
        },
      }),
    },
  );
  const text = await response.text();
  if (!response.ok) {
    debug("RSC fetch failed for jobId:", jobId, "status:", response.status);
    return null;
  }
  if (text.length < 200) {
    return { skipped: true, length: text.length };
  }
  return { descriptionText: text };
};

const fetchJobDescription = async (jobId, csrfToken) => {
  try {
    return await fetchRscJobDescription(jobId, csrfToken);
  } catch (e) {
    console.error("RSC fetch failed for job", jobId, e);
    return null;
  }
};

// Descriptions are cached, not just remembered, so a content script that starts
// listening late (or a second tab on the same search) still receives the text.
const MAX_CACHED_DESCRIPTIONS = 2000;
const descriptionCache = new Map(); // jobId -> descriptionText | null
const descriptionWaiters = new Map(); // jobId -> Set<tabId>
const inFlightJobIds = new Set();

const cacheDescription = (jobId, descriptionText) => {
  // Re-insert so Map iteration order doubles as LRU order.
  descriptionCache.delete(jobId);
  descriptionCache.set(jobId, descriptionText);
  if (descriptionCache.size > MAX_CACHED_DESCRIPTIONS) {
    descriptionCache.delete(descriptionCache.keys().next().value);
  }
};

const sendCachedDescription = (jobId, tabId) => {
  const descriptionText = descriptionCache.get(jobId);
  if (typeof descriptionText !== "string" || descriptionText.length === 0) return;
  sendMessage({ type: "batchJob", jobId, descriptionText }, tabId);
};

const addDescriptionWaiter = (jobId, tabId) => {
  if (!descriptionWaiters.has(jobId)) descriptionWaiters.set(jobId, new Set());
  descriptionWaiters.get(jobId).add(tabId);
};

const notifyDescriptionWaiters = (jobId) => {
  const waiters = descriptionWaiters.get(jobId);
  if (!waiters) return;
  descriptionWaiters.delete(jobId);
  for (const tabId of waiters) sendCachedDescription(jobId, tabId);
};

const fetchJobDescriptions = async (jobIds, tabId) => {
  if (!Array.isArray(jobIds) || jobIds.length === 0) return;

  const uniqueJobIds = [...new Set(jobIds)];
  const pendingJobIds = [];
  let servedFromCache = 0;

  for (const jobId of uniqueJobIds) {
    if (descriptionCache.has(jobId)) {
      servedFromCache += 1;
      sendCachedDescription(jobId, tabId);
    } else {
      addDescriptionWaiter(jobId, tabId);
      if (!inFlightJobIds.has(jobId)) pendingJobIds.push(jobId);
    }
  }

  const duplicates = uniqueJobIds.length - pendingJobIds.length;
  if (pendingJobIds.length === 0) {
    debug("Job descriptions already cached or in flight", {
      jobs: uniqueJobIds.length,
      servedFromCache,
    });
    return;
  }

  for (const jobId of pendingJobIds) inFlightJobIds.add(jobId);

  debug("Fetching job descriptions", { jobs: pendingJobIds.length, duplicates, servedFromCache });
  const startedAt = DEBUG ? Date.now() : 0;
  const stats = { rscOk: 0, rscFail: 0, skipped: 0 };
  const csrfToken = await getCsrfToken();
  let nextIndex = 0;

  const worker = async () => {
    while (nextIndex < pendingJobIds.length) {
      const jobId = pendingJobIds[nextIndex];
      nextIndex += 1;

      const result = await fetchJobDescription(jobId, csrfToken);
      inFlightJobIds.delete(jobId);

      if (!result) {
        stats.rscFail += 1;
        debug("No description found for jobId:", jobId);
      } else if (result.skipped) {
        stats.skipped += 1;
        cacheDescription(jobId, null);
        debug("Skipped short RSC description for jobId:", jobId, "length:", result.length);
      } else {
        stats.rscOk += 1;
        cacheDescription(jobId, result.descriptionText);
        debug("Fetched description for jobId:", jobId);
      }
      // Failed fetches stay out of the cache so a later request retries them.
      notifyDescriptionWaiters(jobId);

      if (nextIndex < pendingJobIds.length) {
        await new Promise((resolve) => setTimeout(resolve, FETCH_DELAY_MS));
      }
    }
  };

  const workerCount = Math.min(FETCH_CONCURRENCY, pendingJobIds.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  debug("Finished job description batch", {
    jobs: pendingJobIds.length,
    duplicates,
    servedFromCache,
    ...stats,
    elapsedMs: DEBUG ? Date.now() - startedAt : 0,
  });
};

const searchResultsListener = (requestDetails) => {
  if (requestDetails.url.includes("currentJobId") || requestDetails.url.includes("jobCard")) {
    return {};
  }
  const filter = browser.webRequest.filterResponseData(requestDetails.requestId);
  const decoder = new TextDecoder("utf-8");
  const encoder = new TextEncoder();
  let str = "";

  filter.ondata = (event) => {
    str += decoder.decode(event.data, { stream: true });
  };

  filter.onstop = () => {
    filter.write(encoder.encode(str));
    filter.disconnect();

    const jobIds = extractJobIds(str);
    debug("Extracted jobIds from search response:", jobIds);
    if (jobIds.length > 0) {
      sendMessage(
        {
          type: "searchJobIds",
          jobIds: jobIds,
        },
        requestDetails.tabId,
      );
      fetchJobDescriptions(jobIds, requestDetails.tabId);
    }
  };

  return {};
};

browser.webRequest.onHeadersReceived.addListener(
  searchResultsListener,
  {
    urls: [
      "https://www.linkedin.com/jobs/search-results*",
      "https://www.linkedin.com/flagship-web/jobs/search-results*",
    ],
  },
  ["blocking", "responseHeaders"],
);

const listener = (type) => {
  return (requestDetails) => {
    const filter = browser.webRequest.filterResponseData(requestDetails.requestId);
    const decoder = new TextDecoder("utf-8");
    const encoder = new TextEncoder();
    let str = "";

    filter.ondata = (event) => {
      str += decoder.decode(event.data, { stream: true });
    };

    filter.onstop = () => {
      try {
        const objs = JSON.parse(str);
        filter.write(encoder.encode(JSON.stringify(objs)));

        const jobIds = extractJobIds(str);
        if (jobIds.length > 0) {
          sendMessage(
            {
              type: "searchJobIds",
              jobIds: jobIds,
            },
            requestDetails.tabId,
          );
          fetchJobDescriptions(jobIds, requestDetails.tabId);
        }

        sendMessage(
          {
            type: type,
            obj: objs,
          },
          requestDetails.tabId,
        );
      } catch {
        debug("Could not parse intercepted response, passing it through");
        filter.write(encoder.encode(str));
      }

      filter.disconnect();
    };

    return {};
  };
};

browser.webRequest.onBeforeRequest.addListener(
  (requestDetails) => {
    const url = requestDetails.url;
    // Only intercept GraphQL traffic that belongs to the search-results page.
    if (requestDetails.documentUrl && !isSearchResultsUrl(requestDetails.documentUrl)) {
      return {};
    }
    if (
      url.includes("jobCardPrefetchQuery") ||
      url.includes("JOB_DESCRIPTION_CARD") ||
      url.includes("currentJobId") ||
      url.includes("jobCard") ||
      url.includes("jobPosting") ||
      url.includes("SemanticJobDetails") ||
      url.includes("insights") ||
      url.includes("job-details")
    ) {
      return {};
    }
    const type = "graphqlSearch";
    return listener(type)(requestDetails);
  },
  {
    urls: ["https://www.linkedin.com/voyager/api/graphql*"],
  },
  ["blocking"],
);

browser.runtime.onMessage.addListener((message, sender) => {
  if (
    message?.type === "fetchJobDescription" &&
    isValidJobId(message.jobId) &&
    sender.id === browser.runtime.id &&
    sender.tab &&
    isSearchResultsUrl(sender.tab.url)
  ) {
    fetchJobDescriptions([message.jobId], sender.tab.id);
  }
});
