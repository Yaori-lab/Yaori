// T322: [Show diagrams (Mermaid) in chats]. Akane Chat keeps it (config/settings.json mermaidDiagrams; /api/admin/mermaid through
// /api/chat) and gets Mermaid the first time a diagram is drawn. The line under the explanation says which Mermaid is used, that it is
// not got yet, or why it could not be got.
/** What the state says (the answer of /api/admin/mermaid); nothing while it is off. */
export function mermaidStateText(answer, t) {
    if (!answer.enabled) return "";
    if (answer.ready) return t("mermaid.ready", { version: answer.version });
    return answer.error ? t("mermaid.failed", { error: answer.error }) : t("mermaid.notYet");
}

export function installMermaid({ t, request }) {
    const box = document.querySelector("#mermaid-enabled"), state = document.querySelector("#mermaid-state");
    function show(answer, error = "") {
        box.checked = answer.enabled;
        state.textContent = error || mermaidStateText(answer, t);
        state.classList.toggle("error", Boolean(error) || Boolean(answer.enabled && !answer.ready && answer.error));
    }
    async function reload() {
        try { show(await request("/api/admin/mermaid")); }
        catch (error) { state.textContent = error.message; state.classList.add("error"); }
    }
    box.addEventListener("change", async () => {
        box.disabled = true;
        try { show(await request("/api/admin/mermaid", { method: "PUT", body: JSON.stringify({ enabled: box.checked }) })); }
        catch (error) { box.checked = !box.checked; state.textContent = error.message; state.classList.add("error"); }
        finally { box.disabled = false; }
    });
    return { reload };
}
