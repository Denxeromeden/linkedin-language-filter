import languages from "./languagesISO3.js";
import { lngDetector } from "./languageDetector.js";
import { isSearchResultsPage } from "./constants.js";
import { langsSelected, processAllCards, clearCardEffects } from "./jobCardManager.js";

// querySelector shortcut
const qr = (selector) => document.querySelector(selector);

let isAddingButton = false;
let outsideClickHandler = null;

// Adds language selector to the filters bar
export const buttonAdder = async () => {
  if (!isSearchResultsPage()) return;
  if (isAddingButton) return;
  if (qr("#searchFilter_lang") !== null) return;

  const filtersBar = qr("#JobsSearchFilters") || qr(".search-reusables__filters-bar");
  if (!filtersBar) {
    setTimeout(buttonAdder, 500);
    return;
  }

  if (filtersBar.closest("header, .global-nav, #global-nav, nav[class*='global-nav']")) {
    return;
  }

  const filterList =
    filtersBar.querySelector("div[role='radiogroup']") ||
    filtersBar.querySelector("nav") ||
    filtersBar;
  if (!filterList) {
    setTimeout(buttonAdder, 500);
    return;
  }

  if (filterList.closest("header, .global-nav, #global-nav, nav[class*='global-nav']")) {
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

    const ul = qr("#lang-options-container");
    if (ul) {
      lngDetector.getLanguages().forEach((lang, ind) => {
        const langCode = languages[lang];
        const langFormatted = lang[0].toUpperCase() + lang.slice(1);
        const isChecked = langsSelected.includes(langCode) ? "checked" : "";
        ul.insertAdjacentHTML(
          "beforeend",
          `
        <li style="display: flex; align-items: center; padding: 6px 8px; cursor: pointer;">
          <input name="lang-filter-value" id="lang-${ind}" type="checkbox" value="${langCode}" ${isChecked} style="margin-right: 8px; cursor: pointer;">
          <label for="lang-${ind}" style="cursor: pointer; font-size: 14px; color: rgba(0,0,0,0.9); width: 100%;">
            ${langFormatted}
          </label>
        </li>
        `,
        );
      });
    }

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
        processAllCards();
        hideSelectorOptions();
      });
    }

    const filterBtn = qr("#searchFilter_lang");
    if (filterBtn && dropdown) {
      filterBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const isVisible = dropdown.style.display === "block";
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

    const countEl = qr("#langsCount");
    const filterBtnEl = qr("#searchFilter_lang");
    if (langsSelected.length > 0) {
      if (countEl) {
        countEl.innerText = langsSelected.length;
        countEl.style.display = "inline-flex";
      }
      if (filterBtnEl) {
        filterBtnEl.classList.add("artdeco-pill--selected");
        filterBtnEl.style.borderColor = "#0a66c2";
        filterBtnEl.style.background = "#eef3f8";
      }
      processAllCards();
    }

    document.querySelectorAll("input[name='lang-filter-value']").forEach((el) => {
      el.addEventListener("change", (e) => {
        const lang = e.target.value;
        if (langsSelected.includes(lang)) {
          langsSelected.splice(langsSelected.indexOf(lang), 1);
        } else {
          langsSelected.push(lang);
        }
        localStorage.setItem("linkedin_filter_langs", JSON.stringify(langsSelected));
        const countEl = qr("#langsCount");
        const filterBtnEl = qr("#searchFilter_lang");
        if (langsSelected.length > 0) {
          if (countEl) {
            countEl.innerText = langsSelected.length;
            countEl.style.display = "inline-flex";
          }
          if (filterBtnEl) {
            filterBtnEl.classList.add("artdeco-pill--selected");
            filterBtnEl.style.borderColor = "#0a66c2";
            filterBtnEl.style.background = "#eef3f8";
          }
        } else {
          if (countEl) countEl.style.display = "none";
          if (filterBtnEl) {
            filterBtnEl.classList.remove("artdeco-pill--selected");
            filterBtnEl.style.borderColor = "rgba(0,0,0,0.15)";
            filterBtnEl.style.background = "#fff";
          }
        }
        processAllCards();
      });
    });
  } finally {
    isAddingButton = false;
  }
};

export const teardownPageEffects = () => {
  if (outsideClickHandler) {
    document.removeEventListener("click", outsideClickHandler);
    outsideClickHandler = null;
  }
  qr("#linkedin-lang-filter-root")?.remove();
  qr("#searchFilter_lang")?.remove();
  clearCardEffects();
};
