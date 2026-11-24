import LanguageDetect from "languagedetect";
import {
  MAX_MEMO_SIZE,
  EXCERPT_START_OFFSET,
  EXCERPT_LENGTH,
  EXCERPT_MAX_LENGTH,
} from "./constants.js";

export const lngDetector = new LanguageDetect();
lngDetector.setLanguageType("iso3"); // ENG, FIN, etc

const langDetectionMemo = new Map();

export const memoSet = (map, key, value, maxSize = MAX_MEMO_SIZE) => {
  if (map.size >= maxSize) {
    const firstKey = map.keys().next().value;
    map.delete(firstKey);
  }
  map.set(key, value);
};

export const detectLanguageMemoized = (text) => {
  if (!text) return null;
  let excerpt = text;
  if (text.length > EXCERPT_MAX_LENGTH) {
    const start = Math.min(EXCERPT_START_OFFSET, Math.floor(text.length / 4));
    const length = EXCERPT_LENGTH;
    excerpt = text.substring(start, start + length);
  }
  if (langDetectionMemo.has(excerpt)) {
    return langDetectionMemo.get(excerpt);
  }
  const detections = lngDetector.detect(excerpt);
  let lang = null;
  if (detections && detections.length > 0) {
    lang = detections[0][0].toUpperCase();
  }
  memoSet(langDetectionMemo, excerpt, lang, MAX_MEMO_SIZE);
  return lang;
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
