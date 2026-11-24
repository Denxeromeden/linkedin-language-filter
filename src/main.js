import { buttonAdder } from "./uiInjector.js";
import { initDomListeners, getLastCardClickTime } from "./domListener.js";
import { CLICK_SUPPRESS_TIMEOUT, isSearchResultsPage } from "./constants.js";
import {
  processDefault,
  processPrefetch,
  processBatchJob,
  processSearchJobIds,
  extractJobIds,
  pushSearchJobIds,
  processAllCards,
} from "./jobCardManager.js";

const qr = (selector) => document.querySelector(selector);

initDomListeners();

if (isSearchResultsPage() && qr("#searchFilter_lang") === null) {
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
        processAllCards();
      }
    },
  };
  if (qr("#searchFilter_lang") === null) {
    buttonAdder();
  }
  if (processors[data.type]) {
    processors[data.type](data);
  }
});
