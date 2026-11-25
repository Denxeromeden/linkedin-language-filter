import { DEBUG, logger, MAX_MEMO_SIZE, isSearchResultsPage } from "./constants.js";
import { memoSet, detectLanguage, detectionStats, extractTextFromRsc } from "./languageDetector.js";
import {
  getCachedLanguage,
  getCachedLanguageCodes,
  loadState,
  setCachedLanguage,
} from "./storage.js";

export const jobCardMap = new Map();
// jobId -> posting, so a scan can look up a description without walking the list.
export const cachedJobDescriptions = new Map();
let resolvedJobIds = new WeakMap();
export const langsSelected = [];
export let searchJobIds = [];
export const requestedJobIds = new Set();

export const setSelectedLanguages = (languages) => {
  langsSelected.length = 0;
  langsSelected.push(...languages);
};

// Loaded once at startup. Processing waits for it so saved filters are applied
// before the first card is tagged or hidden.
export const stateReady = loadState()
  .then(({ selectedLanguages }) => {
    setSelectedLanguages(selectedLanguages);
  })
  .catch((error) => {
    logger.error("Could not load language state:", error);
  });

export const getDetectedLanguages = () => {
  const languages = new Set([...langsSelected, ...getCachedLanguageCodes()]);
  if (typeof document !== "undefined") {
    for (const element of document.querySelectorAll("[data-job-lang]")) {
      const code = element.getAttribute("data-job-lang");
      if (code) languages.add(code);
    }
  }
  return [...languages].sort();
};

export const setSearchJobIds = (ids) => {
  searchJobIds = ids;
};

export const pushSearchJobIds = (ids) => {
  searchJobIds = [...new Set([...searchJobIds, ...ids])];
};

export const getSignificantUrl = (href) => {
  try {
    const url = new URL(href);
    url.searchParams.delete("currentJobId");
    url.searchParams.delete("position");
    url.searchParams.delete("refId");
    return url.pathname + "?" + url.searchParams.toString();
  } catch (e) {
    return href;
  }
};

export const extractJobIds = (text) => {
  const ids = [];
  const matches = text.match(/\b\d{8,12}\b/g);
  if (matches) {
    matches.forEach((m) => {
      const numInt = parseInt(m, 10);
      if (numInt < 1600000000 || numInt > 1899999999) {
        ids.push(m);
      }
    });
  }
  const urnMatches = text.match(/(?:fsd_jobPosting|jobPosting|jobId)[^\d]*(\d{8,12})/g);
  if (urnMatches) {
    urnMatches.forEach((m) => {
      const numMatch = m.match(/\d{8,12}/);
      if (numMatch) {
        const num = numMatch[0];
        const numInt = parseInt(num, 10);
        if (numInt < 1600000000 || numInt > 1899999999) {
          ids.push(num);
        }
      }
    });
  }
  return [...new Set(ids)];
};

export const extractJobIdAnywhere = (card) => {
  const occId = card.getAttribute("data-occludable-job-id") || card.getAttribute("data-job-id");
  if (occId && /^\d{8,12}$/.test(occId)) return occId;

  const urn = card.getAttribute("data-entity-urn") || "";
  const urnMatch = urn.match(/(\d{8,12})/);
  if (urnMatch) return urnMatch[1];

  const links = card.querySelectorAll("a[href]");
  for (const link of links) {
    const href = link.getAttribute("href") || "";
    const match = href.match(
      /(?:currentJobId=|jobId\/|\/jobs\/view\/|\/jobs\/view[^\d]*?)(\d{8,12})/,
    );
    if (match) return match[1];
    const generalMatch = href.match(/\b(\d{8,12})\b/);
    if (generalMatch) return generalMatch[1];
  }

  const elementsToCheck = [card, ...card.querySelectorAll("*")];
  for (const el of elementsToCheck) {
    for (const attr of el.attributes) {
      if (attr.value) {
        const match = attr.value.match(/\b(\d{8,12})\b/);
        if (match) return match[1];
      }
    }
  }

  return null;
};

