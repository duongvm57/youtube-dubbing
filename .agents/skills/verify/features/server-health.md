# Server health

Server health lets the extension and operator confirm that the DubFlow server is alive without presenting a credential, while still enforcing the extension Origin boundary.

## Sub-features

- `health-no-token` returns `/v1/health` without an Authorization header.
- `health-extension-origin` records extension health calls with a matching `chrome-extension://` Origin.
- `server-process-boundary` stops only a server process started by verification.
- `manifest-no-server-host-permission` keeps server access dependent on CORS rather than extension host permissions.

## How to get to it (user POV)

- Open the DubFlow popup and let it check the server.
- Run `scripts/verify doctor --server-url <origin>` as an operator-facing read-only diagnostic.

## Driving it with scripts/verify

Preconditions:

- Run `scripts/verify` from the repository root for a self-started server, or `scripts/verify --server-url <origin>` for an external server.
- The health endpoint is `/v1/health` beneath the selected origin.
- No token is sent for the health check.

- **Check readiness.** Run `scripts/verify`. The first passing observable result is `GET /v1/health` returning HTTP `200` without a token and a state other than `loading`.
- **Run doctor.** Run `scripts/verify doctor --server-url <origin>`. The observable result is a passing `server-health` line when the server is reachable.
- **Confirm extension Origin.** With a self-started server, inspect `server.log`. The observable result is `/v1/health` with the exact extension id in `origin=chrome-extension://<extension-id>`.
- **Confirm host-permission boundary.** Inspect the manifest result in `summary.md`. It reports no `host_permissions` and no `optional_host_permissions`.
- **Confirm process boundary.** After cleanup, a self-started server no longer accepts connections, while an external server passed with `--server-url` is still running because verify never kills it.

## Gotchas

- `/v1/health` must remain useful without a token; do not require pairing state for this feature.
- In `--server-url` mode, verify usually cannot read the external server's log, so exact Origin proof is skipped rather than claimed.
- Do not kill by process name or port. Cleanup may target only the PID spawned by the current run.
- Token files may exist in the server data directory. Evidence may record whether a token was found, never its value.
- If a future server reports `state: loading`, wait for a terminal state instead of treating the first HTTP response as readiness.
