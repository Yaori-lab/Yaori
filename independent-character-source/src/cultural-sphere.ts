import type { ModelConfig } from "./models-file.ts";

/**
 * v0.8.23.18 (T130): the cultural sphere of an AI model: where the model was made (the United States, China, Europe, Japan),
 * whose laws and customs its provider's content policy follows. A provider that makes its own models says it (`provider`); a
 * service that runs other makers' models (a local model, a router, a server of another maker's models) says it by the model's
 * family in its name (`apiModel`). null: not known (such a model is never taken for one of another sphere).
 */
export type CulturalSphere = "us" | "cn" | "eu" | "jp";

const SPHERE_OF_PROVIDER: Readonly<Record<string, CulturalSphere>> = {
    openai: "us", anthropic: "us", google: "us", meta: "us", xai: "us", sakana: "jp", mistral: "eu", deepseek: "cn", moonshot: "cn",
};
/** The open-weight model families by their maker's sphere (the first word of the family, as a model's name starts or has after "/" or ":"). */
const SPHERE_OF_FAMILY: ReadonlyArray<readonly [CulturalSphere, readonly string[]]> = [
    ["cn", ["qwen", "qwq", "deepseek", "glm", "chatglm", "kimi", "moonshot", "minimax", "baichuan", "internlm", "hunyuan", "ernie", "doubao", "yi"]],
    ["eu", ["mistral", "mixtral", "ministral", "magistral", "codestral", "devstral", "pixtral", "pharia", "teuken"]],
    ["us", ["gemma", "llama", "gpt", "claude", "gemini", "grok", "phi", "olmo", "granite", "nemotron", "muse"]],
    ["jp", ["fugu", "namazu", "plamo", "swallow", "elyza", "sarashina"]],
];

export function culturalSphereOf(config: Pick<ModelConfig, "provider" | "apiModel">): CulturalSphere | null {
    const own = SPHERE_OF_PROVIDER[config.provider];
    if (own) return own;
    // the family is the name's first word, or the first word after its maker ("qwen/qwen3.5-27b", "library:mistral-small")
    const words = config.apiModel.toLowerCase().split(/[/:]/u).map((part) => part.match(/^[a-z]+/u)?.[0] ?? "");
    for (const [sphere, families] of SPHERE_OF_FAMILY) if (words.some((word) => families.includes(word))) return sphere;
    return null;
}

/** Whether `other` is known to be of another sphere than `refused` (false when either is not known). */
export function ofAnotherCulturalSphere(refused: Pick<ModelConfig, "provider" | "apiModel">, other: Pick<ModelConfig, "provider" | "apiModel">): boolean {
    const from = culturalSphereOf(refused);
    const to = culturalSphereOf(other);
    return from !== null && to !== null && from !== to;
}
