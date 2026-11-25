import { getLanguageName } from "./languageCodes.js";
import { isSearchResultsPage, logger } from "./constants.js";
import {
  getDetectedLanguages,
  langsSelected,
  processAllCards,
  clearCardEffects,
  stateReady,
} from "./jobCardManager.js";
import { saveSelectedLanguages } from "./storage.js";

// querySelector shortcut
const qr = (selector) => document.querySelector(selector);

let isAddingButton = false;
let outsideClickHandler = null;
let pillWatchdog = null;

// Only the global navigation must be rejected. The filter bar's own <nav> is a
// valid insertion target, so this deliberately does not match a bare `nav`.
const GLOBAL_NAV_SELECTOR = "header, .global-nav, #global-nav, [componentkey*='primaryNav']";

const getFiltersBar = () => qr("#JobsSearchFilters") || qr(".search-reusables__filters-bar");

const getFilterList = (filtersBar) =>
  filtersBar.querySelector("div[role='radiogroup']") ||
  filtersBar.querySelector("ul") ||
  filtersBar;

const ensurePill = () => {
  if (!isSearchResultsPage()) return;
  if (qr("#searchFilter_lang") !== null) return;
  buttonAdder();
};

// LinkedIn replaces the filter bar on re-render, which removes the injected
// pill. Re-add it if it disappears.
const startPillWatchdog = () => {
  if (pillWatchdog) return;
  pillWatchdog = setInterval(ensurePill, 1000);
};

const processCards = () => {
  processAllCards("ui").catch((error) => {
    logger.error("Could not process job cards:", error);
  });
};

const updateFilterButtonState = () => {
  const countEl = qr("#langsCount");
  const filterBtnEl = qr("#searchFilter_lang");
  const hasSelection = langsSelected.length > 0;

  if (countEl) {
    countEl.innerText = hasSelection ? String(langsSelected.length) : "";
    countEl.style.display = hasSelection ? "inline-flex" : "none";
  }
  if (filterBtnEl) {
    filterBtnEl.classList.toggle("artdeco-pill--selected", hasSelection);
    filterBtnEl.style.borderColor = hasSelection ? "#0a66c2" : "rgba(0, 0, 0, 0.15)";
    filterBtnEl.style.background = hasSelection ? "#eef3f8" : "#fff";
  }
};

const renderLanguageOptions = () => {
  const ul = qr("#lang-options-container");
  if (!ul) return;

  const languages = getDetectedLanguages().sort((a, b) =>
    getLanguageName(a).localeCompare(getLanguageName(b)),
  );
  if (languages.length === 0) {
    const empty = document.createElement("li");
    empty.style.padding = "6px 8px";
    empty.style.fontSize = "14px";
    empty.style.color = "rgba(0, 0, 0, 0.6)";
    empty.textContent = "No languages detected yet";
    ul.replaceChildren(empty);
    return;
  }

  ul.replaceChildren(
    ...languages.map((code) => {
      const li = document.createElement("li");
      li.style.cssText = "display: flex; align-items: center; padding: 6px 8px; cursor: pointer;";

      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = "lang-filter-value";
      input.id = `lang-${code}`;
      input.value = code;
      input.checked = langsSelected.includes(code);
      input.style.cssText = "margin-right: 8px; cursor: pointer;";

      const label = document.createElement("label");
      label.htmlFor = input.id;
      label.style.cssText =
        "cursor: pointer; font-size: 14px; color: rgba(0, 0, 0, 0.9); width: 100%;";
      label.textContent = getLanguageName(code);

      li.append(input, label);
      return li;
    }),
  );
};

const onLanguageChange = (event) => {
  const input = event.target.closest("input[name='lang-filter-value']");
  if (!input) return;

  const language = input.value;
  if (input.checked) {
    if (!langsSelected.includes(language)) langsSelected.push(language);
  } else {
    const index = langsSelected.indexOf(language);
    if (index !== -1) langsSelected.splice(index, 1);
  }

  saveSelectedLanguages(langsSelected);
  updateFilterButtonState();
  processCards();
};