export const getJobIdFromCard = (card, searchJobIdsList) => {
  const occId = card.getAttribute("data-occludable-job-id") || card.getAttribute("data-job-id");
  if (occId && searchJobIdsList.includes(occId)) return occId;

  const urn = card.getAttribute("data-entity-urn") || "";
  for (const id of searchJobIdsList) {
    if (urn.includes(id)) return id;
  }

  const links = card.querySelectorAll("a[href]");
  for (const link of links) {
    const href = link.getAttribute("href") || "";
    for (const id of searchJobIdsList) {
      if (href.includes(id)) return id;
    }
  }

  const elementsToCheck = [card, ...card.querySelectorAll("*")];
  for (const el of elementsToCheck) {
    for (const attr of el.attributes) {
      if (attr.value) {
        for (const id of searchJobIdsList) {
          if (attr.value.includes(id)) return id;
        }
      }
    }
  }

  return extractJobIdAnywhere(card);
};

export const updatePostingLang = (postingTitle, lang) => {
  if (!postingTitle || !lang) return false;

  const rawText = postingTitle.innerText || postingTitle.textContent || "";
  if (!rawText.trim()) {
    return false;
  }

  let cleanText = rawText.split("\n")[0].trim();
  cleanText = cleanText.replace(/^[A-Z]{2,3}\s*·\s*/, "").replace(/\s*\(Verified job\)$/, "");
  if (!cleanText) return false;

  if (postingTitle.getAttribute("data-lang-tagged") === lang) {
    return true;
  }

  const expectedPrefix = `${lang.toUpperCase()} · `;
  const existingTag = postingTitle.querySelector(".linkedin-lang-tag");
  if (existingTag) {
    existingTag.textContent = expectedPrefix;
  } else {
    const tagSpan = document.createElement("span");
    tagSpan.className = "linkedin-lang-tag";
    tagSpan.style.fontWeight = "bold";
    tagSpan.style.color = "#0a66c2";
    tagSpan.textContent = expectedPrefix;
    postingTitle.insertBefore(tagSpan, postingTitle.firstChild);
  }

  postingTitle.setAttribute("data-lang-tagged", lang);
  return true;
};

const CARD_TITLE_SELECTOR =
  "span._4da622bc, span[aria-hidden='true'], .job-card-list__title, a.job-card-container__link";

const CARD_METADATA_PATTERN =
  /^(?:posted\s+)?(?:just now|(?:\d+|an?)\s+(?:minute|hour|day|week|month|year)s?\s+ago)\b/i;

const getElementText = (el) => (el.innerText || el.textContent || "").trim();

// Cards contain several aria-hidden text wrappers (title, posted date, etc.).
// Tag only the longest candidate so metadata never gets a language tag.
const findCardTitleElement = (card) => {
  let best = null;
  let bestLength = 0;
  for (const el of card.querySelectorAll(CARD_TITLE_SELECTOR)) {
    const text = getElementText(el);
    if (!text || text.length > 150) continue;
    if (/Applied|Saved|Viewed|reposted/i.test(text)) continue;
    if (CARD_METADATA_PATTERN.test(text.replace(/^[A-Z]{2,3}\s*·\s*/, ""))) continue;
    if (text.length > bestLength) {
      best = el;
      bestLength = text.length;
    }
  }
  return best;
};

const updateCardVisibility = (card, lang) => {
  const shouldHide = Boolean(lang) && langsSelected.length > 0 && !langsSelected.includes(lang);
  if (shouldHide) {
    card.style.setProperty("display", "none", "important");
    card.setAttribute("data-linkedin-filter-hidden", "true");
  } else if (card.hasAttribute("data-linkedin-filter-hidden")) {
    card.style.setProperty("display", "", "");
    card.removeAttribute("data-linkedin-filter-hidden");
  }
};

const applyLanguageToCard = (card, lang) => {
  card.setAttribute("data-job-lang", lang);
  const titleEl = findCardTitleElement(card);
  if (titleEl) {
    titleEl.setAttribute("data-job-lang", lang);
    updatePostingLang(titleEl, lang);
  }
  updateCardVisibility(card, lang);
};

