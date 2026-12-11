# pstack model configuration. One line per role. Delete a line to fall back to the skill default.
# Value: `<Paseo profile name> <thinkingOptionId>`, or `inherit-parent` / `auto` (the role runs on the parent chat model).
# defaults: 3
# budget: medium (high)
feature, refactoring: SWE-2.1 high
bug-fix: SWE-2.1 high
perf-issue: SWE-2.1 high
hillclimb: SWE-2.1 high
judgment and prose: inherit-parent
arena runners: SWE-2.1 high, Gemini 4 Neon high, GPT-6.2-Astra medium
arena cross-judge pool: Gemini 4 Neon high, GPT-6.2-Astra medium
swarm workers: SWE-2.1 high
interrogate reviewers: SWE-2.1 high, Gemini 4 Neon high, GPT-6.2-Astra medium
