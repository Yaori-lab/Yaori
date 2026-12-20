// v0.8.15.121: [Social networks and boards] in the character editor — a pull-down of the places outside
// Akane Chat (Misskey), [Settings] and [Connect]/[Disconnect]. The Character keeps the settings in its own .env and writes them itself
// (management venues, venues/<kind>, venues/<kind>/connect, venues/<kind>/check); the token is never shown back, only its
// last four characters.
// a settings screen that checks the connection and lets it be fixed there — [Check connection] in the settings dialog tries the settings as typed
// and shows at once whether they connect, or which step failed with its HTTP status, error code, details and what to fix.
// [Save] checks first too. After [Connect] the state is followed until it connects or says why it did not.

const $ = (selector) => document.querySelector(selector);
const CONNECT_WAIT_MS = 15_000;
const CONNECT_POLL_MS = 500;

/** What to fix, from a failed check: the hint's key under venues.hints (and the permission's under venues.permissions). */
export function venueCheckHint(failed) {
    const code = String(failed?.code ?? "");
    if (code === "timeout") return { key: "timeout" };
    if (code === "unreachable") return { key: unreachableHint(String(failed?.message ?? "")) };
    return refusedHint(failed, code);
}

/** v0.8.23.22 (R24, T54: venueCheckHint, 24, by its parts): why the server could not be reached, from the error's words. */
function unreachableHint(message) {
    if (/\b(?:ENOTFOUND|EAI_AGAIN)\b/u.test(message)) return "dns";
    if (/\bECONNREFUSED\b/u.test(message)) return "refused";
    if (/CERT|SSL|TLS|self[- ]signed/iu.test(message)) return "certificate";
    return "unreachable";
}

/** v0.8.23.22 (R24, T54): the refusals of a server's answer, by its HTTP status or its error code, in the order they are told. */
const REFUSALS = [
    { status: 401, code: /^(?:AUTHENTICATION_FAILED|CREDENTIAL_REQUIRED|INVALID_TOKEN)$/u, key: "token" },
    { status: 403, code: /PERMISSION_DENIED|ACCESS_DENIED/u, key: "permission" },
    { status: 429, code: /^RATE_LIMIT_EXCEEDED$/u, key: "rateLimit" },
    { status: 404, code: /^(?:malformed_response|http_405)$/u, key: "notMisskey" },
];
/** v0.8.23.22 (R24, T54): what the server's answer refused (the token, a permission and its step, the rate, not a Misskey), else other. */
function refusedHint(failed, code) {
    const found = REFUSALS.find((refusal) => failed?.status === refusal.status || refusal.code.test(code));
    if (!found) return { key: "other" };
    return found.key === "permission" ? { key: "permission", permission: failed?.step } : { key: found.key };
}

/**
 * v0.8.18.5 ("+ Add" has the same [Social networks and boards] as "Edit"): `loadPending(list)` is the same section for a
 * Character not made yet. [Settings] keeps what is typed and [Connect]/[Disconnect] whether to connect, here in the dialog; [Check connection] is
 * inactive (there is no Character to try them yet). `applyPending(base)` hands them to the new Character once it is there
 * (PUT venues/<kind>, then connect when chosen) and answers the failures.
 * v0.8.18.10 (Heaven's Door's full editor gets the same section): `book` is a Character that does not run (Heaven's
 * Door): what is set and whether it connects are the request it applies on its next start (character-venues.ts). [Connect] says
 * whether it connects then (`venue.connect`; nothing connects now) and [Check connection] is inactive (it needs the Character running).
 * The texts of the three ways are the editor's own (venues.pending*, venues.book*, venues.checkLater; until 0.8.18.9 Akane
 * Chat's bundle had the pending ones).
 * v0.8.19.3 (one editor: Heaven's Door's editor edits an awake Character too): `book` may be a function, asked each time (the
 * Character Heaven's Door's page shows may be awake or not).
 */
