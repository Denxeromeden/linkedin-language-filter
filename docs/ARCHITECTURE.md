# Architecture

This document describes how the Firefox extension processes LinkedIn job search results, from observing LinkedIn responses to tagging and filtering job cards. It follows the implementation in `src/`; the source code remains authoritative when LinkedIn changes its API or DOM.

## Data flow

```mermaid
flowchart TD
    A[LinkedIn job search page] --> B[Background webRequest listeners]
    B --> C[Read search and GraphQL response bodies]
    C --> D[Extract job IDs]
    D --> E[Send searchJobIds to the tab]
    D --> F[Fetch job descriptions from LinkedIn RSC endpoint]
    F --> G[Send batchJob to the tab]
    E --> H[Content-script job-card manager]
    G --> H
    I[DOM mutations, SPA routes, and results-container replacement] --> H
    H --> J[Extract description text]
    J --> K[Firefox browser.i18n.detectLanguage]
    K --> L[Cache detected language]
    L --> M[Tag card and apply selected-language filter]
    N[Language filter UI] --> M
```

The background script handles LinkedIn network traffic and description retrieval. The content script handles the page DOM, language detection, the filter UI, and card visibility. Communication between the two runs through Firefox extension messaging; job descriptions are not sent to an external service.

## 1. Interception

`src/background.js` installs the extension-wide `webRequest` listeners.

### Referer handling

A blocking `onBeforeSendHeaders` listener covers LinkedIn's `flagship-web` and Voyager API paths. When a request does not already have a `Referer` header, the listener adds `https://www.linkedin.com/jobs/search-results/`. Existing Referer headers are left intact. This is used for LinkedIn requests that reject extension-originated calls without a Referer.

### Search-result responses

A blocking `onHeadersReceived` listener watches these response URL patterns:

- `https://www.linkedin.com/jobs/search-results*`
- `https://www.linkedin.com/flagship-web/jobs/search-results*`

It reads the response body with `filterResponseData`, accumulates the UTF-8 text, then writes that same text back and disconnects the filter. It extracts job IDs from the captured body and, when IDs are found, sends them to the originating tab and starts description retrieval. Responses whose URL contains `currentJobId` or `jobCard` are skipped by this listener.

### GraphQL responses

A blocking `onBeforeRequest` listener watches `https://www.linkedin.com/voyager/api/graphql*`. If the request has a `documentUrl`, it is ignored unless that document is a LinkedIn job search-results page. Requests whose URL contains known non-search operations (including `jobCardPrefetchQuery`, `JOB_DESCRIPTION_CARD`, `currentJobId`, `jobCard`, `jobPosting`, `SemanticJobDetails`, `insights`, or `job-details`) are excluded.

For the remaining requests, the listener reads the response body and attempts to parse it as JSON. Valid JSON is serialized back to the response stream, job IDs are extracted, and the parsed object is sent to the tab as `graphqlSearch`. If parsing fails, the original text is written back. The response filter is disconnected after processing.

Job IDs are 8–12 digit strings. `src/jobUtils.js` excludes values in the configured 2020–2030 Unix-timestamp range so timestamps in LinkedIn payloads are not mistaken for job IDs.

## 2. Description fetch

After IDs are extracted, the background script retrieves descriptions from LinkedIn's flagship-web React Server Components (RSC) endpoint. It sends a POST request to the `aboutTheJob` component endpoint with the job ID in `clientArguments.payload`, `renderAsCard: false`, and the required screen metadata.

Authentication uses the user's existing LinkedIn session:

1. The background script reads the `JSESSIONID` cookie for `https://www.linkedin.com`.
2. It strips surrounding quote characters from the cookie value.
3. The value is supplied transiently as the `csrf-token` and `x-li-csrf-token` request headers.
4. The request uses `credentials: "include"` so the browser session cookies accompany it.

The cookie value is not logged or persisted. A missing cookie results in an empty token; a failed HTTP response or fetch error produces no description result.

Fetching is bounded to eight concurrent workers. Each worker pauses for 50 ms between jobs. Duplicate work across overlapping intercepted responses is prevented by `inFlightJobIds` plus a `descriptionCache`. The cache maps a job ID to its raw RSC text, or to `null` for a response deliberately skipped as too short, and is capped at 2,000 entries with the oldest evicted first. `descriptionWaiters` records which tabs asked for an ID that is still being fetched, so every waiter receives the description when the fetch completes. Failed requests are not cached, so a later request retries them.

For a usable response, the background script caches the text and sends a `batchJob` message to every tab waiting for that job ID, including the tab that produced the IDs. The message contains the job ID and raw RSC response text. The tab IDs are carried from the intercepted requests, so each result is delivered to the corresponding content-script instance.

