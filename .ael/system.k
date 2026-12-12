import ael
import ael.impl
import ael.ref

# Source of truth for every claim below: docs/plan.md ("Kiến trúc", "Mô hình dữ liệu",
# "Truy cập server", "API server v1"). Code does not exist yet; add impl.Bind as it lands.

# ---------------------------------------------------------------- intent

ael.Constraint("content_script_cannot_reach_server") {
    category = "platform"
    title = "Content script cannot reach server"
    statement = "Chrome blocks content script fetches to loopback and private networks, and permitted ones carry the YouTube page Origin."
    description = "After the user grants Local Network Access the request still carries the page Origin, which the server Origin rule rejects with 403 and no CORS headers."
    scope = [ref.component("content_script"), ref.component("main_world")]
}

ael.Invariant("stale_epoch_clips_dropped") {
    category = "consistency"
    title = "Stale epoch clips dropped"
    statement = "A clip tagged with an epoch older than the current PlaybackState epoch is discarded by the content script and never played."
    description = "Seek, video change and settings change each increment epoch. Server-side cancellation of stale work only saves CPU and is not part of this guarantee. No test exists yet; the scheduler PR binds one."
    scope = [ref.component("content_script")]
}

ael.Constraint("origin_gate_on_every_request") {
    category = "security"
    title = "Origin gate on every request"
    statement = "A request carrying an Origin other than chrome-extension:// receives 403 without CORS headers on every endpoint, including health and preflight."
    description = "Requests without Origin pass this gate and are then subject to Bearer and Host rules. The server does not pin an extension id because unpacked installs change it. Stated as a constraint because no test exists yet; once the server has one, promote it to a security invariant bound with verified_by."
    scope = [ref.component("server"), ref.interface("server_api_v1")]
}

# ---------------------------------------------------------------- interfaces

ael.Interface("server_api_v1") {
    mechanism = "api"
    compatibility = "Additive within v1: account login adds a credential kind and may add endpoints; existing endpoints keep their shape."
    title = "Server API v1"
    statement = "HTTP API under /v1 that serves health, voices, TTS queue, clips, captions, background stems and cache to the extension."
    description = "Every response to a chrome-extension:// Origin, errors included, carries Access-Control-Allow-Origin and exposes X-Duration-S and Retry-After. All endpoints require a Bearer credential except GET /v1/health and OPTIONS preflight."
}

ael.Interface("runtime_messaging") {
    mechanism = "wire"
    title = "Extension runtime messaging"
    statement = "chrome.runtime messages between content script and service worker carry control commands and small clips only."
}

# ---------------------------------------------------------------- components

ael.Component("extension") {
    runtime = "chrome_mv3_extension"
    title = "Browser extension"
    statement = "MV3 extension for Chrome and Edge that reads YouTube captions, translates them and plays Vietnamese dubbing over the video."
}

ael.Component("caption_model") {
    parent = ref.component("extension")
    runtime = "pure_typescript_module"
    title = "Caption data model"
    statement = "Declares CaptionTrack, Cue, Segment, Translation and Clip types and owns the only json3-to-Cue conversion in the repository."
    forbids = [
        ael.Forbid(ref.component("server")) { reason = "Pure data module; it is tested with fixtures and performs no I/O." }
    ]
}

ael.Component("main_world") {
    parent = ref.component("extension")
    runtime = "content_script_main_world"
    title = "Main world script"
    statement = "Runs in the YouTube page MAIN world to read the player response and intercept the player's timedtext responses."
    forbids = [
        ael.Forbid(ref.component("server")) { per = [ref.constraint("content_script_cannot_reach_server"), ref.decision("service_worker_is_server_gateway")] }
    ]
}

ael.Component("content_script") {
    parent = ref.component("extension")
    runtime = "content_script_isolated_world"
    title = "Content script"
    statement = "Owns the player button, subtitle overlay and the playback scheduler, and is the single place that decides play, pause and rate."
    uses = [
        ael.Use(ref.component("service_worker")) { via = [ref.interface("runtime_messaging")], purpose = "Requests translations, TTS queue updates and clips; never talks to the server itself." }
        ael.Use(ref.component("caption_model")) { purpose = "Turns intercepted json3 into Cue lists and segments." }
    ]
    forbids = [
        ael.Forbid(ref.component("server")) { per = [ref.constraint("content_script_cannot_reach_server"), ref.decision("service_worker_is_server_gateway")] }
    ]
    preserves = [ref.invariant("stale_epoch_clips_dropped")]
}

ael.Component("service_worker") {
    parent = ref.component("extension")
    runtime = "mv3_service_worker"
    title = "Service worker"
    statement = "Calls the server at ServerEndpoint.url, calls translation providers, caches translations in IndexedDB and holds settings."
    description = "The worker may be stopped after 30 s idle. The server keeps no per-connection state, so re-sending the declared TTS queue is enough to recover."
    implements = [ref.interface("runtime_messaging")]
    consumes = [ref.interface("server_api_v1")]
    uses = [
        ael.Use(ref.component("server")) { via = [ref.interface("server_api_v1")], purpose = "Sole runtime gateway from the tab to the server." }
        ael.Use(ref.component("caption_model")) { purpose = "Shares data model types." }
    ]
}

