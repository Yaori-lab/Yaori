// v0.8.19.115 (the inner talk of a deliberated reply is shown folded under it only when Heaven's Door's setting says so;
// off by default): the fold under a Character's reply (the chat screen asks the Character for it when it is opened; the comparison
// window has it with the reply). What it holds was written by the AI models the Character consulted: shown as text, never as HTML.

/** The fold; `load` gives the inner talk ({ reason, rounds, decided, voices }) when it is first opened (or `given` is it already). */
export function deliberationFold(t, { load = null, given = null } = {}) {
    const details = document.createElement("details"); details.className = "deliberation-fold";
    const summary = document.createElement("summary"); summary.textContent = t("deliberation.title");
    const body = document.createElement("div"); body.className = "deliberation-body";
    details.append(summary, body);
    let filled = false;
    const fill = (talk) => { body.replaceChildren(...deliberationLines(t, talk)); filled = true; };
    if (given) fill(given);
    details.addEventListener("toggle", async () => {
        if (!details.open || filled || !load) return;
        body.textContent = t("deliberation.loading");
        try { fill(await load()); } catch (error) { body.textContent = error?.status === 404 ? t("deliberation.none") : t("deliberation.failed", { error: error?.message ?? String(error) }); }
    });
    return details;
}

/**
 * v0.8.19.122 (the reasoning a model's API gives back, shown with the inner talk for such models only): what the reply's
 * AI model thought, as its API returned it (the Character kept it while its inner talk is shown).
 */
function reasoningLines(t, talk, line) {
    if (typeof talk?.reasoning !== "string" || !talk.reasoning.trim()) return [];
    const block = document.createElement("div"); block.className = "deliberation-reasoning";
    block.append(line("deliberation-voice-title", t("deliberation.reasoning")), line("deliberation-reasoning-text", talk.reasoning));
    return [block];
}

/** v0.8.19.132 (6A): a voice's name with its way of thinking ("GPT-6.2 Sol · Logic"); a flat one by its AI model only. */
const voiceName = (t, voice) => (voice.pattern ? t("deliberation.withPattern", { label: voice.label, pattern: t(`deliberation.pattern${voice.pattern[0].toUpperCase()}${voice.pattern.slice(1)}`) }) : voice.label);
/** The inner talk as lines: why, each voice (first thoughts, answers by round), what was decided. */
export function deliberationLines(t, talk) {
    const line = (className, text) => { const item = document.createElement("p"); item.className = className; item.textContent = text; return item; };
    const lines = [];
    if (talk?.reason) lines.push(line("deliberation-reason", t("deliberation.reason", { reason: talk.reason })));
    for (const voice of talk?.voices ?? []) {
        const stage = voice.stage === "proposal" ? t("deliberation.proposal") : t("deliberation.answer", { round: voice.round });
        const block = document.createElement("div"); block.className = "deliberation-voice";
        block.append(line("deliberation-voice-title", `${voiceName(t, voice)} · ${stage}`), line(voice.text ? "deliberation-voice-text" : "deliberation-voice-error", voice.text ?? t("deliberation.voiceFailed", { error: voice.error ?? "" })));
        lines.push(block);
    }
    if (talk?.decided) lines.push(line("deliberation-decided", t("deliberation.decided", { decided: talk.decided })));
    lines.push(...reasoningLines(t, talk, line));
    if (!lines.length) lines.push(line("deliberation-reason", t("deliberation.none")));
    return lines;
}
