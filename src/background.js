console.log("[LinkedInFilterBg] Background service started.");

const LINKEDIN_JOBS_REFERER = "https://www.linkedin.com/jobs/search-results/";
const VOYAGER_POSTING_DECORATION =
  "com.linkedin.voyager.deco.jobs.web.shared.WebFullJobPosting-65";

// Background scripts are loaded unbundled, so this mirrors constants.js.
const isSearchResultsUrl = (url) => {
  if (!url) return false;
  try {
    const { hostname, pathname } = new URL(url);
    return (
      (hostname === "linkedin.com" || hostname.endsWith(".linkedin.com")) &&
      pathname.replace(/\/+$/, "") === "/jobs/search-results"
    );
  } catch (e) {
    return false;
  }
};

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
    urls: [
      "https://www.linkedin.com/flagship-web/*",
      "https://www.linkedin.com/voyager/api/*",
    ],
  },
  ["blocking", "requestHeaders"],
);

// sending message to content script
const sendMessage = async (message, tabId) => {
  try {
    await browser.tabs.sendMessage(tabId, message);
  } catch (e) {
    // Ignore error if receiving end does not exist
  }
};

const extractJobIds = (text) => {
  let ids = [];
  let matches = text.match(/\b\d{8,12}\b/g);
  if (matches) {
    matches.forEach((m) => {
      let numInt = parseInt(m, 10);
      if (numInt < 1600000000 || numInt > 1899999999) {
        ids.push(m);
      }
    });
  }
  let urnMatches = text.match(/(?:fsd_jobPosting|jobPosting|jobId)[^\d]*(\d{8,12})/g);
  if (urnMatches) {
    urnMatches.forEach((m) => {
      let numMatch = m.match(/\d{8,12}/);
      if (numMatch) {
        let num = numMatch[0];
        let numInt = parseInt(num, 10);
        if (numInt < 1600000000 || numInt > 1899999999) {
          ids.push(num);
        }
      }
    });
  }
  return [...new Set(ids)];
};

// Secure Cookie Handling: Retrieve JSESSIONID strictly for transient API header
// authentication; never log or persist the cookie value.
const getCsrfToken = async () => {
  try {
    const cookies = await browser.cookies.getAll({ domain: ".linkedin.com" });
    const jsessionidCookie = cookies.find((c) => c.name === "JSESSIONID");
    if (jsessionidCookie && jsessionidCookie.value) {
      return jsessionidCookie.value.replace(/^"|"$/g, "");
    }
  } catch (e) {
    console.error("Failed to get JSESSIONID cookie", e);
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
    console.log(
      "[LinkedInFilterBg] RSC fetch failed for jobId:",
      jobId,
      "status:",
      response.status,
      "body:",
      text.slice(0, 300),
    );
    return null;
  }
  if (text.length < 200) {
    console.log(
      "[LinkedInFilterBg] Skipped short/empty RSC description for jobId:",
      jobId,
      "length:",
      text.length,
    );
    return null;
  }
  return { descriptionText: text };
};

// Fallback for when the SDUI/RSC endpoint changes or rejects the request.
// This is the stable Voyager REST projection LinkedIn's own jobs UI uses.
const fetchVoyagerJobDescription = async (jobId, csrfToken) => {
  const response = await fetch(
    `https://www.linkedin.com/voyager/api/jobs/jobPostings/${jobId}?decorationId=${VOYAGER_POSTING_DECORATION}`,
    {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/vnd.linkedin.normalized+json+2.1",
        "csrf-token": csrfToken,
        "x-li-csrf-token": csrfToken,
        "x-restli-protocol-version": "2.0.0",
      },
    },
  );
  const text = await response.text();
  if (!response.ok) {
    console.log(
      "[LinkedInFilterBg] Voyager fallback failed for jobId:",
      jobId,
      "status:",
      response.status,
      "body:",
      text.slice(0, 300),
    );
    return null;
  }
  try {
    const parsed = JSON.parse(text);
    const description =
      parsed?.data?.description?.text ||
      parsed?.included?.find((item) => item?.description?.text)?.description
        ?.text;
    if (description && description.length >= 50) {
      return { description };
    }
    console.log(
      "[LinkedInFilterBg] Voyager fallback returned no description for jobId:",
      jobId,
    );
  } catch (e) {
    console.error("Failed to parse Voyager description for job", jobId, e);
  }
  return null;
};

const fetchJobDescriptions = async (jobIds, tabId) => {
  console.log("[LinkedInFilterBg] Fetching job descriptions for jobIds:", jobIds);
  const csrfToken = await getCsrfToken();

  for (const jobId of jobIds) {
    let result = null;
    try {
      result = await fetchRscJobDescription(jobId, csrfToken);
    } catch (e) {
      console.error("RSC fetch failed for job", jobId, e);
    }
    if (!result) {
      try {
        result = await fetchVoyagerJobDescription(jobId, csrfToken);
      } catch (e) {
        console.error("Voyager fallback failed for job", jobId, e);
      }
    }
    if (!result) {
      console.log("[LinkedInFilterBg] No description found for jobId:", jobId);
      continue;
    }

    console.log(
      "[LinkedInFilterBg] Fetched description for jobId:",
      jobId,
      "source:",
      result.description ? "voyager" : "rsc",
    );
    const message = { type: "batchJob", jobId: jobId };
    if (result.descriptionText) {
      message.descriptionText = result.descriptionText;
    }
    if (result.description) {
      message.description = result.description;
    }
    sendMessage(message, tabId);

    // Be gentle when a search response contains many job cards.
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
};

const searchResultsListener = (requestDetails) => {
  if (requestDetails.url.includes("currentJobId") || requestDetails.url.includes("jobCard")) {
    return {};
  }
  let filter = browser.webRequest.filterResponseData(
    requestDetails.requestId,
  );
  let decoder = new TextDecoder("utf-8");
  let encoder = new TextEncoder();
  let str = "";

  filter.ondata = (event) => {
    str += decoder.decode(event.data, { stream: true });
  };

  filter.onstop = () => {
    filter.write(encoder.encode(str));
    filter.disconnect();

    const jobIds = extractJobIds(str);
    console.log("[LinkedInFilterBg] Extracted jobIds from search response:", jobIds);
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

const processPrefetch = (data) => {
  for (const obj of data.included) {
    if (obj.$type !== "com.linkedin.voyager.dash.jobs.JobPosting") continue;
    // ...
  }
  return data;
};

const listener = (type) => {
  return (requestDetails) => {
    let filter = browser.webRequest.filterResponseData(
      requestDetails.requestId,
    );
    let decoder = new TextDecoder("utf-8");
    let encoder = new TextEncoder();
    let str = "";

    filter.ondata = (event) => {
      str += decoder.decode(event.data, { stream: true });
    };

    filter.onstop = () => {
      try {
        let objs = JSON.parse(str);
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
      } catch (e) {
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
    let type = "graphqlSearch";
    return listener(type)(requestDetails);
  },
  {
    urls: [
      "https://www.linkedin.com/voyager/api/graphql*",
    ],
  },
  ["blocking"],
);

browser.runtime.onMessage.addListener((message, sender) => {
  if (
    message.type === "fetchJobDescription" &&
    message.jobId &&
    sender.tab &&
    isSearchResultsUrl(sender.tab.url)
  ) {
    fetchJobDescriptions([message.jobId], sender.tab.id);
  }
});
