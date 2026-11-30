import { vi } from "vitest";

export const createStorage = (initial = {}) => {
  const data = { ...initial };
  return {
    data,
    get: vi.fn(async (keys) => {
      if (Array.isArray(keys)) {
        return Object.fromEntries(
          keys
            .filter((key) => Object.prototype.hasOwnProperty.call(data, key))
            .map((key) => [key, data[key]]),
        );
      }
      if (typeof keys === "string") {
        return Object.prototype.hasOwnProperty.call(data, keys) ? { [keys]: data[keys] } : {};
      }
      return { ...data };
    }),
    set: vi.fn(async (values) => {
      Object.assign(data, values);
    }),
  };
};

export const createBrowserMock = ({
  selectedLanguages = [],
  detectedLanguages = {},
  detectLanguage,
  sendMessage,
  cookiesGet,
} = {}) => {
  const storage = createStorage({ selectedLanguages, detectedLanguages });
  const detectLanguageMock =
    detectLanguage ??
    vi.fn(async () => ({
      isReliable: true,
      languages: [{ language: "de", percentage: 95 }],
    }));
  const sendMessageMock = sendMessage ?? vi.fn(async () => ({}));

  return {
    browser: {
      storage: { local: storage },
      i18n: { detectLanguage: detectLanguageMock },
      runtime: {
        id: "test-extension",
        sendMessage: sendMessageMock,
        onMessage: { addListener: vi.fn() },
      },
      cookies: {
        get: cookiesGet ?? vi.fn(async () => null),
      },
    },
    storage,
    detectLanguage: detectLanguageMock,
    sendMessage: sendMessageMock,
  };
};

export const stubBrowser = (options) => {
  const mock = createBrowserMock(options);
  vi.stubGlobal("browser", mock.browser);
  return mock;
};
