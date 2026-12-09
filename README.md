# ![logo](https://github.com/Denxeromeden/linkedin-language-filter/blob/main/icons/icon48.svg) LinkedIn jobs language filter

A Firefox extension for LinkedIn job search results. It detects the language of each job description, adds the detected language code to the job card, and lets you hide postings that do not match your selected languages.

**Firefox only.** The extension runs on LinkedIn job search pages and is currently distributed as a local build; it is not published on the Firefox Add-ons store.

## How to install?

1. Download the repository as a ZIP using **Code → Download ZIP** on GitHub, then extract it. Cloning the repository also works; downloading the ZIP is sufficient.
2. Build the extension by following the steps below. The generated `dist/` files are required and are not included in the ZIP.
3. Open `about:debugging#/runtime/this-firefox` in Firefox.
4. Press **Load Temporary Add-on** and select `manifest.json` from the extracted project directory.
5. Open [the LinkedIn jobs page](https://www.linkedin.com/jobs/search) and start using the extension.

The temporary add-on is removed when Firefox restarts. Load it again from `about:debugging` after restarting the browser.

## How to build from source

Requires Node.js `>=22.13.0` and npm. From the project directory, run:

1. Install the dependencies `npm ci`
2. Build the project with Webpack `npm run build`

The build generates `dist/main.js` and `dist/background.js`, which are required by the extension but are not included in the repository.

## Implementation

The background script intercepts requests for job posting data and passes them to the content script. The content script detects the language of each description with Firefox's built-in `browser.i18n.detectLanguage` (CLD2), tags the job card with the language code, and hides cards that do not match the selected languages. Detection runs locally; no job text is sent to a third party. Selected languages and detected language codes are cached in Firefox's extension storage so revisiting a page does not repeat the work.

![image](https://github.com/Denxeromeden/linkedin-language-filter/blob/main/assets/job-card.png)

Moreover, you can filter jobs using the language filter at the top

![image](https://github.com/Denxeromeden/linkedin-language-filter/blob/main/assets/nav-bar.png)

## Permissions and privacy

The extension asks only for the access it needs to filter LinkedIn job search results, and all processing happens on your device.

| Permission | Why it is needed |
| --- | --- |
| `storage` | Stores your selected languages and the detected-language cache in Firefox's local extension storage. |
| `webRequest` | Watches LinkedIn search-result and GraphQL responses on `www.linkedin.com` to find job IDs, and adds a missing `Referer` header where LinkedIn requires one for its API responses. |
| `webRequestBlocking` | Required by Firefox for the blocking `webRequest` listeners above. Intercepted responses are passed through unchanged. |
| `webRequestFilterResponse` | Firefox permission that lets those listeners read response bodies so job IDs can be extracted. Bodies are not stored or sent anywhere. |
| `cookies` | Reads only the `JSESSIONID` cookie for `https://www.linkedin.com` and uses it as a CSRF token for description requests. The value is never logged or saved. |
| Host access (`https://www.linkedin.com/*`) | Limits every background listener and network request to `www.linkedin.com`. |

Privacy stance:

- No analytics, telemetry, ads, or third-party servers. The extension does not contain remote code.
- Language detection runs locally with Firefox's built-in `browser.i18n.detectLanguage` (CLD2); job text is never sent to a third party.
- Job descriptions are requested from LinkedIn using your existing session, the same as the page would, and are kept only in the background script's memory for the browser session. They are never persisted and never sent to a third party.
- The extension only runs on LinkedIn job search pages and only caches language results in local extension storage.
- There are no `web_accessible_resources`, so no extension files are exposed to web pages.
