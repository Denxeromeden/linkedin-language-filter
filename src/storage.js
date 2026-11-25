import { LANGUAGE_CACHE_WRITE_DELAY, MAX_CACHED_LANGUAGES, logger } from "./constants.js";
import { normalizeLanguageCode } from "./languageCodes.js";

const SELECTED_LANGUAGES_KEY = "selectedLanguages";
const DETECTED_LANGUAGES_KEY = "detectedLanguages";

const detectedLanguages = new Map();
let statePromise = null;
let saveTimer = null;

const getStorageArea = () => {
  try {
    return typeof browser !== "undefined" ? (browser.storage?.local ?? null) : null;
  } catch {
    return null;
  }
};

const normalizeLanguageList = (value) => {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(normalizeLanguageCode).filter(Boolean))];
};

const load = async () => {
  const storage = getStorageArea();
  if (!storage) return { selectedLanguages: [] };

  try {
    const stored = await storage.get([SELECTED_LANGUAGES_KEY, DETECTED_LANGUAGES_KEY]);
    const data = stored && typeof stored === "object" ? stored : {};
    const selectedLanguages = normalizeLanguageList(data[SELECTED_LANGUAGES_KEY]);

    const cached = data[DETECTED_LANGUAGES_KEY];
    if (cached && typeof cached === "object" && !Array.isArray(cached)) {
      for (const [jobId, code] of Object.entries(cached)) {
        const language = normalizeLanguageCode(code);
        if (/^\d{8,12}$/.test(jobId) && language) {
          detectedLanguages.set(jobId, language);
        }
      }
    }

    return { selectedLanguages };
  } catch (error) {
    logger.error("Could not load saved language state:", error);
    return { selectedLanguages: [] };
  }
};

export const loadState = () => {
  if (!statePromise) statePromise = load();
  return statePromise;
};

export const saveSelectedLanguages = (languages) => {
  const storage = getStorageArea();
  if (!storage) return;
  Promise.resolve(
    storage.set({ [SELECTED_LANGUAGES_KEY]: normalizeLanguageList(languages) }),
  ).catch((error) => logger.error("Could not save language selection:", error));
};

export const getCachedLanguage = (jobId) => detectedLanguages.get(String(jobId)) ?? null;

export const getCachedLanguageCodes = () => [...new Set(detectedLanguages.values())];

export const flushLanguageCache = () => {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const storage = getStorageArea();
  if (!storage) return;
  Promise.resolve(
    storage.set({ [DETECTED_LANGUAGES_KEY]: Object.fromEntries(detectedLanguages) }),
  ).catch((error) => logger.error("Could not save detected languages:", error));
};

export const setCachedLanguage = (jobId, code) => {
  const language = normalizeLanguageCode(code);
  if (!language) return;
  const key = String(jobId);
  // Re-insert so the oldest entry is always the least recently updated.
  detectedLanguages.delete(key);
  detectedLanguages.set(key, language);
  while (detectedLanguages.size > MAX_CACHED_LANGUAGES) {
    detectedLanguages.delete(detectedLanguages.keys().next().value);
  }
  if (!saveTimer) {
    saveTimer = setTimeout(flushLanguageCache, LANGUAGE_CACHE_WRITE_DELAY);
  }
};

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushLanguageCache);
}
