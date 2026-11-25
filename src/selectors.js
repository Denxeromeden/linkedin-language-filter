// Shared DOM selectors, attributes, and markers. Keeping them here means a
// LinkedIn markup change is a one-line edit instead of a hunt through modules.

// Job cards and lists
export const JOB_CARD_SELECTOR =
  'li[data-occludable-job-id], li.jobs-search-results__list-item, [componentkey*="job-card"], div[class*="job-card-container"], div[class*="job-card-list"], article, .scaffold-layout__list-item';

export const RESULTS_CONTAINER_SELECTOR =
  ".scaffold-layout__list, .jobs-search-results-list, ul.jobs-search-results__list";

export const CARD_TITLE_SELECTOR =
  "span._4da622bc, span[aria-hidden='true'], .job-card-list__title, a.job-card-container__link";

export const CARD_METADATA_PATTERN =
  /^(?:posted\s+)?(?:just now|(?:\d+|an?)\s+(?:minute|hour|day|week|month|year)s?\s+ago)\b/i;

// Regions that hold navigation or the job-details pane, never a result card.
export const EXCLUDED_REGION_SELECTOR =
  'header, .global-nav, #global-nav, nav[class*="global-nav"], nav, #primaryNavLinksComponentRef, [componentkey*="primaryNav"], .jobs-search__job-details, .scaffold-layout__detail, div[class*="job-details"], aside, div[class*="job-view"]';

// Only the global navigation must be rejected. The filter bar's own <nav> is a
// valid insertion target, so this deliberately does not match a bare `nav`.
export const GLOBAL_NAV_SELECTOR =
  "header, .global-nav, #global-nav, nav[class*='global-nav'], [componentkey*='primaryNav']";

// Card and job-ID attributes
export const COMPONENT_KEY_ATTRIBUTE = "componentkey";
export const CARD_COMPONENT_PREFIX = "job-card-component-ref-";
export const OCCLUDABLE_JOB_ID_ATTRIBUTE = "data-occludable-job-id";
export const JOB_ID_ATTRIBUTE = "data-job-id";
export const ENTITY_URN_ATTRIBUTE = "data-entity-urn";

// Markers written by the extension
export const LANG_MARKER = "data-job-lang";
export const TAGGED_MARKER = "data-lang-tagged";
export const CARD_ID_MARKER = "data-linkedin-filter-id";
export const HIDDEN_MARKER = "data-linkedin-filter-hidden";
export const LANG_TAG_CLASS = "linkedin-lang-tag";

// Filter-bar UI
export const FILTER_BAR_SELECTOR = "#JobsSearchFilters, .search-reusables__filters-bar";
export const FILTER_PILL_SELECTOR = "#searchFilter_lang";
export const PILL_ROOT_ID = "linkedin-lang-filter-root";
export const PILL_ROOT_SELECTOR = `#${PILL_ROOT_ID}`;
export const LANG_OPTIONS_SELECTOR = "#lang-options-container";
export const LANG_DROPDOWN_SELECTOR = "#lang-dropdown-panel";
export const LANG_COUNT_SELECTOR = "#langsCount";
export const LANG_CANCEL_SELECTOR = "#lang_cancel";
export const LANG_SHOW_SELECTOR = "#lang_show";
