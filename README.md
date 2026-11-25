# ![logo](https://github.com/M1h4n1k/linkedin-language-filter/assets/82715719/f83d5145-397f-4585-93bb-5944d8c4ebef) LinkedIn jobs language filter

## Idea

While searching for jobs on LinkedIn there are a lot of jobs with descriptions in languages that I don't know. So I would like to hide those jobs, however LinkedIn doesn't provide such option.
I searched for extensions online and could find only one that barely works and only for chrome, but I want it for firefox as I use it as my main browser. That's why I decided to write it

## How to install?

Just install [the add-on from firefox add-ons store](https://addons.mozilla.org/en-US/firefox/addon/linkedin-jobs-language-filter) and start using it on [the jobs page](https://www.linkedin.com/jobs/search)

## How to build from source

1. Clone the repository `git clone https://github.com/Denxeromeden/linkedin-language-filter.git`
2. Install the dependencies `npm install`
3. Build the project `npx webpack --mode production`
4. Open `about:debugging#/runtime/this-firefox` in firefox
5. Press "Load temporary Add-on" and select any file in the directory with the extension, e.g. manifest.json

## Implementation

The background script intercepts requests for job posting data and passes them to the content script. The content script detects the language of each description with Firefox's built-in `browser.i18n.detectLanguage` (CLD2), tags the job card with the language code, and hides cards that do not match the selected languages. Detection runs locally; no job text is sent to a third party. Selected languages and detected language codes are cached in Firefox's extension storage so revisiting a page does not repeat the work.

![image](https://github.com/M1h4n1k/linkedin-language-filter/assets/82715719/3c4b37fd-c376-4c77-97ae-4a993e021dc2)

Moreover, you can filter jobs using the language filter at the top

![image](https://github.com/M1h4n1k/linkedin-language-filter/assets/82715719/d7ca252b-e6ac-425c-9689-03164cd885e1)


