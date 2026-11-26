import { isValidJobId } from "./jobUtils.js";

// Messages the content script knows how to process. Anything else is ignored
// instead of being looked up as a function on the processor map.
export const CONTENT_MESSAGE_TYPES = new Set([
  "default",
  "prefetch",
  "batchJob",
  "searchJobIds",
  "graphqlSearch",
]);

export const isValidContentMessage = (message) =>
  Boolean(message) &&
  typeof message === "object" &&
  typeof message.type === "string" &&
  CONTENT_MESSAGE_TYPES.has(message.type);

export const normalizeJobIds = (value) => {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isValidJobId))];
};

export const isValidBatchJob = (message) =>
  isValidJobId(message.jobId) &&
  typeof (message.descriptionText ?? message.description) === "string";

export const hasPostingObjects = (message) =>
  Boolean(message.obj) && Array.isArray(message.obj.included);
