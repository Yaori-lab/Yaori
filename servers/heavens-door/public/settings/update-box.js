// v0.8.19.225 (in place of 0.8.19.224's picture of the steps, [Update Yaori] under the first-run note): a new version
// started in the folder it was unzipped to looks like a first start; from here it updates the folder used until now. The folder:
// one found beside this one (Akane Chat lists them), typed, or chosen in this PC's folder dialog ([Browse...]). [Update Yaori] starts
// the Launcher's update (it checks, and updates when nothing is wrong: this folder is stopped, that one updated and started) and
// this tab moves to its screen (T275: also when that is up only after the button's answer: it is asked until then).

/** A folder found: its path, its version and its Characters. */
export function candidateText(candidate, t) {
    return t("settings.updateCandidate", { folder: candidate.folder, version: candidate.version ?? "?", count: candidate.characters ?? 0 });
}

export function installUpdateBox({ t, request }) {
    const $ = (selector) => document.querySelector(selector);
    const found = $("#update-found"), target = $("#update-target"), run = $("#update-run");
    let candidates = [];
    /** A refusal in the page's words when it has them (Akane Chat's code), else Akane Chat's message. */
    const refusal = (error) => { const key = `settings.updateRefused.${error.code}`; const text = error.code ? t(key, { log: error.log }) : key; return text === key ? error.message : text; };
    /** T275: the address of the update's screen: of the button's answer, else (the update takes long to begin) asked every second until it has one, it ended, or it did not start (the error). */
    async function screenOf(url) {
        for (let answer = null; !url; url = answer.run?.url ?? null) {
            await new Promise((resolve) => { setTimeout(resolve, 1000); });
            answer = await request("/api/admin/update/run");
            if (answer.run?.state === "failed" && !answer.run.url) throw Object.assign(new Error("The update failed."), { code: "failed", log: answer.run.logFile });
        }
        return url;
    }
    const say = (text, error = false) => { $("#update-box-message").textContent = text || ""; $("#update-box-message").classList.toggle("error", error); };
    const pick = (folder) => { found.value = candidates.some((item) => item.folder === folder) ? folder : ""; };
    function fill() {
        found.replaceChildren(...candidates.map((item) => new Option(candidateText(item, t), item.folder)), new Option(t("settings.updateOther"), ""));
        found.hidden = !candidates.length;
        if (candidates.length && !target.value) target.value = candidates[0].folder;
        pick(target.value);
    }
    async function load() {
        try { candidates = (await request("/api/admin/update/candidates")).candidates ?? []; } catch { candidates = []; }
        fill();
    }
    async function browse() {
        say("");
        try {
            const chosen = await request("/api/admin/update/folder", { method: "POST", body: JSON.stringify({ title: t("settings.updateBrowseTitle") }) });
            if (chosen.folder) { target.value = chosen.folder; pick(chosen.folder); }
        } catch (error) { say(error.message, true); }
    }
    async function start() {
        const folder = target.value.trim();
        if (!folder) { say(t("settings.updateNoFolder"), true); target.focus(); return; }
        say(t("settings.updateStarting")); run.disabled = true;
        try {
            const { url } = await request("/api/admin/update/run", { method: "POST", body: JSON.stringify({ target: folder, back: window.location.href }) });
            window.location.assign(await screenOf(url));
        } catch (error) { say(refusal(error), true); run.disabled = false; }
    }
    found.addEventListener("change", () => { target.value = found.value; if (!found.value) target.focus(); });
    target.addEventListener("input", () => { pick(target.value.trim()); });
    $("#update-browse").addEventListener("click", () => { void browse(); });
    run.addEventListener("click", () => { void start(); });
    return { load };
}
