# Player button

The player button gives a user one DubFlow entry point inside the YouTube-style player controls on the synthetic watch fixture, immediately before the nested autoplay control.

## Sub-features

- `player-fixture-shape` provides exactly one `#movie_player`, one `.ytp-right-controls` container, and autoplay nested under `.ytp-right-controls-left`.
- `player-button-injected` inserts `[data-dubflow-player-button]` into the right controls exactly once.
- `player-button-before-autoplay` places the DubFlow button as the immediate previous sibling of autoplay.
- `fixture-caption-count` serves the synthetic ten-minute cue fixture with the expected cue count.

## How to get to it (user POV)

- Open a YouTube watch page and look at the right side of the player controls.

## Driving it with scripts/verify

Preconditions:

- Run `scripts/verify` from the repository root.
- The browser is on `https://www.youtube.com/watch?v=dubflow-fixture-10min`, fulfilled from the local player fixture.
- No request is allowed to reach real YouTube.
- The fixture serves the synthetic json3 track at the player response's `/api/timedtext` URL.

- **Open watch fixture.** Run `scripts/verify`. The page contains one `#movie_player`, one `#movie_player .ytp-right-controls`, and autoplay at `#movie_player .ytp-right-controls > .ytp-right-controls-left > button[data-tooltip-target-id="ytp-autonav-toggle-button"]`.
- **Observe button.** Wait for `[data-dubflow-player-button]` inside `#movie_player .ytp-right-controls`. The observable result is count `1`.
- **Observe placement.** The DubFlow button and autoplay share the same `.ytp-right-controls-left` parent, and `button.nextElementSibling` is exactly the autoplay button.
- **Observe fixture caption count.** The fixture fetch returns the same cue count as `extension/test/fixtures/captions/standard-10min.expected.json`, and that count matches the number of text-bearing events in `standard-10min.json3`.
- **Capture proof.** The run writes `fixture-player.png` and `fixture-player.aria.txt`; `network.json` shows the YouTube URLs fulfilled locally rather than reached over the network.

## Gotchas

- Do not implement json3-to-cue conversion in scripts/verify. This feature checks fixture consistency by count only.
- Do not count a button outside `.ytp-right-controls`.
- Do not treat a direct child inserted before `.ytp-right-controls-left` as correct; the button must be autoplay's immediate previous sibling.
- Do not hide a missing content-script injection by adding a fixture-owned DubFlow button.
- The native browser video controls are not proof of the DubFlow button; only `[data-dubflow-player-button]` counts.
- A green fixture run does not prove behavior on real YouTube watch pages.
