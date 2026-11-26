import { buttonAdder } from "./uiInjector.js";
import { initDomListeners } from "./domListener.js";
import { isSearchResultsPage, logger } from "./constants.js";
import { FILTER_PILL_SELECTOR } from "./selectors.js";
import {
  processDefault,
  processPrefetch,
  processBatchJob,
  processSearchJobIds,
  pushSearchJobIds,
  processAllCards,
} from "./jobCardManager.js";
import { extractJobIds } from "./jobUtils.js";

const qr = (selector) => document.querySelector(selector);

initDomListeners();

if (isSearchResultsPage() && qr(FILTER_PILL_SELECTOR) === null) {
  buttonAdder();
}

// listen for messages from background script
browser.runtime.onMessage.addListener((data) => {
  if (!isSearchResultsPage()) return;
  const processors = {
    default: processDefault,
    prefetch: processPrefetch,
    batchJob: processBatchJob,
    searchJobIds: processSearchJobIds,
    graphqlSearch: (d) => {
      const jobIds = extractJobIds(JSON.stringify(d.obj));
      if (jobIds.length > 0) {
        pushSearchJobIds(jobIds);
        processAllCards("graphqlSearch");
      }
    },
  };
  if (qr(FILTER_PILL_SELECTOR) === null) {
    buttonAdder();
  }
  if (processors[data.type]) {
    Promise.resolve(processors[data.type](data)).catch((error) => {
      logger.error("Could not process message:", error);
    });
  }
});