const requestJobDescription = (jobId) => {
  if (requestedJobIds.has(jobId)) return;
  requestedJobIds.add(jobId);
  try {
    const request = browser.runtime.sendMessage({ type: "fetchJobDescription", jobId });
    if (request?.catch) {
      request.catch(() => requestedJobIds.delete(jobId));
    }
  } catch {
    requestedJobIds.delete(jobId);
  }
};

const getCardJobIdSignature = (card) =>
  card.getAttribute("data-occludable-job-id") ||
  card.getAttribute("data-job-id") ||
  card.getAttribute("data-entity-urn") ||
  "";

const resolveJobId = (card, fallbackJobId) => {
  const signature = getCardJobIdSignature(card);
  const cached = resolvedJobIds.get(card);
  if (cached && cached.signature === signature) return cached.jobId;

  const extractedJobId = getJobIdFromCard(card, searchJobIds);
  const jobId = extractedJobId || fallbackJobId || null;
  if (extractedJobId) {
    resolvedJobIds.set(card, { signature, jobId: extractedJobId });
  }
  if (jobId && !searchJobIds.includes(jobId)) {
    searchJobIds.push(jobId);
  }
  return jobId;
};

export const clearCardEffects = () => {
  document.querySelectorAll(".linkedin-lang-tag").forEach((tag) => tag.remove());
  document.querySelectorAll("[data-lang-tagged]").forEach((el) => {
    el.removeAttribute("data-lang-tagged");
  });
  document.querySelectorAll("[data-job-lang]").forEach((el) => {
    el.removeAttribute("data-job-lang");
  });
  document.querySelectorAll("[data-linkedin-filter-id]").forEach((el) => {
    el.removeAttribute("data-linkedin-filter-id");
  });
  document.querySelectorAll("[data-linkedin-filter-hidden]").forEach((el) => {
    el.style.setProperty("display", "", "");
    el.removeAttribute("data-linkedin-filter-hidden");
  });

  jobCardMap.clear();
  cachedJobDescriptions.clear();
  resolvedJobIds = new WeakMap();
  searchJobIds = [];
  requestedJobIds.clear();
};

export const findJobCard = (postingId) => {
  if (jobCardMap.has(postingId)) {
    const cached = jobCardMap.get(postingId);
    if (
      cached &&
      document.body.contains(cached) &&
      !cached.closest(
        'header, .global-nav, #global-nav, nav[class*="global-nav"], nav, #primaryNavLinksComponentRef, [componentkey*="primaryNav"], .jobs-search__job-details, .scaffold-layout__detail, div[class*="job-details"], aside, div[class*="job-view"]',
      )
    ) {
      return cached;
    }
    jobCardMap.delete(postingId);
  }

  const resultsContainer =
    document.querySelector(
      ".scaffold-layout__list, .jobs-search-results-list, ul.jobs-search-results__list",
    ) || document.body;

  let el =
    resultsContainer.querySelector(`[data-linkedin-filter-id="${postingId}"]`) ||
    resultsContainer.querySelector(`li[data-occludable-job-id="${postingId}"]`) ||
    resultsContainer.querySelector(`[data-job-id="${postingId}"]`) ||
    resultsContainer.querySelector(`div[data-entity-urn*="${postingId}"]`) ||
    resultsContainer.querySelector(`a[href*="${postingId}"]`);

  if (
    el &&
    el.closest(
      'header, .global-nav, #global-nav, nav[class*="global-nav"], nav, #primaryNavLinksComponentRef, [componentkey*="primaryNav"], .jobs-search__job-details, .scaffold-layout__detail, div[class*="job-details"], aside, div[class*="job-view"]',
    )
  ) {
    el = null;
  }

  let card = null;
  if (el) {
    card = el.closest(
      'li[data-occludable-job-id], li.jobs-search-results__list-item, [componentkey*="job-card"], div[class*="job-card-container"], div[class*="job-card-list"], article, .scaffold-layout__list-item',
    );
    if (
      card &&
      card.closest(
        'header, .global-nav, #global-nav, nav[class*="global-nav"], nav, #primaryNavLinksComponentRef, [componentkey*="primaryNav"], .jobs-search__job-details, .scaffold-layout__detail, div[class*="job-details"], aside, div[class*="job-view"]',
      )
    ) {
      card = null;
    }
  }

  if (
    (!card || card === document.body || card === document.documentElement || card.id === "root") &&
    searchJobIds.length > 0
  ) {
    const idx = searchJobIds.indexOf(postingId);
    if (idx !== -1) {
      const candidates = Array.from(
        resultsContainer.querySelectorAll(
          'li[data-occludable-job-id], li.jobs-search-results__list-item, .job-card-container, article, .scaffold-layout__list-item, div[class*="job-card-container"]',
        ),
      ).filter((node) => {
        if (node.id === "root" || node === document.body || node === document.documentElement)
          return false;
        if (
          node.closest(
            'header, .global-nav, #global-nav, nav[class*="global-nav"], nav, #primaryNavLinksComponentRef, [componentkey*="primaryNav"], .jobs-search__job-details, .scaffold-layout__detail, div[class*="job-details"], aside, div[class*="job-view"]',
          )
        ) {
          return false;
        }
        return true;
      });
      if (candidates[idx]) {
        card = candidates[idx];
      }
    }
  }

  if (!card || card === document.body || card === document.documentElement || card.id === "root") {
    return null;
  }

  card.setAttribute("data-linkedin-filter-id", postingId);
  memoSet(jobCardMap, postingId, card, MAX_MEMO_SIZE);
  return card;
};

