import { DEBOUNCE_TIMEOUT, CLICK_SUPPRESS_TIMEOUT } from "./constants.js";
import { getSignificantUrl, cachedJobDescriptions, processPosting, processAllCards } from "./jobCardManager.js";

let lastCardClickTime = 0;

export const getLastCardClickTime = () => lastCardClickTime;

export const initDomListeners = () => {
  document.addEventListener(
    "click",
    (e) => {
      const card = e.target.closest(
        'li[data-occludable-job-id], li.jobs-search-results__list-item, div[class*="job-card"], .scaffold-layout__list-item'
      );
      if (card) {
        lastCardClickTime = Date.now();
      }
    },
    true
  );

  let oldHref = document.location.href;
  const body = document.querySelector("body");
  if (body) {
    const observer = new MutationObserver(() => {
      if (oldHref !== document.location.href) {
        const newHref = document.location.href;
        const oldSig = getSignificantUrl(oldHref);
        const newSig = getSignificantUrl(newHref);
        oldHref = newHref;
        if (oldSig !== newSig) {
          cachedJobDescriptions.map((posting) => {
            processPosting(posting);
          });
          processAllCards();
        }
      }
    });
    observer.observe(body, { childList: true, subtree: true });
  }

  let mutationTimeout = null;
  const target =
    document.querySelector(".scaffold-layout__list") ||
    document.querySelector(".jobs-search-results-list") ||
    document.body;

  if (target) {
    const domObserver = new MutationObserver((mutations) => {
      if (Date.now() - lastCardClickTime < CLICK_SUPPRESS_TIMEOUT) return;

      const hasAddedNodes = mutations.some((m) => m.addedNodes && m.addedNodes.length > 0);
      if (!hasAddedNodes) return;

      if (mutationTimeout) clearTimeout(mutationTimeout);
      mutationTimeout = setTimeout(() => {
        if (Date.now() - lastCardClickTime < CLICK_SUPPRESS_TIMEOUT) return;
        processAllCards();
      }, DEBOUNCE_TIMEOUT);
    });

    domObserver.observe(target, {
      childList: true,
      subtree: true,
    });
  }
};