ael.Component("extension_ui") {
    parent = ref.component("extension")
    runtime = "extension_pages"
    title = "Popup and settings pages"
    statement = "Popup and settings pages choose mode, voice, provider, subtitle style, server URL and token, and show server health."
    consumes = [ref.interface("server_api_v1")]
    uses = [
        ael.Use(ref.component("server")) { via = [ref.interface("server_api_v1")], purpose = "Health check and pairing from an extension-origin page, allowed by server CORS." }
    ]
}

ael.Component("server") {
    runtime = "python_fastapi_service"
    title = "Dubbing server"
    statement = "FastAPI service that authenticates requests, runs TTS, fetches source audio and fallback captions, separates background audio and manages caches."
    description = "One build runs local, on a private network or behind a TLS reverse proxy. Only the Host allowlist differs between modes and it comes from configuration, not from per-mode code branches."
    implements = [ref.interface("server_api_v1")]
    forbids = [
        ael.Forbid(ref.component("extension")) { reason = "The server is an independent Python service and never depends on extension code." }
    ]
}

ael.Component("repo_guards") {
    runtime = "python_cli_scripts"
    title = "Repository guard scripts"
    statement = "Pre-commit scripts that block plan codes in docs and block tokens, real IPs and tailnet names from the public repository."
}

impl.Bind(ref.component("repo_guards")) {
    owns = [impl.glob("scripts/**")]
}

# ---------------------------------------------------------------- state and operations

ael.State(ref.component("content_script"), "playback_state") {
    form = "model"
    persistence = "memory"
    access = "owner_only"
    concurrency = "single_owner"
    title = "Playback state"
    statement = "PlaybackState holds mode, epoch, pausedBy, userRate and appliedRate, and gates which clips may play."
    description = "Only pausedBy=waitingForDub may auto-resume. appliedRate records the rate the extension set itself, replacing the reference extension's +0.001 marker."
    preserves = [ref.invariant("stale_epoch_clips_dropped")]
}

ael.Operation(ref.component("caption_model"), "json3_to_cues") {
    title = "Convert json3 to cues"
    statement = "Converts a YouTube json3 caption payload into an ordered Cue list with non-overlapping end times."
    effects = ael.EffectSpec { forbids = ["io", "blocking"] }
    post = [
        "Events containing only newlines are dropped.",
        "startS = tStartMs / 1000.",
        "endS = min(tStartMs + dDurationMs, tStartMs of the next cue with text) / 1000.",
    ]
}

# ---------------------------------------------------------------- decisions

ael.Decision("single_json3_converter") {
    title = "Single json3 converter"
    statement = "Exactly one function converts json3 into Cue; the page caption path and the server fallback path share it and its fixtures."
    rationale = "ASR cues roll and overlap, so the endS clamp must be identical on every path or two sentences show at once on one path only."
    rejected_alternatives = {
        converter_per_source = "A page converter and a server converter drift apart on the overlap rule and need duplicated fixtures."
        use_d_duration_directly = "Raw dDurationMs makes consecutive ASR cues overlap, so two sentences display together."
    }
    governs = [ref.component("caption_model"), ref.component("caption_model").operation("json3_to_cues")]
}

ael.Decision("no_server_host_permission") {
    title = "No server host permission"
    statement = "The extension manifest declares no host permission for the server; server CORS for chrome-extension:// origins makes calls possible."
    rationale = "Without a host permission the server adds no install-time warning and changing the server URL shows no permission prompt."
    rejected_alternatives = {
        static_host_permissions = "The user picks the server URL at runtime, so a static pattern would need all-URLs access and an install warning."
        optional_host_permissions_on_save = "Kept only as a fallback if the server-call spike measures preflight latency as a real problem for remote servers."
    }
    governs = [ref.component("extension"), ref.interface("server_api_v1")]
    motivated_by = [ref.constraint("origin_gate_on_every_request")]
}

ael.Decision("service_worker_is_server_gateway") {
    title = "Service worker is server gateway"
    statement = "Scripts injected into the YouTube tab never call the server; the service worker makes those calls on their behalf."
    rationale = "Chrome blocks tab-context fetches to loopback and private networks, and the page Origin fails the server Origin rule."
    rejected_alternatives = {
        content_script_fetch = "Blocked by Local Network Access, and when permitted the request carries the YouTube Origin and gets 403."
    }
    description = "An extension iframe may call the server only if the server-call spike selects playback path B or C; that would be a spec change."
    governs = [ref.component("content_script"), ref.component("main_world"), ref.component("service_worker")]
    motivated_by = [ref.constraint("content_script_cannot_reach_server")]
}

ael.Decision("epoch_gates_playback_client_side") {
    title = "Epoch gates playback client side"
    statement = "Stale sentences are blocked by comparing epoch in the content script; server cancellation is an optimisation only."
    rationale = "The client knows about a seek immediately, while a server-side cancel can lose the race with a clip already in flight."
    rejected_alternatives = {
        server_side_cancel_only = "A clip already generated or in transit when the user seeks would still play."
    }
    governs = [ref.component("content_script").state("playback_state")]
    motivated_by = [ref.invariant("stale_epoch_clips_dropped")]
}
