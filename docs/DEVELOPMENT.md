# Development

Development, testing, debugging, and packaging notes for the Firefox extension.

## Requirements

- Firefox (the extension uses Firefox-specific WebExtension APIs).
- Node.js `>=22.13.0`.
- npm `11.17.0`, as declared by the project’s `packageManager` field.

## Setup

Clone the repository and install the locked dependencies:

```bash
git clone https://github.com/Denxeromeden/linkedin-language-filter.git
cd linkedin-language-filter
npm ci
```

`npm ci` installs the versions recorded in `package-lock.json`. The generated `node_modules/` directory and the Webpack output in `dist/` are not committed.

## Build

```bash
npm run build
```

Webpack creates two bundles in `dist/`:

| Output               | Entry point                | Purpose                                                                                        |
| -------------------- | -------------------------- | ---------------------------------------------------------------------------------------------- |
| `dist/main.js`       | `entry.js` → `src/main.js` | Content script: DOM observation, message handling, language detection, tagging, and filtering. |
| `dist/background.js` | `src/background.js`        | Background script: LinkedIn request interception and job-description fetching.                 |

The manifest references these generated files. Build after changing source code before loading or reloading the extension in Firefox.

## Available scripts

| Command                 | Description                                                            |
| ----------------------- | ---------------------------------------------------------------------- |
| `npm run build`         | Create production bundles with debug logging disabled.                 |
| `npm run build:debug`   | Create production bundles with diagnostic logging enabled.             |
| `npm run check`         | Run formatting check, ESLint, tests, and production build in sequence. |
| `npm run format:check`  | Check formatting with Prettier.                                        |
| `npm run format`        | Apply Prettier formatting.                                             |
| `npm run lint`          | Run ESLint.                                                            |
| `npm run lint:fix`      | Apply ESLint autofixes where available.                                |
| `npm run test`          | Run the Vitest suite once.                                             |
| `npm run test:coverage` | Run tests with V8 coverage reporting and configured thresholds.        |

`npm run check` does not run the extension-specific `web-ext` lint or `npm audit`; both are separate checks in CI.

## Load temporarily in Firefox

The project is configured for Firefox, not Chromium-based browsers.

1. Build the extension: `npm run build`.
2. In Firefox, open `about:debugging#/runtime/this-firefox`.
3. Select **This Firefox**, then **Load Temporary Add-on…**.
4. Select the repository’s root `manifest.json` (not a file inside `dist/`).
5. Open LinkedIn job search results at `https://www.linkedin.com/jobs/search`.

The temporary add-on is removed when Firefox restarts. Load it again from `about:debugging` after restarting Firefox.

After changing source code, run the build again, use the extension’s **Reload** control in `about:debugging`, and refresh the LinkedIn tab. Rebuilding alone does not replace the code already loaded by Firefox.

## Debugging

Build with diagnostic logging enabled:

```bash
npm run build:debug
```

Reload the temporary add-on in `about:debugging`, then refresh the LinkedIn search-results tab so the updated content script is injected.

- **Content-script logs** appear in the LinkedIn tab’s Web Developer Tools console. Their prefix is `[LinkedInFilter]`.
- **Background-script logs** are available from the extension’s **Inspect** view in `about:debugging`. Their prefix is `[LinkedInFilterBg]`.

The debug build enables diagnostic messages; it is still built with Webpack’s production mode. Run `npm run build` again to produce the normal build with debug logging disabled.

## Testing

Run the complete test suite:

```bash
npm run test
```

Run it with coverage:

```bash
npm run test:coverage
```

Tests use Vitest with the `happy-dom` environment. Most module tests live alongside their implementation in `src/`; shared DOM fixtures and mocks are under `test/`. Coverage uses the V8 provider and enforces the thresholds configured in `vitest.config.mjs`.

For a local check matching the main quality steps, run:

```bash
npm run check
npx web-ext lint --source-dir .
npm audit --audit-level=high
```

The GitHub Actions workflow (`.github/workflows/main.yml`) runs on pushes and pull requests. It installs dependencies with `npm ci`, checks formatting, runs ESLint and coverage tests, builds the extension, runs `web-ext lint`, audits dependencies at the `high` severity level, and uploads the coverage report.

## Release and distribution

The extension is currently distributed as a locally built project; it is not published on the Firefox Add-ons store. There is no automated release, signing, or publishing workflow configured in the repository. `package.json` is also marked `private`, so this project is not intended to be published as an npm package.

Before preparing a release candidate:

1. Update the version in both `manifest.json` and `package.json` so they remain in sync.
2. Run the tests and quality checks shown above, including `web-ext lint` and `npm audit`.
3. Create a clean production build with `npm run build`.
4. For a distributable extension archive, run:

   ```bash
   npx web-ext build --source-dir . --artifacts-dir web-ext-artifacts
   ```

5. Inspect the generated archive and confirm it contains `manifest.json`, `icons/icon48.svg`, `dist/main.js`, and `dist/background.js`.

The archive is a build artifact, not a signed or store-published release. Publishing through Firefox Add-ons requires a separate submission and signing process; that process is not automated by this repository.
