// Injected by webpack. Production builds set this to false; use
// `npm run build:debug` when you need the diagnostic logs.
export const DEBUG = typeof __DEBUG__ === "boolean" ? __DEBUG__ : false;

export const logger = {
  log: (...args) => {
    if (DEBUG) {
      // eslint-disable-next-line no-console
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
export const EXCERPT_MAX_LENGTH = 5000;

// CLD2 reports a percentage and an isReliable flag. Require a minimum
// confidence, and be stricter when CLD2 itself considers the result unreliable.
export const MIN_LANGUAGE_CONFIDENCE = 50;
export const RELIABLE_LANGUAGE_CONFIDENCE = 70;

export const MAX_CACHED_LANGUAGES = 2000;
export const LANGUAGE_CACHE_WRITE_DELAY = 1000;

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

export const isSearchResultsPage = () => isSearchResultsUrl(window.location.href);
