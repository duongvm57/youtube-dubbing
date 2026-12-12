[package]
name = "youtube_dubbing"
edition = "v0.13.3"
version = "0.1.0"

[dependencies]
ael = { path = ".gen/ael" }
packs = { path = ".gen/packs" }

[ael]
ignore = [".agents/skills/impeccable/**", ".agents/skills/poteto-mode/**", ".agents/skills/statechart/**", ".devin/**", ".claude/**", "spikes/**"]
