# Popup health

Popup health lets a user open the DubFlow browser action and see whether the configured server is reachable, without needing to look at server logs.

## Sub-features

- `popup-open` opens the real popup page declared by the extension action.
- `popup-server-ok` shows the exact status `Server: OK` when health succeeds.
- `popup-origin` makes the health request carry the extension Origin visible in the server log.

## How to get to it (user POV)

- Click the DubFlow action in the browser toolbar while the extension is installed.

## Driving it with scripts/verify

Preconditions:

- Run `scripts/verify` from the repository root.
- The extension manifest declares `action.default_popup`.
- Chromium loaded the unpacked extension and the service worker exposed the real extension id.
- The server is healthy at the URL used for the run.

- **Open popup.** Open the real popup page. Run `scripts/verify`; internally it opens `chrome-extension://<extension-id>/<action.default_popup>`. The popup document loads without a page error.
- **Read health state.** Wait for the server status. The observable result is exact text `Server: OK` in the popup body.
- **Capture proof.** The run writes `popup.png` and `popup.aria.txt`. Both artifacts show the popup in the passing state.
- **Confirm Origin.** For a server started by the run, inspect `server.log`. It contains `request method=GET path=/v1/health` with `origin=chrome-extension://<extension-id>` for the same id as the loaded extension.

## Gotchas

- Playwright cannot click the browser toolbar action. Opening the popup URL is the supported drive path, but it is not a substitute for the manual Edge/YouTube check.
- If the manifest has no `action.default_popup`, report failure. Do not create or inject a fake popup.
- A service-worker health probe can prove the extension Origin path for diagnosis, but it is not popup proof.
- A generic `chrome-extension://` Origin is insufficient; the id in the server log must match the id of the browser context being verified.
