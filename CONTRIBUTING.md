# Contributing

This repository is an experimental GAF alpha. There is no compatibility promise.

## Before a change

1. Read `docs/API-VERIFICATION.md`; use only verified DSH APIs.
2. Read `docs/ROADMAP.md`; keep the change inside one batch.
3. If a contract/spec changes, open a CCR — do not silently edit a frozen
   generation.

## Checks

```sh
node --test
node --check index.js
```

If you have the running DSH installation, also validate the tool schemas with
the installed `@deepseek-ai/dsh-tools` `assertSupportedJsonSchema` (see
`docs/VERIFICATION.md`). Plain JSON Schema keywords outside DSH's supported
subset (`maxLength`, `minimum`, ...) are rejected at registration.

## Commit style

- `feat:` / `fix:` / `docs:` / `test:` / `chore:`.
- State the evidence: a ref transaction, a test, or a verified artifact.
- No old-version compatibility path.
