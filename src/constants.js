export const DEBUG = true;

export const logger = {
  log: (...args) => {
    if (DEBUG) {
      console.log("[LinkedInFilter]", ...args);
    }
  },
  error: (...args) => {
    console.error("[LinkedInFilter]", ...args);
  },
};

export const DEBOUNCE_TIMEOUT = 400;
export const CLICK_SUPPRESS_TIMEOUT = 1000;
export const MAX_MEMO_SIZE = 300;
export const EXCERPT_START_OFFSET = 250;
export const EXCERPT_LENGTH = 400;
export const EXCERPT_MAX_LENGTH = 500;

const SEARCH_RESULTS_PATH = "/jobs/search-results";

export const isSearchResultsUrl = (url) => {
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

export const isSearchResultsPage = () =>
  isSearchResultsUrl(window.location.href);