export function installVenueEditor({ t, apiJson, base, book: bookOption = false }) {
    const isBook = () => typeof bookOption === "function" ? bookOption() === true : bookOption === true;
    const section = $("#character-venue-section");
    const select = $("#character-venue");
    const settingsButton = $("#character-venue-settings");
    const connectButton = $("#character-venue-connect");
    const stateLine = $("#character-venue-state");
    const writesLine = $("#character-venue-writes"); // v0.8.15.169
    const dialogWrites = $("#venue-dialog-writes"); // v0.8.19.111
    const dialog = $("#venue-dialog");
    const form = $("#venue-form");
    const urlInput = $("#venue-url");
    const tokenInput = $("#venue-token");
    const tokenSaved = $("#venue-token-saved");
    const domesticInput = $("#venue-domestic-japan"); // v0.8.15.169
    const noticeInput = $("#venue-synthetic-notice");
    const noticeDefault = $("#venue-synthetic-notice-default");
    const checkButton = $("#venue-check");
    const checkResult = $("#venue-check-result");
    const clearButton = $("#venue-clear");
    const saveButton = $("#venue-save");

    let venues = [];
    let pending = null; // v0.8.18.5: Map(kind → { values, connect }) while the Character is not made yet; null for a Character
    let generation = 0; // a reopened editor (or another Character) ends the previous one's waiting
    // v0.8.15.125 (the remaining case of SA1211-01 of the static review of v0.8.15.124): the SNS settings dialog
    // itself closed — [Cancel], Esc or a save that finished — ends what it began, so a check still running does not go on to save.
    let dialogRun = 0;
    dialog.addEventListener("close", () => { dialogRun++; });
    let busy = false;

    const current = () => venues.find((venue) => venue.kind === select.value) ?? venues[0] ?? null;
    function setState(text, kind = "") {
        stateLine.textContent = text;
        stateLine.classList.toggle("error", kind === "error");
        stateLine.classList.toggle("success", kind === "success");
        // v0.8.19.111 (the notes under the row only with [Show descriptions]): a state line is a note; what an action answered
        // (success, error) stays shown
        stateLine.classList.toggle("hint-note", kind === "");
    }
    function render() {
        const selected = select.value;
        select.replaceChildren(...venues.map((venue) => { const option = document.createElement("option"); option.value = venue.kind; option.textContent = venue.label; return option; }));
        if (venues.some((venue) => venue.kind === selected)) select.value = selected;
        const venue = current();
        section.hidden = !venue;
        if (!venue) return;
        if (pending) { renderPending(venue); return; }
        if (isBook()) { renderBook(venue); return; }
        const on = venue.state !== "off";
        connectButton.textContent = t(on ? "venues.disconnect" : "venues.connect");
        connectButton.disabled = busy || (!on && !venue.configured);
        settingsButton.disabled = busy;
        renderWrites(venue);
        if (!venue.configured) { setState(t("venues.notConfigured")); return; }
        const state = t(`venues.state.${venue.state}`, { account: venue.account ?? "" });
        if (venue.state === "connected") setState(state, "success");
        else if (venue.lastError) setState(`${state} ${t("venues.lastError", { message: venue.lastError })}`, venue.state === "disconnected" ? "error" : "");
        else setState(state);
    }
    /**
     * v0.8.18.13 (the notice of who may write on SNS / BBS is shown on every screen alike): a Character not made yet
     * has no answer of its own, so the line follows the type chosen in the form (#character-sex) and the "for Japan" mark set
     * here, by the Character's rule (venue-write-policy.ts venueWriteAccess: a Synthetic always; a person or a prosthetic body
     * only on a service for Japan; an AI never).
     */
    function pendingWrites(venue, kept) {
        return writesWith(venue, kept ? kept.values.domesticJapan === true : venue.domesticJapan === true, kept?.values.syntheticNotice);
    }
    /** The Character's type: its own answer, or (not made yet) the type chosen in the form. */
    function familyOf(venue) {
        if (!pending) return venue.characterType;
        const sex = $("#character-sex")?.value || "unspecified";
        return sex === "ai" || sex === "synthetic" || sex === "prosthetic" ? sex : "human";
    }
    /** v0.8.19.111: who may write there with the "for Japan" mark and the line given (the Character's rule, as above). */
    function writesWith(venue, domesticJapan, notice) {
        const family = familyOf(venue);
        if (family === undefined) return { ...venue, writes: undefined }; // an older Character that does not say
        return { ...venue, characterType: family, writes: family === "synthetic" || (family !== "ai" && domesticJapan), syntheticNotice: notice || null,
            defaultSyntheticNotice: venue.defaultSyntheticNotices[domesticJapan ? "japan" : "other"] }; // v0.8.22.102 (T84): the Character's lines (venue-write-policy.ts)
    }
    $("#character-sex")?.addEventListener("change", () => { if (pending) render(); });
    /** v0.8.18.5: a Character not made yet: what was set here, and whether it connects once it is made. */
    function renderPending(venue) {
        const kept = pending.get(venue.kind);
        connectButton.textContent = t(kept?.connect ? "venues.disconnect" : "venues.connect");
        connectButton.disabled = busy || !kept;
        settingsButton.disabled = busy;
        renderWrites(pendingWrites(venue, kept)); // v0.8.18.13: shown here too (until 0.8.18.12 hidden while not made)
        if (!kept) { setState(t("venues.notConfigured")); return; }
        setState(t(kept.connect ? "venues.pendingOn" : "venues.pendingOff", { server: originOf(kept.values.url) || kept.values.url }));
    }
    /** v0.8.18.10: a Character that does not run: whether it connects when it starts, and whether that waits for its start. */
    function renderBook(venue) {
        connectButton.textContent = t(venue.connect && venue.configured ? "venues.disconnect" : "venues.connect");
        connectButton.disabled = busy || !venue.configured;
        settingsButton.disabled = busy;
        renderWrites(venue);
        if (!venue.configured) { setState(t("venues.notConfigured")); return; }
        const line = t(venue.connect ? "venues.bookOn" : "venues.bookOff", { server: venue.origin ?? "" });
        setState(venue.pending ? `${line} ${t("venues.bookPending")}` : line);
    }
    function loadPending(list) {
        generation++; busy = false; pending = new Map();
        venues = Array.isArray(list) ? list : [];
        render();
    }
    /** The settings kept for a Character just made, handed to it; the failures, one line each (empty: all done). */
    async function applyPending(target) {
        const kept = pending ? [...pending] : [];
        const failures = [];
        for (const [kind, { values, connect }] of kept) {
            const label = venues.find((venue) => venue.kind === kind)?.label ?? kind;
            try {
                await apiJson(`${target}/venues/${encodeURIComponent(kind)}`, { method: "PUT", body: JSON.stringify(values) });
                if (connect) await apiJson(`${target}/venues/${encodeURIComponent(kind)}/connect`, { method: "POST", body: JSON.stringify({ connect: true }) });
            } catch (error) { failures.push(`${label}: ${error.message}`); }
        }
        return failures;
    }
    /**
     * v0.8.15.169: who may write here — a Synthetic always (every note ends with its line), a person
     * or a prosthetic body only on a service for Japan, an AI never. The Character decides (venue-write-policy.ts); this
     * only tells.
     */
    function writesText(venue) {
        if (venue.writes === undefined) return "";
        if (venue.writes) return venue.characterType === "synthetic" ? t("venues.writes.synthetic", { notice: venue.syntheticNotice ?? venue.defaultSyntheticNotice ?? "" }) : t("venues.writes.domestic");
        return venue.characterType === "ai" ? t("venues.writes.ai") : t("venues.writes.abroad");
    }
    function showWrites(line, venue) {
        line.textContent = venue ? writesText(venue) : "";
        line.hidden = !line.textContent;
        line.classList.toggle("error", venue?.writes === false);
    }
    function renderWrites(venue) { showWrites(writesLine, venue); }
    /**
     * v0.8.19.111 (the warning in the SNS / BBS settings, and shown again on [Save] to be acknowledged with [OK]): the
     * line follows the "for Japan" mark and the line typed in the dialog; a Character that may not write there is told on [Save].
     */
    function dialogVenue() { const venue = current(); return venue ? writesWith(venue, domesticInput.checked, noticeInput.value.trim()) : null; }
    function renderDialogWrites() { showWrites(dialogWrites, dialogVenue()); }
    function acknowledgeWrites() {
        const venue = dialogVenue();
        if (venue?.writes === false) alert(writesText(venue));
    }
    async function load() {
        const mine = ++generation;
        busy = false;
        try {
            const result = await apiJson(`${base()}/venues`);
            if (mine !== generation) return;
            venues = Array.isArray(result.venues) ? result.venues : [];
        } catch {
            if (mine !== generation) return;
            venues = []; // an older Character without venues: the section stays hidden
        }
        render();
    }
    /**
     * Another Character (or the editor closed): what was in progress for the previous one ends without effect.
     * v0.8.15.124 (SA1211-01 of the static analysis of v0.8.15.121.1 and 123): a save waiting for its check went on
     * after the editor was reopened for another Character and saved the first one's settings to it (the address and the
     * values were read again after the wait). Every request now keeps the Character, the place and the values it began
     * with, and nothing is done once `generation` has moved on. The dialog's fields are emptied too.
     */
    function reset() {
        generation++; venues = []; pending = null; busy = false; section.hidden = true;
        if (dialog.open) dialog.close();
        urlInput.value = ""; tokenInput.value = ""; domesticInput.checked = false; noticeInput.value = ""; showCheck([], "");
        writesLine.textContent = ""; writesLine.hidden = true;
    }

    /** [Connect]: followed until it connects or says why it did not (the Character keeps trying again on its own). */
    async function followConnect(mine) {
        const until = Date.now() + CONNECT_WAIT_MS;
        while (mine === generation && Date.now() < until) {
            await new Promise((resolve) => setTimeout(resolve, CONNECT_POLL_MS));
            if (mine !== generation) return;
            try { venues = (await apiJson(`${base()}/venues`)).venues ?? venues; } catch { /* the next poll tries again */ }
            if (mine !== generation) return;
            const venue = current();
            if (!venue || venue.state === "off" || venue.state === "connected") break;
            if (venue.lastError) { busy = false; render(); setState(t("venues.connectFailed", { message: venue.lastError }), "error"); return; }
        }
        busy = false;
        render();
    }
    connectButton.addEventListener("click", async () => {
        const venue = current();
        if (!venue || busy) return;
        if (pending) { const kept = pending.get(venue.kind); if (kept) { kept.connect = !kept.connect; render(); } return; } // v0.8.18.5
        const book = isBook();
        const connect = book ? !(venue.connect && venue.configured) : venue.state === "off"; // v0.8.18.10: a book: whether it connects at its start
        const mine = generation;
        const target = base();
        busy = true; render();
        if (connect && !book) setState(t("venues.connectWaiting"));
        try {
            const answer = await apiJson(`${target}/venues/${encodeURIComponent(venue.kind)}/connect`, { method: "POST", body: JSON.stringify({ connect }) });
            if (mine !== generation) return;
            venues = answer.venues ?? venues;
        } catch (error) {
            if (mine !== generation) return;
            busy = false; render(); setState(t("venues.failed", { message: error.message }), "error"); return;
        }
        if (connect && !book) await followConnect(mine);
        else { busy = false; render(); }
    });

    // ---- [Settings] ----
    function showCheck(lines, kind) {
        checkResult.replaceChildren(...lines.map((line) => { const p = document.createElement("p"); p.textContent = line; return p; }));
        checkResult.hidden = !lines.length;
        checkResult.classList.toggle("error", kind === "error");
        checkResult.classList.toggle("success", kind === "success");
    }
    /** The lines that say what the check found: success, or the failed step with its status, code, details and what to fix. */
    function checkLines(check) {
        if (check.ok) return [t("venues.checkOk", { account: check.account ?? "", server: check.server ?? check.origin })];
        const failed = check.failed ?? {};
        const hint = venueCheckHint(failed);
        const lines = [t("venues.checkFailed", { step: t(`venues.steps.${failed.step}`), endpoint: failed.endpoint ?? "", code: failed.code ?? "" })];
        if (failed.status) lines.push(t("venues.checkStatus", { status: failed.status }));
        if (failed.message) lines.push(t("venues.checkDetail", { message: failed.message }));
        lines.push(t(`venues.hints.${hint.key}`, hint.permission ? { permission: t(`venues.permissions.${hint.permission}`) } : undefined));
        return lines;
    }
    const typed = () => ({ url: urlInput.value.trim(), token: tokenInput.value.trim(), domesticJapan: domesticInput.checked, syntheticNotice: noticeInput.value.trim() }); // v0.8.15.169
    /** v0.8.15.169: the default line follows the "service for Japan" mark (Japanese there, English elsewhere). */
    function followDomestic() { noticeDefault.textContent = t("venues.syntheticNoticeDefault", { line: current().defaultSyntheticNotices[domesticInput.checked ? "japan" : "other"] }); } // v0.8.22.102 (T84)
    domesticInput.addEventListener("change", followDomestic);
    domesticInput.addEventListener("change", () => renderDialogWrites()); // v0.8.19.111
    noticeInput.addEventListener("input", () => renderDialogWrites());
    /** What a dialog request began with: the Character, the place, the values, and whether it is still current. */
    function session() {
        const mine = generation;
        const run = dialogRun;
        const venue = current();
        return { venue, path: `${base()}/venues/${encodeURIComponent(venue?.kind ?? "")}`, values: typed(), stale: () => mine !== generation || run !== dialogRun };
    }
    /**
     * v0.8.15.124 (AC-SEC-07 of the security reviews of v0.8.15.121.1 and 123): the saved token belongs to the server
     * it was saved for. With another server's address the token must be entered (the Character refuses otherwise too).
     */
    const originOf = (text) => { try { return new URL(text).origin; } catch { return ""; } };
    function followServer() {
        const venue = current();
        const sameServer = Boolean(venue?.tokenTail) && originOf(urlInput.value.trim()) === venue.origin;
        tokenInput.required = !sameServer;
        tokenSaved.textContent = venue?.tokenTail ? t(sameServer ? "venues.tokenSaved" : "venues.tokenNewServer", { tail: venue.tokenTail }) : "";
        tokenSaved.hidden = !venue?.tokenTail;
    }
    urlInput.addEventListener("input", followServer);
    // v0.8.18.5: [Check connection] is inactive for a Character not made yet (nothing can try the settings before it is there).
    function setDialogBusy(on) { for (const button of [checkButton, clearButton, saveButton]) button.disabled = on; if (pending || isBook()) checkButton.disabled = true; }
    /** The settings as typed, tried by the Character; null when the request itself failed (shown already). */
    async function runCheck(started) {
        showCheck([t("venues.checking")], "");
        try {
            const { check } = await apiJson(`${started.path}/check`, { method: "POST", body: JSON.stringify(started.values) });
            if (started.stale()) return null;
            showCheck(checkLines(check), check.ok ? "success" : "error");
            return check;
        } catch (error) {
            if (!started.stale()) showCheck([t("venues.failed", { message: error.message })], "error");
            return null;
        }
    }
    settingsButton.addEventListener("click", () => {
        const venue = current();
        if (!venue) return;
        $("#venue-dialog-title").textContent = t("venues.dialogTitle", { place: venue.label });
        const kept = pending?.get(venue.kind)?.values; // v0.8.18.5: what was typed for a Character not made yet
        urlInput.value = kept ? kept.url : venue.origin ?? "";
        tokenInput.value = kept ? kept.token : "";
        domesticInput.checked = kept ? kept.domesticJapan : venue.domesticJapan === true; // v0.8.15.169
        noticeInput.value = kept ? kept.syntheticNotice : venue.syntheticNotice ?? "";
        followDomestic();
        followServer();
        renderDialogWrites(); // v0.8.19.111
        if (pending) tokenInput.required = true;
        clearButton.hidden = pending ? !kept : !venue.configured;
        showCheck(pending ? [t("venues.checkLater")] : isBook() ? [t("venues.bookCheckLater")] : [], "");
        setDialogBusy(false);
        dialog.showModal();
    });
    checkButton.addEventListener("click", async () => {
        if (!urlInput.reportValidity() || !tokenInput.reportValidity()) return;
        const started = session();
        setDialogBusy(true);
        try { await runCheck(started); } finally { if (!started.stale()) setDialogBusy(false); } // a reopened dialog is its own
    });
    /** v0.8.18.5: on a Character not made yet, the values are kept here until it is made (v0.8.23.48, R24: out of the submit). */
    function keepUntilMade(started) {
        if (!urlInput.reportValidity() || !tokenInput.reportValidity()) return;
        acknowledgeWrites(); // v0.8.19.111
        pending.set(started.venue.kind, { values: started.values, connect: pending.get(started.venue.kind)?.connect ?? false });
        dialog.close(); render();
    }
    /** A book's address (and its token, when one is asked) is filled in as asked. */
    function bookValuesReady() { return urlInput.reportValidity() && (!tokenInput.required || tokenInput.reportValidity()); }
    /** The saved venues shown, the dialog closed. */
    function showSaved(answer, venue) {
        venues = answer.venues ?? venues;
        dialog.close();
        render();
        setState(t("venues.saved", { place: venue.label }), "success");
    }
    /** The values checked and saved (v0.8.23.48, R24: out of the submit). */
    async function checkAndSave(started) {
        const book = isBook();
        if (book && !bookValuesReady()) return;
        acknowledgeWrites(); // v0.8.19.111: before the check and the save
        setDialogBusy(true);
        try {
            const check = book ? { ok: true } : await runCheck(started); // v0.8.18.10: a book is checked by the server, not tried
            if (started.stale() || (!check?.ok && !confirm(t("venues.confirmSaveUnchecked"))) || started.stale()) return;
            const answer = await apiJson(started.path, { method: "PUT", body: JSON.stringify(started.values) });
            if (started.stale()) return;
            showSaved(answer, started.venue);
        } catch (error) {
            if (!started.stale()) showCheck([t("venues.failed", { message: error.message })], "error");
        } finally { if (!started.stale()) setDialogBusy(false); }
    }
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const started = session();
        if (!started.venue) return;
        if (pending) keepUntilMade(started);
        else await checkAndSave(started);
    });
    clearButton.addEventListener("click", async () => {
        const started = session();
        const venue = started.venue;
        if (!venue || !confirm(t("venues.confirmClear", { place: venue.label })) || started.stale()) return;
        if (pending) { pending.delete(venue.kind); dialog.close(); render(); return; } // v0.8.18.5
        setDialogBusy(true);
        try {
            const answer = await apiJson(started.path, { method: "PUT", body: JSON.stringify({ clear: true }) });
            if (started.stale()) return;
            venues = answer.venues ?? venues;
            dialog.close();
            render();
        } catch (error) {
            if (!started.stale()) showCheck([t("venues.failed", { message: error.message })], "error");
        } finally { if (!started.stale()) setDialogBusy(false); }
    });
    select.addEventListener("change", render);

    /** v0.8.18.10: what was set for a Character not made yet, for a screen that sends it with the creation (Gold Experience). */
    function pendingVenues() { return pending ? [...pending].map(([kind, { values, connect }]) => ({ kind, ...values, connect })) : []; }

    return { load, reset, loadPending, applyPending, pendingVenues };
}
