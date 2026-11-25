import {
  DEBOUNCE_TIMEOUT,
  CLICK_SUPPRESS_TIMEOUT,
  isSearchResultsUrl,
  isSearchResultsPage,
  logger,
} from "./constants.js";
import {
  getSignificantUrl,
  cachedJobDescriptions,
  processPosting,
  processAllCards,
} from "./jobCardManager.js";
import { buttonAdder, teardownPageEffects } from "./uiInjector.js";

let lastCardClickTime = 0;

export const getLastCardClickTime = () => lastCardClickTime;

export const initDomListeners = () => {
  document.addEventListener(
    "click",
    (e) => {
      if (!isSearchResultsPage()) return;
      const card = e.target.closest(
        'li[data-occludable-job-id], li.jobs-search-results__list-item, div[class*="job-card"], .scaffold-layout__list-item',
      );
      if (card) {
        lastCardClickTime = Date.now();
      }
    },
    true,
  );

  let oldHref = document.location.href;
  const body = document.querySelector("body");
  if (body) {
    const observer = new MutationObserver(() => {
      if (oldHref === document.location.href) return;

      const newHref = document.location.href;
      const oldSupported = isSearchResultsUrl(oldHref);
      const newSupported = isSearchResultsUrl(newHref);
      const oldSig = getSignificantUrl(oldHref);
      const newSig = getSignificantUrl(newHref);
      oldHref = newHref;

      if (!newSupported) {
        // Only undo effects the extension created; never touch other pages.
        if (oldSupported) teardownPageEffects();
        return;
      }
      if (!oldSupported) {
        buttonAdder();
        return;
      }
      if (oldSig !== newSig) {
        for (const posting of cachedJobDescriptions.values()) {
          processPosting(posting).catch((error) => {
            logger.error("Could not process cached posting:", error);
          });
        }
        processAllCards("route-change").catch((error) => {
          logger.error("Could not process job cards:", error);
        });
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
      if (!isSearchResultsPage()) return;
      if (Date.now() - lastCardClickTime < CLICK_SUPPRESS_TIMEOUT) return;

      const hasAddedNodes = mutations.some((m) => m.addedNodes && m.addedNodes.length > 0);
      if (!hasAddedNodes) return;

      if (mutationTimeout) clearTimeout(mutationTimeout);
      mutationTimeout = setTimeout(() => {
        if (!isSearchResultsPage()) return;
        if (Date.now() - lastCardClickTime < CLICK_SUPPRESS_TIMEOUT) return;
        processAllCards("mutation").catch((error) => {
          logger.error("Could not process job cards:", error);
        });
      }, DEBOUNCE_TIMEOUT);
    });

    domObserver.observe(target, {
      childList: true,
      subtree: true,
    });
  }
};
