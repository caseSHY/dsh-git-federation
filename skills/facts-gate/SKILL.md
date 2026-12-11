---
name: facts-gate
description: Use when a GAF task touches duplicated facts (versions, API bases, brand colors) or needs fact-consistency evidence — running facts.check, reading ok/drift/blocked slots, and deciding what is evidence versus what needs a human-owned write.
---

# GAF facts gate

factcli is the deterministic checker; GAF is the process. The rule is:

> **GAF decides what should be done, the Agent decides how to understand and
> execute it, factcli proves the agreed facts are byte-identical in every
> managed file.**

## Where facts fit

- Facts are an **input to G6 evidence**, not a replacement for tests.
- A `drift` slot means the agreed value is not byte-identical at a declared
  location. It is a correctness defect, not a style issue.
- A `blocked` slot means factcli cannot safely decide (missing/ambiguous/
  tampered/protected/encoding/too-large). Stop and report; never guess a value.

## Tool: `facts.check`

```jsonc
{
  "paths": ["package.json", "README.md"], // optional, repository-relative
  "fact": ["app.version"],                // optional
  "config": "facts.json5",                // optional
  "cwd": ".",                             // optional, inside the repo
  "hook": false                           // pre-commit decision form
}
```

The result shape:

```jsonc
{
  "state": "consistent|drift|blocked|unavailable|error",
  "ok": false,
  "exitCode": 1,
  "summary": { "ok": 3, "drift": 2, "blocked": 0 },
  "slots": [ { "id": "package.json#version", "state": "drift", "from": "\"1.9.0\"", "to": "\"2.4.0\"", "next": "facts sync" } ],
  "hint": "..."
}
```

`facts.check` is read-only. It never runs `facts sync` and never edits a file.

## Workflow

1. Run `facts.check` on the files/area you changed.
2. `consistent` → record the result as evidence and continue.
3. `drift` → report the exact `slots[].from → to`. Fixing it is a write owned
   by the repo owner; do not silently rewrite a managed target.
4. `blocked` → stop, report `slots[].hint` and the code. A blocked slot is
   usually a human decision or a broken declaration.
5. `unavailable` → factcli is missing or `factsPath` is wrong; report it, but
   do not block unrelated work.

## Anti-patterns

- Treating a green test suite as proof that duplicated facts agree.
- Editing a generated/vendor file to make the check pass.
- Hiding a `blocked` slot behind "probably fine".
- Running `facts sync` inside a verifier session (V4 must not mutate).
