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
import { hasPostingObjects, isValidBatchJob, isValidContentMessage } from "./messages.js";

const qr = (selector) => document.querySelector(selector);

const processors = {
  default: processDefault,
  prefetch: processPrefetch,
  batchJob: processBatchJob,
  searchJobIds: processSearchJobIds,
  graphqlSearch: (data) => {
    const jobIds = extractJobIds(JSON.stringify(data.obj));
    if (jobIds.length > 0) {
      pushSearchJobIds(jobIds);
      processAllCards("graphqlSearch");
    }
  },
};

// A message is only accepted when its type is allowlisted and its payload has
// the shape the processor expects.
const isValidPayload = (message) => {
  switch (message.type) {
    case "batchJob":
      return isValidBatchJob(message);
    case "searchJobIds":
      return Array.isArray(message.jobIds);
    case "prefetch":
    case "default":
      return hasPostingObjects(message);
    case "graphqlSearch":
      return Boolean(message.obj);
    default:
      return true;
  }
};

initDomListeners();

if (isSearchResultsPage() && qr(FILTER_PILL_SELECTOR) === null) {
  buttonAdder();
}

// listen for messages from background script
browser.runtime.onMessage.addListener((data) => {
  if (!isSearchResultsPage()) return;
  if (!isValidContentMessage(data) || !isValidPayload(data)) return;

  if (qr(FILTER_PILL_SELECTOR) === null) {
    buttonAdder();
  }
  Promise.resolve(processors[data.type](data)).catch((error) => {
    logger.error("Could not process message:", error);
  });
});
