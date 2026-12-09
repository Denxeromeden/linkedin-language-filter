import {
  DEBOUNCE_TIMEOUT,
  CLICK_SUPPRESS_TIMEOUT,
  isSearchResultsPage,
  logger,
} from "./constants.js";
import { cachedJobDescriptions, processPosting, processAllCards } from "./jobCardManager.js";
import { getSignificantUrl, isSearchResultsUrl } from "./jobUtils.js";
import { JOB_CARD_SELECTOR, RESULTS_CONTAINER_SELECTOR } from "./selectors.js";
import { buttonAdder, teardownPageEffects } from "./uiInjector.js";

let lastCardClickTime = 0;

export const initDomListeners = () => {
  document.addEventListener(
    "click",
    (e) => {
      if (!isSearchResultsPage()) return;
      const card = e.target.closest(JOB_CARD_SELECTOR);
      if (card) {
        lastCardClickTime = Date.now();
      }
    },
    true,
  );

  let oldHref = document.location.href;
  const body = document.querySelector("body");

  let mutationTimeout = null;
  let resultsObserver = null;
  let resultsTarget = null;
  let scanOnAttach = false;

  const clearPendingScan = () => {
    if (mutationTimeout) {
      clearTimeout(mutationTimeout);
      mutationTimeout = null;
    }
  };

  const scheduleCardsScan = () => {
    clearPendingScan();
    mutationTimeout = setTimeout(() => {
      if (!isSearchResultsPage()) return;
      if (Date.now() - lastCardClickTime < CLICK_SUPPRESS_TIMEOUT) return;
      processAllCards("mutation").catch((error) => {
        logger.error("Could not process job cards:", error);
      });
    }, DEBOUNCE_TIMEOUT);
  };

  const disconnectResultsObserver = () => {
    resultsObserver?.disconnect();
    resultsObserver = null;
    resultsTarget = null;
    clearPendingScan();
  };

  const ensureResultsObserver = () => {
    if (!isSearchResultsPage()) {
      disconnectResultsObserver();
      return;
    }

    const target = document.querySelector(RESULTS_CONTAINER_SELECTOR);

    if (!target) {
      resultsObserver?.disconnect();
      resultsTarget = null;
      clearPendingScan();
      scanOnAttach = true;
      return;
    }

    if (resultsObserver && resultsTarget === target && target.isConnected) {
      return;
    }

    resultsObserver?.disconnect();

    resultsObserver ??= new MutationObserver((mutations) => {
      if (!isSearchResultsPage()) return;
      if (Date.now() - lastCardClickTime < CLICK_SUPPRESS_TIMEOUT) return;

      const hasAddedNodes = mutations.some((m) => m.addedNodes && m.addedNodes.length > 0);
      if (!hasAddedNodes) return;

      scheduleCardsScan();
    });

    resultsTarget = target;
    resultsObserver.observe(target, {
      childList: true,
      subtree: true,
    });

    if (scanOnAttach) scheduleCardsScan();
    scanOnAttach = true;
  };

  if (body) {
    const observer = new MutationObserver(() => {
      const hrefChanged = oldHref !== document.location.href;
      // Re-query the DOM only when the route changed or the attached results
      // container is gone; body mutations are otherwise frequent and irrelevant.
      if ((hrefChanged || !resultsTarget || !resultsTarget.isConnected) && isSearchResultsPage()) {
        ensureResultsObserver();
      }

      if (!hrefChanged) return;

      const newHref = document.location.href;
      const oldSupported = isSearchResultsUrl(oldHref);
      const newSupported = isSearchResultsUrl(newHref);
      const oldSig = getSignificantUrl(oldHref);
      const newSig = getSignificantUrl(newHref);
      oldHref = newHref;

      if (!newSupported) {
        // Only undo effects the extension created; never touch other pages.
        if (oldSupported) {
          teardownPageEffects();
          disconnectResultsObserver();
        }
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

  ensureResultsObserver();
};