The content script also has a fallback path: when a card has a job ID but no description or cached language, it sends `fetchJobDescription` to the background script. The background accepts that request only when the sender is this extension, the sender has a tab, the tab is on a supported search-results URL, and the job ID is valid. Requests for already-cached IDs are answered immediately from the cache, so a content script that starts listening after the initial fetch still receives the text. The content script asks at most twice per job ID with a 10-second gap, and stops retrying once a `batchJob` arrives.

## 3. Messaging

The content script registers its runtime message listener in `src/main.js`. Messages are type-allowlisted in `src/messages.js`; unknown types are ignored. Payload shape is checked before a processor runs.

| Message type          | Direction            | Purpose                                                                                                                                                                                                  |
| --------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `searchJobIds`        | Background → content | Supplies the IDs found in a search response. The content script normalizes and replaces its current search-ID list, then scans cards.                                                                    |
| `graphqlSearch`       | Background → content | Supplies a parsed GraphQL object. The content script extracts and adds any IDs found in it, then scans cards.                                                                                            |
| `batchJob`            | Background → content | Supplies one fetched description as raw RSC text. The content script extracts its text and processes that posting.                                                                                       |
| `fetchJobDescription` | Content → background | Requests a description for a card whose ID is known but whose description is not yet available. The background answers from its cache when possible, otherwise it fetches the text.                      |
| `default`, `prefetch` | Content processors   | Supported content-side processors for posting-shaped payloads. They are allowlisted and validated, although the current background flow primarily emits `searchJobIds`, `graphqlSearch`, and `batchJob`. |

`browser.tabs.sendMessage` failures caused by a missing content-script receiver (for example, during navigation or reload) are treated as expected. Other messaging failures are logged. Because descriptions are cached in the background, a message missed this way is re-sent when the card requests that job ID again. The content script ignores messages when its current page is not a supported search-results page.

## 4. Detection

`src/jobCardManager.js` receives a posting and passes its description to `detectLanguage` in `src/languageDetector.js`.

For `batchJob`, the content script uses a supplied `description` string directly when one is present; otherwise, `extractTextFromRsc` flattens the raw RSC stream. It examines newline-delimited payloads, parses JSON fragments after their leading colon, and recursively collects human-readable string values while skipping component metadata and identifier-like values. If no text is collected from the lines, it attempts to parse the whole response as JSON. Descriptions shorter than 50 characters are rejected before processing. The current background fetch path sends the raw `descriptionText` response, so it uses the RSC extraction path.

Detection uses Firefox's built-in `browser.i18n.detectLanguage` API (CLD2). It runs locally in the browser; the extension does not call a third-party language-detection service or bundle a separate language model.

Before detection, whitespace is collapsed and the input is trimmed. At most the first 5,000 characters are passed to CLD2. The result is accepted only when:

- a language candidate exists;
- its percentage is at least 50%; and
- when CLD2 marks the result unreliable, its percentage is at least 70%.

The language code is normalized to its primary, lowercase language subtag (for example, `pt-BR` becomes `pt`). Unknown/non-language codes are rejected. No accepted result means the card remains untagged and is not hidden by the language filter.

There are two cache layers:

- **Detection memo (`languageDetector.js`):** keyed by the normalized text excerpt and capped at 300 entries. It avoids repeating CLD2 work for identical text within the content-script lifetime.
- **Persistent per-job cache (`storage.js`):** maps job IDs to normalized language codes. It is loaded from `browser.storage.local`, capped at 2,000 entries, and written after a one-second debounce. A `pagehide` handler flushes pending language-cache writes. Selected languages are stored separately under `selectedLanguages`.

At startup, `stateReady` loads saved selections before card processing proceeds, so the user's filter is applied on the first scan.

## 5. Tagging and filtering

The content script correlates descriptions with cards using job IDs. It first checks LinkedIn component keys and job-ID attributes, then entity URNs, links, and other card attributes. Known search-response IDs are used to improve matching. Card lookup and title selection are centralized around the selectors in `src/selectors.js`; navigation and job-details regions are excluded to avoid modifying non-result content.

Once a language is known, the manager:

1. marks the card and title with `data-job-lang`;
2. inserts or updates a `linkedin-lang-tag` span at the beginning of the title, using an uppercase code and separator (for example, `EN · `);
3. records the tag with `data-lang-tagged`; and
4. applies the current filter selection.

The visibility rule is intentionally conservative. A card is hidden only when its language is known, at least one language is selected, and the detected language is not selected. Hiding sets `display: none !important` and adds `data-linkedin-filter-hidden`. If the card becomes eligible again, or filtering is cleared, only cards carrying the extension's hidden marker have their display override removed. Cards with unknown or inconclusive languages remain visible.

