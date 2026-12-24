# CAS-SDK

`@cqut-openproject/cas-sdk` is a zero-runtime-dependency TypeScript client for CQUT UIS / CAS. The root entry (`src/index.ts`) exposes `CasClient`, session and ticket types, HTTP and cookie interfaces, CAS errors and XML parsing. The standalone `./crypto` entry handles password encryption. The server-side `./identity` entry provides `CampusVerifier`, rate limiting and subject derivation. All three entries ship as ESM and CommonJS with matching TypeScript declarations.

## Authentication and session contracts

- Keep protocol sequencing and redirect decisions in `src/client/cas-client.ts`. A `Fetcher` performs one HTTP request, honors the abort signal, preserves individual `Set-Cookie` values and returns a streaming response. Only initialization GETs may retry once on network errors or 5xx responses. Never retry credential submissions or ticket operations.
- Keep `CasClient` configuration separate from session state. Each login result owns its cookie jar. Use `using` or call `dispose()` in `finally`. Disposal releases local references and makes no guarantee of remote logout or secure memory erasure.
- Preserve the distinction between `CasTicketResult` and `CasValidatedResult`. With `validate: true`, return the validated identity and omit the redeemed ticket. Keep the account match check and automatic session cleanup in `src/identity/verifier.ts`.
- Enforce the 64 KiB JSON and XML limits while reading response streams. Keep CAS XML structure checks in `src/parser/cas-xml.ts` and reject DTDs and custom entities.
- Keep derived subjects stable for the same secret, namespace and school UID. Changes to the input encoding or namespace default can break existing account mappings. Treat these as breaking changes and document migration implications.

## TypeScript and runtime support

- Use strict TypeScript with `NodeNext`, explicit `.js` extensions on relative imports and `import type` for type-only imports. Follow `erasableSyntaxOnly` by avoiding enums, parameter properties and runtime namespaces. Follow `vite.config.ts` formatting (two spaces, double quotes, semicolons, trailing commas, LF, 100-column print width).
- Keep runtime code dependency-free. CI tests the minimum supported Node.js versions, 22.24.0 and 24.24.0. Browser support covers only the standalone crypto entry. Keep it independent of session and transport code. Full authentication on Edge and Bun remains unverified.
- Keep `package.json` exports, `vite.config.ts` entries and generated declarations aligned. Preserve public signatures, result discriminants and error codes unless a breaking change is authorized. Update `README.md` examples when changing public behavior.

## Code discipline and testing

- Reuse the existing HTTP, cookie, parser and error modules. Validate external inputs and upstream responses at their boundaries. Preserve cancellation and distinguish protocol failures from rejected credentials.
- Read the implementation and colocated tests before changing behavior. Add regression cases in `src/**/*.test.ts` using `vite-plus/test`. Assert observable outcomes such as cookie isolation, rejection of malformed responses, session cleanup and subject stability.
- Use synthetic fixtures and controlled fetchers for authentication tests. Keep real credentials, cookies, tickets and personal data out of source, fixtures, logs and CI output.

## Validation

Run commands from the repository root through Vite+ (`vp`). Verify development Node `24.24.0` and pnpm `10.34.9` with `vp env current`. Use `vp install` after cloning or dependency changes and `vp run dev` for watch builds.

Run focused tests during development (e.g. `vp test src/client/cas-client.test.ts`). For code changes, run:

```bash
vp check
vp test
```

For public API, build or packaging changes, run `vp run verify`. It runs both checks above, then `vp run build` and `vp run check:package`. The package check exercises consumers of the tarball and local Git release artifacts. Rebuild first when running it separately.

For standalone Markdown edits, run `vp fmt --check <files>` and `git diff --check`. Report what ran, skipped checks and remaining failures.

## Workflow, Git and releases

- Decide reversible details independently. Ask before making an unauthorized breaking change to the public API, authentication flow or identity mapping.
- Commit, push or publish only on request. Keep each commit focused and use a Gitmoji followed by a concise Chinese summary, e.g. `🐛 修复 XML 标签解析边界`. Keep generated `dist/` out of source commits.
- Follow `.github/pull_request_template.md`. Target `master` for independent changes and the preceding branch for each subsequent PR in a stack.
- Follow `.github/workflows/publish.yml` and `scripts/prepare-release.mjs`. The source tag `release-X.Y.Z` must match the package version. The installable artifact uses the immutable tag `vX.Y.Z`. Never replace existing version tags or suppress release failures.