// Adds language selector to the filters bar
export const buttonAdder = async () => {
  if (!isSearchResultsPage()) return;
  if (isAddingButton) return;
  if (qr("#searchFilter_lang") !== null) return;

  await stateReady;
  if (!isSearchResultsPage()) return;

  const filtersBar = getFiltersBar();
  if (!filtersBar) {
    setTimeout(buttonAdder, 500);
    return;
  }

  const filterList = getFilterList(filtersBar);
  if (filtersBar.closest(GLOBAL_NAV_SELECTOR) || filterList.closest(GLOBAL_NAV_SELECTOR)) {
    setTimeout(buttonAdder, 500);
    return;
  }

  if (qr("#searchFilter_lang") !== null) return;

  isAddingButton = true;
  try {
    const data = await fetch(browser.runtime.getURL("./src/langSelector.html"));
    const selectorHTML = await data.text();
    if (!isSearchResultsPage()) return;
    if (qr("#searchFilter_lang") !== null) return;

    const wrapper = document.createElement("div");
    wrapper.id = "linkedin-lang-filter-root";
    wrapper.className = "e7a47a56 _1d9c1239";
    wrapper.setAttribute("data-display-contents", "true");
    wrapper.style.display = "inline-flex";
    wrapper.style.alignItems = "center";
    wrapper.style.marginRight = "8px";
    wrapper.innerHTML = selectorHTML;

    const learnMoreBtn = Array.from(filterList.querySelectorAll("button")).find((btn) =>
      btn.textContent.trim().includes("Learn more"),
    );
    const learnMoreWrapper = learnMoreBtn
      ? learnMoreBtn.closest("div.e7a47a56") || learnMoreBtn.parentElement
      : null;

    if (learnMoreWrapper && learnMoreWrapper.parentNode === filterList) {
      filterList.insertBefore(wrapper, learnMoreWrapper);
    } else {
      filterList.appendChild(wrapper);
    }

    renderLanguageOptions();
    qr("#lang-options-container")?.addEventListener("change", onLanguageChange);

    const dropdown = qr("#lang-dropdown-panel");
    const hideSelectorOptions = () => {
      if (dropdown) dropdown.style.display = "none";
      const btn = qr("#searchFilter_lang");
      if (btn) btn.setAttribute("aria-expanded", "false");
    };

    const cancelBtn = qr("#lang_cancel");
    if (cancelBtn) cancelBtn.addEventListener("click", hideSelectorOptions);

    const showBtn = qr("#lang_show");
    if (showBtn) {
      showBtn.addEventListener("click", () => {
        processCards();
        hideSelectorOptions();
      });
    }

    const filterBtn = qr("#searchFilter_lang");
    if (filterBtn && dropdown) {
      filterBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const isVisible = dropdown.style.display === "block";
        if (!isVisible) renderLanguageOptions();
        dropdown.style.display = isVisible ? "none" : "block";
        filterBtn.setAttribute("aria-expanded", isVisible ? "false" : "true");
      });
    }

    if (outsideClickHandler) {
      document.removeEventListener("click", outsideClickHandler);
    }
    outsideClickHandler = (e) => {
      const container = qr("#searchFilter_lang")?.closest("div._1e5cedba");
      if (container && !container.contains(e.target)) {
        hideSelectorOptions();
      }
    };
    document.addEventListener("click", outsideClickHandler);

    updateFilterButtonState();
    startPillWatchdog();
    processCards();
  } catch (error) {
    logger.error("Could not add the language filter:", error);
  } finally {
    isAddingButton = false;
  }
};

export const teardownPageEffects = () => {
  if (outsideClickHandler) {
    document.removeEventListener("click", outsideClickHandler);
    outsideClickHandler = null;
  }
  if (pillWatchdog) {
    clearInterval(pillWatchdog);
    pillWatchdog = null;
  }
  qr("#linkedin-lang-filter-root")?.remove();
  qr("#searchFilter_lang")?.remove();
  clearCardEffects();
};
