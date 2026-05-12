/**
 * LM Studio Provider Extension
 *
 * Auto-discovers downloaded models from a running LM Studio instance via
 * GET /api/v1/models (the native v1 REST API introduced in LM Studio 0.3.x),
 * and registers them as a "lmstudio" provider that streams via the
 * OpenAI-compatible /v1 endpoint.
 *
 * Why /api/v1/models and not /v1/models?
 *   /v1/models is OpenAI-compatible but only returns {id}. The native
 *   /api/v1/models endpoint returns max_context_length, capabilities
 *   (vision, trained_for_tool_use, reasoning), display names, etc.
 *
 * Install:
 *   pi install /path/to/pi-provider-lmstudio        # local checkout
 *   pi install git:github.com/<you>/pi-provider-lmstudio   # from git
 *   pi install -l <source>                          # project-scoped (.pi/settings.json)
 *
 *   Update / remove later:
 *     pi update pi-provider-lmstudio
 *     pi remove pi-provider-lmstudio
 *
 *   One-off (no install, doesn't persist to settings):
 *     pi -e /path/to/pi-provider-lmstudio
 *
 * Env vars (all optional):
 *   LMSTUDIO_URL              Base URL (default: http://localhost:1234)
 *   LMSTUDIO_API_KEY          Bearer token for authenticated LM Studio servers
 *   LMSTUDIO_INCLUDE_NON_TOOL If "1", include models that aren't trained for
 *                             tool use (default: filter them out, since the
 *                             coding agent is tool-call-driven)
 */

import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";

const DEFAULT_URL = "http://localhost:1234";
const DISCOVERY_TIMEOUT_MS = 2000;

// Subset of the /api/v1/models response we care about.
interface LMStudioLoadedInstance {
	id: string;
	config: {
		context_length?: number;
	};
}

interface LMStudioModel {
	type: "llm" | "embedding";
	key: string;
	display_name: string;
	architecture: string | null;
	max_context_length: number;
	loaded_instances?: LMStudioLoadedInstance[];
	capabilities?: {
		vision: boolean;
		trained_for_tool_use: boolean;
		reasoning?: { allowed_options: string[]; default: string };
	};
}

interface LMStudioModelsResponse {
	models: LMStudioModel[];
}

async function fetchLMStudioModels(baseUrl: string, apiKey?: string): Promise<LMStudioModel[]> {
	const headers: Record<string, string> = { Accept: "application/json" };
	if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

	const res = await fetch(`${baseUrl}/api/v1/models`, {
		headers,
		signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS),
	});
	if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
	const data = (await res.json()) as LMStudioModelsResponse;
	return data.models ?? [];
}

export default async function (pi: ExtensionAPI) {
	const baseUrl = (process.env.LMSTUDIO_URL ?? DEFAULT_URL).replace(/\/+$/, "");
	const apiKey = process.env.LMSTUDIO_API_KEY;
	const includeNonTool = process.env.LMSTUDIO_INCLUDE_NON_TOOL === "1";

	let discovered: LMStudioModel[];
	try {
		discovered = await fetchLMStudioModels(baseUrl, apiKey);
	} catch {
		// LM Studio not running, unreachable, or doesn't support /api/v1/models.
		// Silently skip — this extension is opportunistic.
		return;
	}

	const usable = discovered.filter((m) => {
		if (m.type !== "llm") return false; // skip embeddings
		if (!includeNonTool && m.capabilities && !m.capabilities.trained_for_tool_use) return false;
		return true;
	});

	if (usable.length === 0) return;

	pi.registerProvider("lmstudio", {
		name: "LM Studio",
		baseUrl: `${baseUrl}/v1`,
		// LM Studio accepts any non-empty key on localhost; real value used only
		// when LMSTUDIO_API_KEY is set for an authenticated remote server.
		apiKey: apiKey ?? "lm-studio",
		api: "openai-completions",
		models: usable.map((m) => {
			const input: ("text" | "image")[] = m.capabilities?.vision ? ["text", "image"] : ["text"];
			const contextLength = m.loaded_instances?.[0]?.config?.context_length ?? m.max_context_length;
			return {
				id: m.key,
				name: m.display_name || m.key,
				reasoning: !!m.capabilities?.reasoning,
				input,
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
				contextWindow: contextLength,
				maxTokens: contextLength,
			};
		}),
	});
}
