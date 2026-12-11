# Security

This is an experimental GAF bundle. It writes Git refs under `refs/dsh/**` and
creates local worktrees/tags; it does not push, does not read credentials, and
does not modify the DSH core.

Report a vulnerability privately through GitHub's **Report a vulnerability**
flow on this repository. Do not open a public issue for a credential leak,
arbitrary-command execution, or sandbox escape.

Scope notes:

- Agent-facing commands are direct argv arrays, never a shell.
- `facts_check` is read-only and never runs `facts sync`.
- The release path is local-only and gated by `gaf.release.yaml`.
- Uninstalling the bundle must not delete `refs/dsh/**` or evidence.
