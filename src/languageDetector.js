import {
  EXCERPT_MAX_LENGTH,
  MAX_MEMO_SIZE,
  MIN_LANGUAGE_CONFIDENCE,
  RELIABLE_LANGUAGE_CONFIDENCE,
  logger,
} from "./constants.js";
import { normalizeLanguageCode } from "./languageCodes.js";

const langDetectionMemo = new Map();

// Lightweight diagnostics used by the debug build to see how much detection
// work a page actually triggers.
export const detectionStats = { calls: 0, cacheHits: 0 };

export const memoSet = (map, key, value, maxSize = MAX_MEMO_SIZE) => {
  if (map.size >= maxSize) {
    const firstKey = map.keys().next().value;
    map.delete(firstKey);
  }
  map.set(key, value);
};

const getExcerpt = (text) => {
  if (typeof text !== "string") return "";
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > EXCERPT_MAX_LENGTH
    ? normalized.slice(0, EXCERPT_MAX_LENGTH)
    : normalized;
};

export const pickLanguage = (result) => {
  const best = result?.languages?.[0];
  if (!best) return null;

  const percentage = Number(best.percentage);
  if (!Number.isFinite(percentage) || percentage < MIN_LANGUAGE_CONFIDENCE) {
    return null;
  }
  if (!result.isReliable && percentage < RELIABLE_LANGUAGE_CONFIDENCE) {
    return null;
  }
  return normalizeLanguageCode(best.language);
};

// Uses Firefox's built-in CLD2 detector. It runs locally and needs no
// permission, network request, or bundled language data.
export const detectLanguage = (text) => {
  const excerpt = getExcerpt(text);
  if (!excerpt) return Promise.resolve(null);

  const memoized = langDetectionMemo.get(excerpt);
  if (memoized) {
    detectionStats.cacheHits += 1;
    return memoized;
  }

  if (typeof browser === "undefined" || !browser.i18n?.detectLanguage) {
    return Promise.resolve(null);
  }

  detectionStats.calls += 1;
  const detection = Promise.resolve()
    .then(() => browser.i18n.detectLanguage(excerpt))
    .then(pickLanguage)
    .catch((error) => {
      logger.error("Language detection failed:", error);
      langDetectionMemo.delete(excerpt);
      return null;
    });

  memoSet(langDetectionMemo, excerpt, detection, MAX_MEMO_SIZE);
  return detection;
};

export const walkJson = (obj, texts) => {
  if (!obj) return;
  if (typeof obj === "string") {
    if (
      obj.length > 5 &&
      obj.includes(" ") &&
      !obj.startsWith("com.linkedin") &&
      !obj.startsWith("urn:") &&
      !obj.startsWith("$") &&
      !/^[a-f0-9]{10,}$/i.test(obj) &&
      !/^_/.test(obj) &&
      /[a-zA-Z]{3,}/.test(obj)
    ) {
      texts.push(obj);
    }
  } else if (Array.isArray(obj)) {
    for (const item of obj) {
      walkJson(item, texts);
    }
  } else if (typeof obj === "object") {
    for (const key of Object.keys(obj)) {
      if (
        key !== "className" &&
        key !== "observabilityIdentifier" &&
        key !== "componentId" &&
        key !== "sduiid" &&
        key !== "key" &&
        key !== "id"
      ) {
        walkJson(obj[key], texts);
      }
    }
  }
};

export const extractTextFromRsc = (text) => {
  const texts = [];
  const lines = text.split("\n");
  for (const line of lines) {
    const colonIndex = line.indexOf(":");
    if (colonIndex !== -1) {
      const jsonStr = line.substring(colonIndex + 1);
      try {
        const parsed = JSON.parse(jsonStr);
        walkJson(parsed, texts);
      } catch {
        // RSC lines are not always JSON; skip malformed ones.
      }
    }
  }
  if (texts.length === 0) {
    try {
      const parsed = JSON.parse(text);
      walkJson(parsed, texts);
    } catch {
      // The payload may be a plain-text description.
    }
  }
  return texts.join(" ");
};
