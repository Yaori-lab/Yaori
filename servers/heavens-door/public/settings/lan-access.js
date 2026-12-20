// T192 (0.9.2): [Use from other devices on the LAN]. Akane Chat keeps it (config/settings.json lanAccess; /api/admin/lan-access
// through /api/chat) and uses it from the next start of Yaori. The line under the switch says what is used now and what the next
// start will do; while the LAN is served, the addresses to open on a phone or a tablet are listed (each selected by a tap, to copy).
/** What is used now and from the next start (the answer of /api/admin/lan-access). */
export function lanAccessStateText(answer, t) {
    const served = answer.served.length > 0;
    if (served) return answer.enabled ? t("lanAccess.served") : t("lanAccess.servedUntilRestart");
    if (!answer.enabled) return "";
    return answer.enabledAtStart ? t("lanAccess.noAddress") : t("lanAccess.fromNextStart");
}
/** What turning it on did to the firewall (only in the answer of a change). */
export function lanFirewallText(answer, t) {
    const firewall = answer.firewall;
    if (!firewall) return "";
    if (firewall.failures.length) return t("lanAccess.firewallFailed", { detail: firewall.failures.join(" ") });
    return firewall.opened ? t("lanAccess.firewallOpened") : t("lanAccess.firewallOther", { ports: firewall.ports.join(", ") });
}

export function installLanAccess({ t, request }) {
    const $ = (selector) => document.querySelector(selector);
    const box = $("#lan-access-enabled"), state = $("#lan-access-state"), urls = $("#lan-access-urls");
    const item = (text) => { const node = document.createElement("li"); node.textContent = text; return node; };
    function show(answer, error = "") {
        box.checked = answer.enabled;
        state.textContent = [lanAccessStateText(answer, t), lanFirewallText(answer, t), error].filter(Boolean).join(" ");
        state.classList.toggle("error", Boolean(error) || Boolean(answer.firewall?.failures.length));
        urls.replaceChildren(...answer.served.map((address) => item(`http://${address}:${answer.port}/`)));
        urls.hidden = !answer.served.length;
    }
    let last = null;
    async function reload() {
        try { last = await request("/api/admin/lan-access"); show(last); }
        catch (error) { state.textContent = error.message; state.classList.add("error"); }
    }
    box.addEventListener("change", async () => {
        box.disabled = true;
        try { last = await request("/api/admin/lan-access", { method: "PUT", body: JSON.stringify({ enabled: box.checked }) }); show(last); }
        catch (error) { if (last) show(last, error.message); else { state.textContent = error.message; state.classList.add("error"); } }
        finally { box.disabled = false; }
    });
    return { reload };
}
