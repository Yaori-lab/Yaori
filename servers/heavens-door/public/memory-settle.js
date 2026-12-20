// T169: [Settle memories] beside Long-term Memory's [View] (the editor of a Character that is a book): the vectors still missing of
// its long-term memories, episodes and pictures are made now by the Character's own program (the server's memory-settle.ts). While it
// runs, a bar and "done/total" under the title; at its end, how it ended. The server stops it when the editor is closed.
const POLL_MS = 1000;

/** The words under the bar for a state of the server (none while the count is not taken yet). */
export function settleText(state, t) {
    if (state.state === "running") return state.total === null ? t("memorySettle.counting") : t("memorySettle.progress", { done: state.done, total: state.total });
    if (state.state === "finished") {
        // T186: a total of 0 with failures is no kind counted, not nothing to make
        if (state.total === 0) return state.failures.length ? t("memorySettle.failed", { message: state.failures.join(" / ") }) : t("memorySettle.nothing");
        return state.failures.length || state.done < state.total ? t("memorySettle.partly", { done: state.done, total: state.total }) : t("memorySettle.done", { done: state.done, total: state.total });
    }
    if (state.state === "failed") return t("memorySettle.failed", { message: state.error });
    return "";
}

export function installMemorySettle({ button, row, bar, count, message, characterId, request, t }) {
    let timer = 0;
    let shown = 0; // which opening of the editor the answers belong to (an answer for one closed before is left out)
    function show(state) {
        const running = state.state === "running";
        button.disabled = running;
        row.hidden = state.state === "idle";
        bar.max = Math.max(1, state.total ?? 0);
        if (running && state.total === null) bar.removeAttribute("value"); else bar.value = state.done ?? 0;
        count.textContent = settleText(state, t);
        count.classList.toggle("error", state.state === "failed" || (state.state === "finished" && state.failures.length > 0));
    }
    async function follow(opening) {
        let state;
        try { state = await request(`/api/admin/characters/${encodeURIComponent(characterId())}/memory/settle`, { cache: "no-store" }); }
        catch (error) { if (opening === shown) { message.textContent = error.message; message.hidden = false; } return; }
        if (opening !== shown) return;
        show(state);
        if (state.state === "running") timer = setTimeout(() => void follow(opening), POLL_MS);
    }
    button.addEventListener("click", async () => {
        const opening = shown;
        button.disabled = true; message.hidden = true;
        let state;
        try { state = await request(`/api/admin/characters/${encodeURIComponent(characterId())}/memory/settle`, { method: "POST", body: "{}" }); }
        catch (error) { if (opening === shown) { message.textContent = error.message; message.hidden = false; button.disabled = false; } return; }
        // T186: an answer for an editor opened again meanwhile (another Character, or the same) is left out, as follow's are
        if (opening !== shown) return;
        show(state);
        clearTimeout(timer);
        timer = setTimeout(() => void follow(opening), POLL_MS);
    });
    /** The editor opened again (another Character, or the same): nothing shown until it is pressed. */
    return function reset() {
        shown += 1; clearTimeout(timer);
        show({ state: "idle" });
        message.hidden = true;
    };
}