export const applyPostingToDOM = async (posting) => {
  if (!isSearchResultsPage()) return false;
  await stateReady;

  const postingId = posting.entityUrn?.split(":")[3];
  if (!postingId) return false;
  const lang = await detectLanguage(posting.description);
  if (!lang) {
    return false;
  }
  setCachedLanguage(postingId, lang);

  const jobLi = findJobCard(postingId);
  if (!jobLi) {
    return false;
  }

  applyLanguageToCard(jobLi, lang);
  return true;
};

export const processPosting = async (posting) => {
  if (!isSearchResultsPage()) return;
  const postingId = posting.entityUrn?.split(":")[3];
  if (postingId) {
    cachedJobDescriptions.set(postingId, posting);
  }
  await applyPostingToDOM(posting);
};

let processAllCardsCount = 0;
const reasonCounts = Object.create(null);
let activeScan = null;
let pendingReason = null;
let coalescedScans = 0;

const runProcessAllCards = async (reason) => {
  if (!isSearchResultsPage()) return;
  const scanId = ++processAllCardsCount;
  const startedAt = DEBUG ? performance.now() : 0;
  await stateReady;

  const resultsContainer =
    document.querySelector(
      ".scaffold-layout__list, .jobs-search-results-list, ul.jobs-search-results__list",
    ) || document.body;
  const titleEls = Array.from(resultsContainer.querySelectorAll(CARD_TITLE_SELECTOR)).filter(
    (el) => {
      if (el.id === "root" || el === document.body || el === document.documentElement) return false;
      if (
        el.closest(
          'header, .global-nav, #global-nav, nav[class*="global-nav"], nav, #primaryNavLinksComponentRef, [componentkey*="primaryNav"], .jobs-search__job-details, .scaffold-layout__detail, div[class*="job-details"], aside, div[class*="job-view"]',
        )
      ) {
        return false;
      }
      const text = el.innerText || el.textContent || "";
      if (/Applied|Saved|Viewed|reposted/i.test(text) && text.length > 50) return false;
      return true;
    },
  );

  const seenCards = new Set();
  let cardIndex = 0;

  for (const titleEl of titleEls) {
    const displayCard =
      titleEl.closest(
        'li[data-occludable-job-id], li.jobs-search-results__list-item, [componentkey*="job-card"], div[class*="job-card-container"], div[class*="job-card-list"], article, .scaffold-layout__list-item',
      ) || titleEl.parentElement;
    if (!displayCard) continue;
    if (
      displayCard.closest(
        'header, .global-nav, #global-nav, nav[class*="global-nav"], nav, #primaryNavLinksComponentRef, [componentkey*="primaryNav"], .jobs-search__job-details, .scaffold-layout__detail, div[class*="job-details"], aside, div[class*="job-view"]',
      )
    ) {
      continue;
    }
    // The selector matches several title elements inside the same card. Process
    // each card once per scan instead of repeating the work for every match.
    if (seenCards.has(displayCard)) continue;
    seenCards.add(displayCard);

    const index = cardIndex;
    cardIndex += 1;

    let lang = displayCard.getAttribute("data-job-lang") || titleEl.getAttribute("data-job-lang");
    if (lang) {
      applyLanguageToCard(displayCard, lang);
      continue;
    }

    const jobId = resolveJobId(displayCard, searchJobIds[index]);
    if (!jobId) {
      updateCardVisibility(displayCard, null);
      continue;
    }

    lang = getCachedLanguage(jobId);

    if (!lang) {
      const posting = cachedJobDescriptions.get(jobId);
      if (posting) {
        lang = await detectLanguage(posting.description);
        if (lang) {
          setCachedLanguage(jobId, lang);
        }
      } else {
        requestJobDescription(jobId);
      }
    }

    if (lang) {
      applyLanguageToCard(displayCard, lang);
    } else {
      updateCardVisibility(displayCard, null);
    }
  }

  if (DEBUG) {
    reasonCounts[reason] = (reasonCounts[reason] ?? 0) + 1;
    logger.log("[perf] processAllCards", {
      reason,
      scanId,
      cards: seenCards.size,
      titleEls: titleEls.length,
      elapsedMs: Math.round(performance.now() - startedAt),
      searchJobIds: searchJobIds.length,
      cachedDescriptions: cachedJobDescriptions.size,
      detectionCalls: detectionStats.calls,
      detectionCacheHits: detectionStats.cacheHits,
      coalescedScans,
      reasonCounts: { ...reasonCounts },
    });
  }
};

