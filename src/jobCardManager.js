import { logger, MAX_MEMO_SIZE, isSearchResultsPage } from "./constants.js";
import { memoSet, detectLanguageMemoized, extractTextFromRsc } from "./languageDetector.js";

export const jobCardMap = new Map();
export const cachedJobDescriptions = [];
export const langsSelected = (() => {
  try {
    const saved = localStorage.getItem("linkedin_filter_langs");
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore malformed saved preferences and fall back to no filters.
  }
  return [];
})();
export let searchJobIds = [];
export const requestedJobIds = new Set();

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
  if (!postingTitle) return false;

  const rawText = postingTitle.innerText || postingTitle.textContent || "";
  if (!rawText.trim()) {
    return false;
  }

  let cleanText = rawText.split("\n")[0].trim();
  cleanText = cleanText.replace(/^[A-Z]{3}\s*·\s*/, "").replace(/\s*\(Verified job\)$/, "");
  if (!cleanText) return false;

  if (postingTitle.getAttribute("data-lang-tagged") === lang) {
    return true;
  }

  const expectedPrefix = lang + " · ";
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
    if (CARD_METADATA_PATTERN.test(text.replace(/^[A-Z]{3}\s*·\s*/, ""))) continue;
    if (text.length > bestLength) {
      best = el;
      bestLength = text.length;
    }
  }
  return best;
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
  cachedJobDescriptions.length = 0;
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

export const applyPostingToDOM = (posting) => {
  if (!isSearchResultsPage()) return false;
  const lang = detectLanguageMemoized(posting.description);
  if (!lang) {
    return false;
  }
  const postingId = posting.entityUrn.split(":")[3];

  const jobLi = findJobCard(postingId);
  if (!jobLi) {
    return false;
  }

  jobLi.setAttribute("data-job-lang", lang);
  const titleEl = findCardTitleElement(jobLi);
  if (titleEl) {
    titleEl.setAttribute("data-job-lang", lang);
    updatePostingLang(titleEl, lang);
  }

  if (lang !== null && langsSelected.length !== 0 && !langsSelected.includes(lang)) {
    jobLi.style.setProperty("display", "none", "important");
    jobLi.setAttribute("data-linkedin-filter-hidden", "true");
  } else if (jobLi.hasAttribute("data-linkedin-filter-hidden")) {
    jobLi.style.setProperty("display", "", "");
    jobLi.removeAttribute("data-linkedin-filter-hidden");
  }
  return true;
};

export const processPosting = (posting) => {
  if (!isSearchResultsPage()) return;
  if (!cachedJobDescriptions.some((p) => p.entityUrn === posting.entityUrn)) {
    cachedJobDescriptions.push(posting);
  }
  applyPostingToDOM(posting);
};

export const processAllCards = () => {
  if (!isSearchResultsPage()) return;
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

  titleEls.forEach((titleEl, index) => {
    const displayCard =
      titleEl.closest(
        'li[data-occludable-job-id], li.jobs-search-results__list-item, [componentkey*="job-card"], div[class*="job-card-container"], div[class*="job-card-list"], article, .scaffold-layout__list-item',
      ) || titleEl.parentElement;
    if (!displayCard) return;
    if (
      displayCard.closest(
        'header, .global-nav, #global-nav, nav[class*="global-nav"], nav, #primaryNavLinksComponentRef, [componentkey*="primaryNav"], .jobs-search__job-details, .scaffold-layout__detail, div[class*="job-details"], aside, div[class*="job-view"]',
      )
    ) {
      return;
    }

    let lang = displayCard.getAttribute("data-job-lang") || titleEl.getAttribute("data-job-lang");
    let jobId =
      getJobIdFromCard(displayCard, searchJobIds) || getJobIdFromCard(titleEl, searchJobIds);
    if (!jobId && searchJobIds[index]) {
      jobId = searchJobIds[index];
    }
    if (!jobId) {
      jobId = extractJobIdAnywhere(displayCard) || extractJobIdAnywhere(titleEl);
    }
    if (jobId && !searchJobIds.includes(jobId)) {
      searchJobIds.push(jobId);
    }

    if (!lang && jobId) {
      const posting = cachedJobDescriptions.find(
        (p) => p.entityUrn === `urn:li:fsd_jobPosting:${jobId}`,
      );
      if (posting) {
        lang = detectLanguageMemoized(posting.description);
        if (lang) {
          displayCard.setAttribute("data-job-lang", lang);
          titleEl.setAttribute("data-job-lang", lang);
        }
      } else {
        if (!requestedJobIds.has(jobId)) {
          requestedJobIds.add(jobId);
          try {
            browser.runtime
              .sendMessage({ type: "fetchJobDescription", jobId: jobId })
              .catch(() => {});
          } catch {
            // Ignore messaging failures; the next render pass will retry.
          }
        }
      }
    }

    if (lang !== null && langsSelected.length !== 0 && !langsSelected.includes(lang)) {
      if (!displayCard.hasAttribute("data-linkedin-filter-hidden")) {
        displayCard.style.setProperty("display", "none", "important");
        displayCard.setAttribute("data-linkedin-filter-hidden", "true");
      }
    } else if (displayCard.hasAttribute("data-linkedin-filter-hidden")) {
      displayCard.style.setProperty("display", "", "");
      displayCard.removeAttribute("data-linkedin-filter-hidden");
    }

    if (lang) {
      const cardTitleEl = findCardTitleElement(displayCard);
      if (cardTitleEl) {
        cardTitleEl.setAttribute("data-job-lang", lang);
        updatePostingLang(cardTitleEl, lang);
      }
    }
  });
};

export const processBatchJob = (data) => {
  if (!isSearchResultsPage()) return;
  logger.log(
    "Received batchJob for jobId:",
    data.jobId,
    "source:",
    data.description ? "voyager" : "rsc",
    "raw length:",
    data.description?.length ?? data.descriptionText?.length,
  );
  // The Voyager fallback returns plain text; the RSC endpoint returns a
  // React Server Components stream that has to be flattened first.
  const descriptionText = data.description || extractTextFromRsc(data.descriptionText || "");
  logger.log(
    "Extracted description text length:",
    descriptionText.length,
    "preview:",
    descriptionText.substring(0, 100),
  );
  if (descriptionText.length < 50) {
    logger.log("Skipping empty or invalid description for jobId:", data.jobId);
    return;
  }
  const posting = {
    entityUrn: `urn:li:fsd_jobPosting:${data.jobId}`,
    description: descriptionText,
  };
  if (!cachedJobDescriptions.some((p) => p.entityUrn === posting.entityUrn)) {
    cachedJobDescriptions.push(posting);
  }
  processAllCards();
};

export const processPrefetch = (data) => {
  if (!isSearchResultsPage()) return;
  const postings = data.obj.included.filter(
    (obj) => obj.$type === "com.linkedin.voyager.dash.jobs.JobPosting",
  );
  postings.forEach((pst) => {
    pst.description = pst.description.text;
    processPosting(pst);
  });
};

export const processDefault = (data) => {
  if (!isSearchResultsPage()) return;
  const posting = data.obj.included[0];
  posting.description = posting.descriptionText.text;
  processPosting(posting);
};

export const processSearchJobIds = (data) => {
  if (!isSearchResultsPage()) return;
  searchJobIds = data.jobIds;
  logger.log("Received searchJobIds:", searchJobIds.length);
  processAllCards();
};
