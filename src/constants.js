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
