// Helpers shared by the content bundle and the background bundle.

const SEARCH_RESULTS_PATH = "/jobs/search-results";

// Search payloads also contain Unix timestamps in the same digit range.
// Exclude the 2020-2030 window so timestamps are not treated as job IDs.
const TIMESTAMP_MIN = 1600000000;
const TIMESTAMP_MAX = 1899999999;

const isJobIdValue = (value) => {
  const numeric = parseInt(value, 10);
  return numeric < TIMESTAMP_MIN || numeric > TIMESTAMP_MAX;
};

export const isSearchResultsUrl = (url) => {
  if (!url) return false;
  try {
    const { hostname, pathname } = new URL(url);
    return (
      (hostname === "linkedin.com" || hostname.endsWith(".linkedin.com")) &&
      pathname.replace(/\/+$/, "") === SEARCH_RESULTS_PATH
    );
  } catch (e) {
    return false;
  }
};

export const extractJobIds = (text) => {
  if (typeof text !== "string") return [];

  const ids = [];
  const matches = text.match(/\b\d{8,12}\b/g);
  if (matches) {
    for (const match of matches) {
      if (isJobIdValue(match)) ids.push(match);
    }
  }

  const urnMatches = text.match(/(?:fsd_jobPosting|jobPosting|jobId)[^\d]*(\d{8,12})/g);
  if (urnMatches) {
    for (const match of urnMatches) {
      const id = match.match(/\d{8,12}/)?.[0];
      if (id && isJobIdValue(id)) ids.push(id);
    }
  }

  return [...new Set(ids)];
};
