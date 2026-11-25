const LANGUAGE_CODE_PATTERN = /^[a-z]{2,3}$/;
const UNKNOWN_LANGUAGE_CODES = new Set(["un", "und", "mul", "zxx", "mis"]);

// CLD2 returns BCP-47 codes such as "en", "pt-BR", or "zh-Hans". The filter
// works with the primary subtag so a language is not split into several
// options that mean the same thing to the user.
export const normalizeLanguageCode = (code) => {
  if (typeof code !== "string") return null;
  const primary = code.trim().toLowerCase().split("-")[0];
  return LANGUAGE_CODE_PATTERN.test(primary) && !UNKNOWN_LANGUAGE_CODES.has(primary)
    ? primary
    : null;
};

let displayNames;

const getDisplayNames = () => {
  if (displayNames !== undefined) return displayNames;
  try {
    const locale =
      typeof navigator !== "undefined" && navigator.language ? navigator.language : "en";
    displayNames = new Intl.DisplayNames([locale, "en"], { type: "language" });
  } catch {
    displayNames = null;
  }
  return displayNames;
};

export const getLanguageName = (code) => {
  const normalized = normalizeLanguageCode(code);
  if (!normalized) return String(code ?? "");
  try {
    return getDisplayNames()?.of(normalized) || normalized.toUpperCase();
  } catch {
    return normalized.toUpperCase();
  }
};
