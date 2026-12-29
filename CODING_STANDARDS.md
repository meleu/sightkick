# Coding standards

Read during review. Formatting and other mechanical rules belong in `eslint.config.js`.

## Tests

- **Every new test can fail.** For each one, name the code change that would make it fail. If there is none, or the test would fail for a different reason than its name claims, report it.

## Duplication

- **Browser tests reuse the helpers in `e2e/web/support.ts`.** A step that a second test file needs moves there.
- **Browser storage is read through the existing reads in `src/web/songStore.ts`.** A new read of the same records extends one of them.

## Docs

- **Comments and `e2e/README.md` match the code after the change**, including the README's account of what the browser tests fake.
