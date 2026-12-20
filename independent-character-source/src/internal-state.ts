import type { CharacterConfig } from "./config.ts";

export type InternalStateCategory = "biological" | "affective" | "mechanical" | "service";

export type InternalStateCandidate = {
    /** Stable candidate key. Future Active Context integration should consume this as an ordinary candidate key. */
    key: string;
    category: InternalStateCategory;
    /** Human-readable current-state fact. This is state data, not an instruction. */
    text: string;
    /** State strength (0..1). Separate from Active Context attentionWeight. */
    intensity: number;
};

export type InternalStateEvaluationContext = {
    character: CharacterConfig;
    now: Date;
};

/**
 * Internal State provider scaffold.
 *
 * v0.8.5.3.x deliberately defines structure only. No provider below emits a candidate,
 * and this module is not wired into Active Context yet.
 *
 * TODO(v1.0.x): implement deterministic/runtime-backed state production and then expose
 * resulting InternalStateCandidate items as one of the Active Context candidate sources.
 * Active Context itself should continue to decide only key + attentionWeight.
 */
export abstract class InternalStateProvider {
    abstract readonly id: string;
    abstract supports(character: CharacterConfig): boolean;

    collect(_context: InternalStateEvaluationContext): readonly InternalStateCandidate[] {
        return [];
    }
}

/** Human: biological, developmental and affective internal state. */
export class HumanInternalStateProvider extends InternalStateProvider {
    readonly id = "human";

    supports(character: CharacterConfig): boolean {
        return character.sex === "male" || character.sex === "female" || character.sex === "diverse" || character.sex === "unspecified";
    }

    /*
     * TODO(v1.0.x): implement hunger, sleepiness/wakefulness, fatigue and other body states;
     * puberty/developmental instability, anxiety, irritability/aggression and social sensitivity;
     * and Character Card reproductive lifecycle inputs (menarche/spermarche stage, menstrual
     * cycle and pregnancy) as current-state facts. Sexual-state/event modelling, if added,
     * must be explicit adult-only configuration and must never be inferred for minors.
     */
}

/** Synthetic artificial-origin body/personality state. */
export class SyntheticInternalStateProvider extends InternalStateProvider {
    readonly id = "synthetic";

    supports(character: CharacterConfig): boolean {
        return character.sex === "synthetic";
    }

    /*
     * TODO(v1.0.x): implement energy-low warnings, scheduled maintenance cycle,
     * overhaul cycle and thermal warning/red-zone state from authoritative runtime/card data.
     */
}

/** Prosthetic body with continuity from a biological-person origin. */
export class ProstheticBodyInternalStateProvider extends InternalStateProvider {
    readonly id = "prosthetic-body";

    supports(character: CharacterConfig): boolean {
        return character.sex === "prosthetic";
    }

    /*
     * TODO(v1.0.x): implement energy-low warnings, scheduled maintenance/overhaul,
     * biological-brain sleep cycle and thermal warning/red-zone state. Connect the existing
     * menstrual-cycle configuration as appropriate, and add an explicit future card difference
     * between physical retained-organ cycles and phantom/simulated cycles instead of inferring it.
     */
}

/** AI service/runtime state. */
export class AiInternalStateProvider extends InternalStateProvider {
    readonly id = "ai";

    supports(character: CharacterConfig): boolean {
        return character.sex === "ai";
    }

    /*
     * TODO(v1.0.x): when authoritative values are available, implement provider billing-credit
     * balance/low-balance state plus model service-end and route-health warnings. Never invent
     * balances or EOL dates. Route warnings should evaluate the character's primary + fallback
     * route so the character can surface a warning before a provider/model disappears.
     */
}

export class InternalStateEngine {
    readonly providers: readonly InternalStateProvider[];

    constructor(providers: readonly InternalStateProvider[] = [
        new HumanInternalStateProvider(),
        new SyntheticInternalStateProvider(),
        new ProstheticBodyInternalStateProvider(),
        new AiInternalStateProvider(),
    ]) {
        this.providers = [...providers];
    }

    /**
     * Structural no-op until the v1.0.x implementation milestone.
     * Keeping this callable makes the future integration boundary explicit without changing
     * current cognition, Active Context selection, prompts, persistence, or model calls.
     */
    collect(character: CharacterConfig, now = new Date()): readonly InternalStateCandidate[] {
        return this.providers
            .filter((provider) => provider.supports(character))
            .flatMap((provider) => provider.collect({ character, now }));
    }
}