// Only one scan runs at a time. Calls made while a scan is in flight are folded
// into a single trailing scan instead of stacking up.
export const processAllCards = (reason = "unknown") => {
  if (activeScan) {
    if (DEBUG) coalescedScans += 1;
    pendingReason = reason;
    return activeScan;
  }

  activeScan = runProcessAllCards(reason)
    .catch((error) => {
      logger.error("Could not process job cards:", error);
    })
    .finally(() => {
      activeScan = null;
      if (pendingReason) {
        const nextReason = pendingReason;
        pendingReason = null;
        processAllCards(nextReason);
      }
    });

  return activeScan;
};

export const processBatchJob = async (data) => {
  if (!isSearchResultsPage()) return;
  logger.log(
    "Received batchJob for jobId:",
    data.jobId,
    "raw length:",
    data.description?.length ?? data.descriptionText?.length,
  );
  // The RSC endpoint returns a React Server Components stream that has to be
  // flattened first. Plain-text descriptions are accepted too.
  const descriptionText = data.description || extractTextFromRsc(data.descriptionText || "");
  logger.log("Extracted description text length:", descriptionText.length);
  if (descriptionText.length < 50) {
    logger.log("Skipping empty or invalid description for jobId:", data.jobId);
    return;
  }
  const posting = {
    entityUrn: `urn:li:fsd_jobPosting:${data.jobId}`,
    description: descriptionText,
  };
  // Apply only the job that just arrived. Rescanning every card here made the
  // cost grow with the number of fetched descriptions on the page.
  await processPosting(posting);
};

export const processPrefetch = async (data) => {
  if (!isSearchResultsPage()) return;
  const postings = data.obj.included.filter(
    (obj) => obj.$type === "com.linkedin.voyager.dash.jobs.JobPosting",
  );
  await Promise.all(
    postings.map((pst) => {
      pst.description = pst.description.text;
      return processPosting(pst);
    }),
  );
};

export const processDefault = async (data) => {
  if (!isSearchResultsPage()) return;
  const posting = data.obj.included[0];
  posting.description = posting.descriptionText.text;
  await processPosting(posting);
};

export const processSearchJobIds = async (data) => {
  if (!isSearchResultsPage()) return;
  searchJobIds = data.jobIds;
  logger.log("Received searchJobIds:", searchJobIds.length);
  await processAllCards("searchJobIds");
};
