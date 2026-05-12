# pi-provider-lmstudio

Extension for [pi-coding-agent](https://github.com/badlogic/pi-mono) that auto-discovers
downloaded models from a running [LM Studio](https://lmstudio.ai) instance — no manual
entries in `~/.pi/agent/models.json` required.

Discovery uses LM Studio's native `GET /api/v1/models`, which returns rich metadata
(`max_context_length`, `capabilities.vision`, `capabilities.trained_for_tool_use`,
`capabilities.reasoning`, display names) — far more useful than the OpenAI-compatible
`/v1/models` endpoint, which only returns `{id}`.

## Requirements

- LM Studio with the **Local Server** running (defaults to `http://localhost:1234`)
- LM Studio version that exposes `/api/v1/models` (introduced in the v1 REST API)

## Install

```bash
# From a local checkout
pi install /path/to/pi-provider-lmstudio

# From git
pi install git:github.com/<you>/pi-provider-lmstudio

# Project-scoped (writes to .pi/settings.json instead of user-global)
pi install -l <source>
```

After install, run `pi` — discovered models appear under provider `lmstudio` in the
model picker.

## Lifecycle

```bash
pi list                                 # see what's installed
pi update pi-provider-lmstudio          # pull updates (git installs)
pi remove pi-provider-lmstudio          # uninstall
```

## One-off (no install)

```bash
pi -e /path/to/pi-provider-lmstudio
```

Loads the extension for the current session only — useful for testing.

## Configuration

All env vars are optional.

| Variable | Default | Description |
|---|---|---|
| `LMSTUDIO_URL` | `http://localhost:1234` | Base URL of the LM Studio server |
| `LMSTUDIO_API_KEY` | _(none)_ | Bearer token for authenticated/remote servers |
| `LMSTUDIO_INCLUDE_NON_TOOL` | _(unset)_ | Set to `1` to include models that aren't trained for tool use. Off by default because the coding agent is tool-call-driven. |

## Behavior

- Discovery runs once at extension load time. If LM Studio isn't reachable, the
  extension fails open silently — no error, no provider registered.
- Embedding models are filtered out automatically.
- Vision-capable models are registered with `input: ["text", "image"]`.
- Models with a `reasoning` capability get `reasoning: true`.
- Costs are set to `0` (local inference is free).
- `contextWindow` and `maxTokens` are both set to LM Studio's `max_context_length`, unless a model is already loaded, in which case the instance's `context_length` is used.

## Refreshing after loading new models

Discovery is once-per-startup. If you load a new model in LM Studio mid-session,
run `/reload` in pi to re-run extensions and pick it up.

## Per-model overrides

To tune individual models (e.g. a specific `thinkingLevelMap` for a reasoning
model), use `modelOverrides` in `~/.pi/agent/models.json`:

```json
{
  "providers": {
    "lmstudio": {
      "modelOverrides": {
        "deepseek-r1-distill-qwen-7b": {
          "thinkingLevelMap": { "off": null, "low": "low", "medium": "medium", "high": "high" }
        }
      }
    }
  }
}
```
