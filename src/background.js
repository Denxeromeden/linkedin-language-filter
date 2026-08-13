console.log("[LinkedInFilterBg] Background service started.");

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

const fetchJobDescriptions = async (jobIds, tabId) => {
  console.log("[LinkedInFilterBg] Fetching job descriptions for jobIds:", jobIds);
  let csrfToken = "";
  try {
    // Secure Cookie Handling: Retrieve JSESSIONID strictly for transient API header authentication; never log or persist cookie value
    const cookies = await browser.cookies.getAll({ domain: ".linkedin.com" });
    const jsessionidCookie = cookies.find((c) => c.name === "JSESSIONID");
    if (jsessionidCookie && jsessionidCookie.value) {
      csrfToken = jsessionidCookie.value.replace(/^"|"$/g, "");
    }
  } catch (e) {
    console.error("Failed to get JSESSIONID cookie", e);
  }

  for (const jobId of jobIds) {
    try {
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
      if (response.ok) {
        const text = await response.text();
        if (text.length < 200) {
          console.log("[LinkedInFilterBg] Skipped short/empty description for jobId:", jobId, "length:", text.length);
          continue;
        }
        console.log("[LinkedInFilterBg] Fetched description for jobId:", jobId, "status ok, length:", text.length);
        sendMessage(
          {
            type: "batchJob",
            jobId: jobId,
            descriptionText: text,
          },
          tabId,
        );
      } else {
        console.log("[LinkedInFilterBg] Fetch failed for jobId:", jobId, "status:", response.status);
      }
    } catch (e) {
      console.error("Failed to fetch description for job", jobId, e);
    }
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
  if (message.type === "fetchJobDescription" && message.jobId && sender.tab) {
    fetchJobDescriptions([message.jobId], sender.tab.id);
  }
});