`processAllCards` scans result-card title candidates, processes each card once per scan, and uses the persistent language cache or the in-memory posting cache before asking the background for a missing description. Only one full scan runs at a time; calls arriving during a scan are coalesced into one trailing scan. A newly received `batchJob` is applied directly to its matching posting rather than triggering a full list scan.

### Filter UI

`src/uiInjector.js` inserts the language selector into LinkedIn's search-filter bar, preferably before the “Learn more” control. Its options are built from the union of selected languages, cached detected language codes, and language codes already marked in the current DOM. Language names are displayed with `Intl.DisplayNames`.

Selecting or clearing a checkbox updates the in-memory selection, persists it to extension storage, updates the pill state/count, and reprocesses cards. The dropdown can be toggled from the pill, closed with Cancel or an outside click, or closed with Show results after reprocessing. A one-second watchdog checks whether LinkedIn has replaced the filter bar and reinserts the pill if necessary.

## 6. SPA teardown and route changes

`src/domListener.js` manages two `MutationObserver`s with different responsibilities:

- **Body observer:** attached to `document.body` for the lifetime of the content-script instance. It detects DOM changes that accompany LinkedIn SPA navigation and also checks whether the current results container has been added, removed, or replaced.
- **Results observer:** attached only to the current element matching `RESULTS_CONTAINER_SELECTOR`. It detects added result DOM and schedules a debounced card scan. It is not permanently bound to the first results list found at startup.

The body observer calls `ensureResultsObserver()` while the current URL is a supported search-results route. That function resolves the current results container each time the body changes:

- If no results container exists yet, it disconnects the previous results observer, clears any pending scan timer, and records that a scan should run when a container becomes available.
- If the current container is different from the observed target, it disconnects the old target and observes the replacement.
- If the same connected target is already being observed, it leaves the observer in place.
- When a results container is attached after being unavailable or replaced, it schedules a scan so the new list is processed even if no further mutations occur inside it.

This means the body observer acts as the lifecycle monitor for the results observer. It allows card observation to follow LinkedIn replacing the results-list element during SPA updates, rather than leaving the extension watching a detached element.

A capturing click listener records clicks on job cards. Card-mutation scans are suppressed for one second after such a click to avoid processing transient DOM changes during the job-selection transition. Otherwise, added nodes trigger a scan after a 400 ms debounce. Pending debounce timers are cleared when the results observer is disconnected or its target disappears.

The body observer also classifies old and new URLs:

- **Leaving search results:** `ensureResultsObserver()` disconnects the results observer and clears any pending scan. When the route transition is processed, `teardownPageEffects()` removes the extension's page-specific UI and card effects.
- **Entering search results:** it resolves and observes the current results container; the route handler calls `buttonAdder()` to restore the filter UI and start card processing.
- **Changing search state in place:** when both URLs are supported but their significant URLs differ, cached postings and visible cards are processed again. The significant URL ignores `currentJobId`, `position`, and `refId`, so changing only the selected job does not trigger this full route-change pass.

`teardownPageEffects()` removes the document-level outside-click handler, clears the pill watchdog interval, removes the injected filter root/pill, and calls `clearCardEffects()`.

`clearCardEffects()` removes extension-created title tags and language/tag/card/hidden markers, restores the display property on cards hidden by the extension, and clears page-session structures: card lookup memo, cached posting descriptions, resolved-card weak map, search job IDs, and requested job IDs. It does **not** clear saved language preferences or the persistent detected-language cache in `browser.storage.local`.

**Observer lifecycle distinction:** the results observer is explicitly disconnected when the page leaves the supported route or the results target disappears, and it is rebound when LinkedIn replaces the results container. The body observer and capturing click listener remain installed for the lifetime of the content-script instance; their URL checks prevent page-specific processing outside search results. The body observer must remain active to detect a later return to the search-results route and to discover replacement results containers.

## Implementation map

| Concern                                                 | Source                                                           |
| ------------------------------------------------------- | ---------------------------------------------------------------- |
| Extension entry points and message dispatch             | `src/main.js`, `entry.js`, `manifest.json`                       |
| Network interception and description retrieval          | `src/background.js`                                              |
| URL and job-ID validation                               | `src/jobUtils.js`                                                |
| Message contracts and payload validation                | `src/messages.js`                                                |
| RSC text extraction and CLD2 detection                  | `src/languageDetector.js`                                        |
| Card matching, tagging, visibility, and scan scheduling | `src/jobCardManager.js`, `src/selectors.js`                      |
| Persistent language state                               | `src/storage.js`                                                 |
| Filter UI and route cleanup                             | `src/uiInjector.js`, `src/domListener.js`, `src/langSelector.js` |
