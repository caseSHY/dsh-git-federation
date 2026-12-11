---
name: node-spec
description: Use when a GAF task must turn intent into a frozen node contract before implementation — writing the Public/Internal/Children spec, choosing scope, setting coverage, or deciding whether a change needs a new generation.
---

# GAF node spec

A node exists only as a **spec + scope + coverage** triple frozen on
`refs/dsh/specs/<id>/<generation>`. Code follows the contract, never the other
way around.

## Before you write

1. Read the parent WISH/REQ/ARCH and the parent node's **Public** section. Do
   not read sibling internals.
2. Decide `id`: dot-separated lowercase segments, e.g. `order.pricing.tax`.
3. Decide `parent` and `generation` (start at 1).
4. Decide scope: `read`, `write`, `readonly`, `deny`, `sparse`. Default deny;
   a path not listed is unavailable. A parent's write list must not include a
   child's `src/` or `tests/`.

## Spec shape

```markdown
# <id> — <one-line responsibility>

## Public

- Responsibility:
- Inputs:
- Outputs:
- Errors (code → meaning):
- Non-functional:
- Example:

## Internal

- Constraints / invariants:
- Design notes:

## Children   <!-- compound nodes only -->

- <child id> — public ref and the parent responsibility it covers.
```

The `Public` section is the entire contract for parents and consumers. If a
consumer needs internal details, the contract is incomplete.

## Coverage

A compound node also needs `coverage.json`:

```json
{
  "schema": "gaf.coverage/0.1",
  "parent": "order.pricing",
  "children": ["order.pricing.tax"],
  "inputs": [],
  "outputs": [],
  "errors": [],
  "invariants": [],
  "nonFunctional": [],
  "orchestration": [],
  "undeclaredState": []
}
```

`undeclaredState` must be empty. Every parent input/output/error/invariant must
be mapped to a child or to parent orchestration; a gap blocks `working`.

## Generation rules

- Public, Internal, or scope change → `generation + 1`; never edit an old spec.
- There is no SemVer, no compatibility range, no deprecation window. Consumers
  pin `specRef + specHash`; a mismatch is rejected.
- A contract conflict is a **CCR**, not an excuse to widen scope.

## Freeze checklist

- [ ] Public section is sufficient to implement without reading internals.
- [ ] Scope is minimal and excludes siblings.
- [ ] Coverage gap count is zero (`node_decompose` checks each obligation's `coveredBy`).
- [ ] CIR/Wish Coverage recorded with `node_governance` (acceptance examples mandatory).
- [ ] Generation is new if any contract byte changed.
- [ ] The spec commit hash is recorded before work starts.
