# DubFlow verification map

This directory is the maintained source for verifying the user-facing behavior of DubFlow. Read this index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Run from the repository root with `scripts/verify`.
- The run uses a server at `127.0.0.1`; port `8765` is preferred and a free loopback port is used if it is occupied.
- The browser is Playwright Chromium in a persistent context with the unpacked extension loaded from a temporary staged package built from `extension/`.
- The only YouTube page is `https://www.youtube.com/watch?v=dubflow-fixture-10min`, routed to the local fixture. No request may reach real YouTube.
- `GET /v1/health` must succeed without a token before browser driving starts.
- Never drive or stop an external server except through the explicit `--server-url` mode; that mode never stops the server.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions say otherwise.
- Prefer stable handles: `#movie_player`, `.ytp-right-controls`, `.ytp-right-controls-left`, `[data-tooltip-target-id="ytp-autonav-toggle-button"]`, `[data-dubflow-player-button]`, and exact text `Server: OK`.
- Treat every command as literal. Keep quoted URLs and flags unchanged.
- The toolbar action cannot be clicked through Playwright. Open `chrome-extension://<extension-id>/<action.default_popup>` after reading the real extension id from the service worker.
- Do not weaken a journey when a precondition is missing. Report the missing popup, button, or server behavior as a failure.

## Proof and skip reporting

- Capture the user action and resulting state, not only the final screen.
- Player proof includes `fixture-player.png` and `fixture-player.aria.txt`.
- Popup proof includes `popup.png` and `popup.aria.txt` when a real `action.default_popup` exists.
- Server proof includes `server-health.json` and, for a server started by the run, an exact extension-id Origin line in `server.log`.
- Fixture caption proof compares counts with the synthetic expected fixture only; do not implement or verify the json3 converter here.
- Evidence must remain under `verify-evidence/<run-id>/` after cleanup.
- Do not write tokens, Authorization headers, or credentials to artifacts.
- Do not report a skipped entry point as verified through a different path. A service-worker probe is diagnostic evidence only, not popup proof.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with scripts/verify` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

- [Popup health](./popup-health.md) covers opening the real extension popup and seeing `Server: OK`.
- [Player button](./player-button.md) covers the player fixture and the single DubFlow button placed immediately before nested autoplay in YouTube-style right controls.
- [Server health](./server-health.md) covers unauthenticated health, Origin evidence, host-permission boundaries, and external-server cleanup.
