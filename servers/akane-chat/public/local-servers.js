// v0.8.18.5 (the window follows the UI guideline and has every local server): [API keys / local LLM settings]'s "Local LLM" opens the window of servers/local
// as a dialog, with the setups' words (servers/local/setup/i18n, through /api/admin/local-setup/strings) and in its order:
// This PC → What runs on this PC → Settings → the state and the URLs → What the setup prints → [Stop] / [Set up] / [Close]. The same
// backend runs it (ui-backend.js through Akane Chat's /api/admin/local-setup, as the window does), so what the window does
// and what this screen does are one. What a browser cannot do is left out: no [Browse...] (the path is typed). A local LLM set
// up here gets its server URL at once (the model of IC-Source's models.json whose Ollama tag is the one installed;
// /api/admin/local-llms), as the panel of v0.8.18.0 did; the other servers' URLs are shown to be entered, as in the window.
// Every text is set as text, never HTML.
// v0.8.18.7 (three sections — speech, Embedding, image — from the top, each first chosen as [This PC] or [Local server / another PC]): the window's three sections, each with its two choices first (neither chosen at first; a part not chosen is left as
// it is). "This PC" shows what this PC runs for it and [Set up] installs it; "Local server / another PC" shows the server PC's
// address and [Check connection] (/api/admin/local-remote), which finds its models and sets them. The Web search is the speech AI's.
// A file at hand is chosen with [Browse...] (/api/admin/local-file-pick: this PC's own file dialog, as D4C's folder dialog), never
// typed. Whatever was set up on this PC is set in Yaori at once, the same way as a server PC (127.0.0.1): the speech AI's
// default AI model gets its server, its Aux model's, the Web search and the local Embedding as one set.
// v0.8.19.4 (the report on the image server of v0.8.19.1, items 2 and 3 and its fixes 4 and 7): "every
// GPU" beside the GPU number (one sd-server per GPU, pictures side by side), [Find GPUs] (/api/admin/local-setup/devices: the
// numbers and names the stable-diffusion.cpp program itself lists) and what the image server of this PC holds (one server, every model kept).
// v0.8.19.64 ([Key set] opened this window as if nothing were set up; the values set are to be seen and
// changed): each part starts with what is set now (/api/admin/local-current: its server, its models, the Web search; never a key),
// a server PC's part has [Local server / another PC] chosen with its address in (this PC's: nothing chosen, nothing installed again
// unless chosen). (The list of the models' time-outs under it, model-timeouts.js: until 0.8.19.207. A time-out is set in its model's details.)
// v0.8.19.152: the window is "Add local AI models" (dialogTitle), opened from the
// Settings page and from every AI model's [Detailed settings] too; its version is no longer in the title.
// v0.8.19.161 (the local LLM candidates of each language; this PC's UI language, chats' languages and GPU
// looked at, the candidates that fit listed, a switch between those and every candidate, up to three installed at once): the speech
// AI's "This PC" has the candidates under the model (local-llm-choice.js; the list and the memory from detect, the languages from
// local-current), and "Do not install" for the model when only candidates are wanted. Each candidate chosen is one step of the run
// (setup-catalog-llm.js); afterwards [Check connection] of this PC makes them AI models (Akane Chat finds the candidates Ollama has).
// v0.8.19.149 (an icon for the local LLMs, shown and changed as the cloud AIs'): [Icon picture] at the bottom left (UI-GUIDELINES
// 4.5.1), the picture of the company "local" (user-icons.js): the row "Local LLM" of [API keys / local LLM settings] and the local LLMs'
// AI models without their own show it, as a cloud AI's key dialog sets its company's.
import { agreedToTerms, imageCatalogForGpus, LOCAL_SERVERS_CLOSED } from "./image-server-editor.js"; // v0.8.19.207: for every GPU typed (until 0.8.19.206 imageCatalogFor, one GPU); T195: agreedToTerms, the one question before a setup
import { loadUserIcons, userIconButton } from "./user-icons.js";
import { isThisPcHost } from "./local-label.js"; // T275: the one rule of this PC's names
import { setSizeFields, showSizeDefault, sizeFields, sizeUsed, titledRow } from "./image-size.js"; // v0.8.22.65: a picture's size, as every screen takes it
import { canAddPick, candidateGroups, candidateRows, keptChoices, EMBEDDING_SIZES, VL_EMBEDDING_SIZES, embeddingSizesOf, gpusTaking, judgeFits, keptOf, KEEP_LOADED, SPEECH_STEPS, lastOptions } from "./local-llm-choice.js"; // v0.8.19.161; v0.8.19.162: the pull-downs'
import { llamaBuildRow } from "./llama-build.js"; // T304: the llama.cpp build of the llama-server setups
import { itemNames, itemStates, lanChoices, localStatusBox, openedChoice, updateBatches, updateChoices } from "./local-status.js"; // T305: what is usable, not yet set up or failed, with the button for each
import { autoChoices, autoSetupBox, buildsOf, failedBuilds, setNow, withSource, withoutSteps } from "./auto-setup.js"; // T305: [Auto setup] at the top, the window's own choices under "Choose yourself"
import { localInstalledBox } from "./local-installed.js"; // "On this PC": what the setups put here, its removal

const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
const format = (text, values = {}) => text.replace(/\{(\w+)\}/gu, (whole, key) => (values[key] === undefined ? whole : String(values[key])));
const POLL_MS = 1000;

export function installLocalServers({ t, request: rawRequest, showHints, onDone = () => {}, onApiKeys }) {
    const request = (url, options = {}) => rawRequest(url, options.body === undefined ? options : { ...options, headers: { "Content-Type": "application/json", ...(options.headers ?? {}) } });
    const dialog = document.querySelector("#local-servers-dialog");
    const body = document.querySelector("#local-servers-body");
    let words = {}, found = null, runId = "", from = 0, running = false, session = 0, current = null, currentRead = null;
    let auto = null, autoBox = null, autoSource = ""; // T305: what [Auto setup] runs ({ choices, parts, plan }) and its box
    // v0.8.19.161: whether every candidate is offered; v0.8.19.162: the candidate of each pull-down ("": none) and what they offer
    // v0.8.19.195: one pull-down at first, more with [+] (until 0.8.19.194 three)
    let chosenCandidates = [""], allCandidates = false, candidateList = [];
    const w = (key, values) => format(words[key] ?? key, values);
    const controls = {};
    let iconBox = null;
    /** v0.8.19.149: the one [Icon picture] of this window (made once, kept across its opening). */
    function localIcon() {
        if (iconBox) return iconBox;
        void loadUserIcons();
        iconBox = userIconButton({ t, target: () => ({ kind: "provider", key: "local", name: t("apiKey.localGroup") }) }).element;
        return iconBox;
    }

    const check = (key, className = "") => { const label = el("label", `checkbox-label ${className}`.trim()); const box = el("input"); box.type = "checkbox"; label.append(box, el("span", "", w(key))); return { label, box }; };
    const select = (items) => { const node = el("select"); for (const [value, text] of items) { const option = el("option", null, text); option.value = value; node.append(option); } return node; };
    const field = (key, control, className = "") => titledRow(control, el("span", "local-servers-field-title", w(key)), `local-servers-field ${className}`.trim()); // v0.8.22.76: a group of fields is not put inside a label
    const hint = (text) => el("p", "form-note local-servers-hint", text); // hidden with "Show descriptions" off
    const section = (key) => { const box = el("section", "local-servers-section"); box.append(el("h3", "local-servers-section-title", w(key))); return box; };
    const button = (key, className) => { const node = el("button", className, w(key)); node.type = "button"; return node; };

    function build() {
        body.replaceChildren();
        // the title row: the title, "Show descriptions", [Stop] / [Set up] / [Close] (UI-GUIDELINES 4.5)
        const title = el("div", "dialog-title-row");
        controls.title = el("h2", "", w("dialogTitle")); // v0.8.19.152
        const hints = el("label", "hints-toggle"); controls.hints = el("input"); controls.hints.type = "checkbox"; hints.append(controls.hints, el("span", "", t("characterEditor.character.showHints")));
        const actions = el("div", "dialog-actions");
        controls.cancel = button("cancel", "ghost-button danger"); controls.setUp = button("setUp", "small-button primary"); controls.close = button("close", "ghost-button");
        actions.append(controls.cancel, controls.close, controls.setUp); // v0.8.19.155: [Stop] [Close] [Set up], as [Cancel] [Save]
        title.append(controls.title, hints, actions);
        // T305: [Auto setup] first; everything the window chose by hand before is under "Choose yourself" (folded)
        autoBox = autoSetupBox({ w, el, actions: { plan: autoPlan, start: autoStart, stop: () => stop(true), back: autoLeft, close: () => { void close(); }, apiKeys: () => { void close().then(onApiKeys); } } });
        autoBox.start(null);
        controls.manual = el("details", "local-servers-details local-auto-manual"); controls.manual.append(el("summary", "local-servers-section-title", w("autoManual")));
        controls.manual.addEventListener("toggle", () => { showTopButtons(); placeSaid(); });
        controls.statusList = localStatusBox({ w, el, actions: { open: openItem, why: openLogs } }); // T305
        controls.saidOutside = el("div", "local-servers-said"); // T305: what a run says, while "Choose yourself" is closed (placeSaid)
        const mine = session;
        controls.installed = localInstalledBox({ w, el, request, showMessage: (text, error) => showIn(mine, text, error), changed: () => { void loadCurrent(false, false); } /* R16: the list is the one the removal brought */, update: runUpdate });
        body.append(title, autoBox.box, controls.statusList.box, controls.saidOutside, controls.installed.box, controls.manual);

        const pc = section("foundLabel");
        // v0.8.19.199: the diagnosis of this PC (kept; [Diagnose this PC again] makes it again) at the top; blinking red while it runs
        const pcHead = el("div", "local-servers-head");
        controls.diagnose = button("diagnosing", "small-button local-servers-diagnose"); controls.diagnose.disabled = true;
        pcHead.append(pc.firstChild, controls.diagnose);
        controls.found = el("div", "local-servers-found");
        controls.found.append(el("p", "local-servers-diagnosing", w("diagnosingNote")));
        controls.llama = llamaBuildRow({ el, select, field, hint, w }); // T304: under the diagnosis, for every llama-server setup
        pc.append(pcHead, controls.found, controls.llama.box);

        // v0.8.18.7: Speech AI (with its Web search) → Embedding → Image generation, each "This PC" or "Local server / another PC" first
        controls.parts = {};
        const llm = part("llm", "llm");
        // v0.8.19.162 (the models offered before and the candidates in one list): the speech model is chosen among the candidates
        // v0.8.19.201 (the balancer is not the speech AI's alone, and not a choice): its GPUs and what it does are with this PC, at
        // the top; it is used whenever two GPUs chosen each hold the largest model chosen (until 0.8.19.200 a box under the speech AI)
        controls.balancerBox = el("div", "local-servers-sub"); controls.balancerBox.hidden = true;
        controls.gpus = el("div", "local-servers-gpus"); controls.gpuBoxes = [];
        controls.balancer = el("p", "form-note local-servers-balancer");
        controls.balancerBox.append(field("balancerGpus", controls.gpus), controls.balancer, hint(w("multiNoteShared")));
        pc.append(controls.balancerBox);
        controls.search = check("search");
        // T131: the judge of how a Character answers, on this PC's GPU beside the speech model (checked while it fits, until chosen by hand)
        controls.decision = check("decision"); controls.decisionNote = hint(w("decisionNote"));
        controls.decision.box.addEventListener("change", () => { controls.decisionByHand = true; });
        llm.here.append(itemNode(candidatesPart(), "llm"), itemNode(controls.search.label, "search"), itemNode(controls.decision.label, "judge"), itemNode(controls.decisionNote, "judge"));
        // v0.8.19.64 (Brave Search was in this window once and is not to go from it; not in the pull-down): the
        // Brave Search key of the speech AI's Web search, its state and [Settings] (the key dialog of the page; the key is never shown)
        controls.brave = el("div", "local-servers-brave"); controls.brave.hidden = true;
        llm.box.append(controls.brave);

        const embedding = part("embedding", "embeddingSection");
        controls.embedding = check("embedding"); controls.embeddingSize = select(EMBEDDING_SIZES.map((size) => [size, size]));
        // v0.8.19.201 (one line each, alike: the box, the name, the pull-downs; no title over Qwen3-Embedding's size): BGE-M3's box, what
        // Yaori uses of it (dense and sparse, or sparse; ColBERT named, not to be chosen: the search does not use it) and its device
        controls.embeddingSize.setAttribute("aria-label", w("embeddingSize"));
        controls.sparse = check("sparse");
        controls.sparseMode = select([["both", w("sparseBoth")], ["sparse", w("sparseOnly")], ["colbert", w("sparseColbert")]]);
        controls.sparseMode.lastChild.disabled = true; controls.sparseMode.setAttribute("aria-label", w("sparseUse"));
        controls.sparseDevice = select([["cpu", w("sparseDeviceCpu")]]); controls.sparseDevice.setAttribute("aria-label", w("sparseDevice"));
        controls.sparseNote = hint(w("sparseCpuNote")); controls.sparseNote.hidden = true;
        // T162: the Embedding of pictures too (Qwen3-VL-Embedding on llama.cpp's llama-server), its box and size on a line of their own
        controls.vlEmbedding = check("vlEmbedding"); controls.vlEmbeddingSize = select(VL_EMBEDDING_SIZES.map((size) => [size, size.toUpperCase()]));
        controls.vlEmbeddingSize.setAttribute("aria-label", w("vlEmbeddingSize"));
        embedding.here.append(itemNode(line(controls.embedding.label, controls.embeddingSize), "text"), itemNode(line(controls.sparse.label, controls.sparseMode, controls.sparseDevice), "sparse"),
            itemNode(hint(w("sparseColbertNote")), "sparse"), itemNode(controls.sparseNote, "sparse"), itemNode(line(controls.vlEmbedding.label, controls.vlEmbeddingSize), "vision"), itemNode(hint(w("vlEmbeddingNote")), "vision"));

        const image = part("image", "image");
        // v0.8.19.199: the model pull-downs (more with [+]) and the licenses first; the program, the GPU and the size under [Details]
        controls.programSource = select([["download", w("imageProgramDownload")], ["file", w("imageProgramFile")]]);
        controls.program = pathInput("program");
        controls.modelSource = el("select");
        controls.model = pathInput("model");
        controls.extraModels = []; controls.imagePicks = el("div", "local-servers-candidate-picks");
        controls.addImageModel = button("candidatesAdd", "small-button local-servers-add-pick"); controls.addImageModel.title = w("imageAddTitle");
        image.here.append(field("imageModelSource", controls.modelSource), controls.imagePicks, controls.addImageModel);
        controls.license = el("p", "form-note local-servers-license");
        controls.accept = check("imageLicense");
        image.here.append(controls.license, controls.accept.label);
        const imageMore = el("details", "local-servers-details"); imageMore.append(el("summary", "", w("imageDetails")));
        controls.imageMore = imageMore;
        imageMore.append(field("imageModelLabel", controls.model.row)); // v0.8.19.201: the model's own file or URL in the details (opened when the pull-down asks for it)
        imageMore.append(field("imageProgramSource", controls.programSource), hint(w("imageProgramLabel")), controls.program.row);
        image.here.append(imageMore);
        controls.backend = el("select");
        // v0.8.19.207 (some of the GPUs only: what the command's --device vulkan:0,2 did): the numbers, one or several with commas
        controls.device = el("input"); controls.device.type = "text"; controls.device.inputMode = "numeric"; controls.device.spellcheck = false; controls.device.placeholder = "0,2"; controls.device.value = "0";
        // v0.8.22.65: the size as a width and a height, as every screen takes a picture's size (image-size.js); `size` is their group (disabled as one)
        controls.sizeFields = sizeFields({ width: w("imageWidth"), height: w("imageHeight") }, { max: 4096 }); // a catalogue model may be best beyond 2048 (the setup checks it)
        controls.size = controls.sizeFields.row;
        const imageRow = el("div", "local-servers-image-row");
        imageRow.append(field("imageBackend", controls.backend), field("imageDevice", controls.device), field("imageSize", controls.size));
        imageMore.append(imageRow, hint(`${w("imageNote")}\n${w("imageDownloadNote")}`));
        controls.allGpus = check("imageAllGpus");
        controls.allGpus.box.checked = true; // v0.8.19.5: every GPU unless one is chosen
        // v0.8.19.199: the GPUs the image server's program sees come with the diagnosis of this PC (until 0.8.19.198 [Find GPUs] here)
        controls.gpusFound = el("p", "form-note local-servers-image-gpus", w("imageDiagnoseHint"));
        controls.imageServer = el("div", "local-servers-image-server"); controls.imageServer.append(el("p", "form-note", w("imageServerNote")));
        imageMore.append(controls.allGpus.label, hint(w("imageDeviceList")), controls.gpusFound, controls.imageServer); // v0.8.19.207: the box on a line of its own (in half a row its words broke)

        // v0.8.19.199: [▶ Detailed settings] folded; the models always stay in memory (no "keep loaded" box)
        const options = el("details", "local-servers-section local-servers-details"); options.append(el("summary", "local-servers-section-title", w("optionsDetails")));
        controls.lan = check("lan");
        controls.installer = pathInput("installer");
        options.append(controls.lan.label, hint(w("lanHint")) /* T305: as chosen last; a change sets the usable parts up again */, field("installerLabel", controls.installer.row));
        // v0.8.19.201: no box of URLs and no [Copy the URLs] (of the time URLs were typed into the AI models' details): what is set up here is
        // set at once, and another PC's servers are set by their address ("Local server / another PC", [Check connection])

        // the state, the URLs and the log, as the window shows them
        const state = el("section", "local-servers-section");
        controls.status = el("p", "local-servers-status"); controls.status.setAttribute("role", "status"); controls.status.hidden = true;
        controls.message = el("p", "form-note local-servers-message"); controls.message.hidden = true;
        controls.warnings = el("p", "form-note warning local-servers-warnings"); controls.warnings.hidden = true; // v0.8.19.195: the run's warnings (a disk nearly full)
        const logHead = el("div", "local-servers-head");
        controls.openLogs = button("openLogs", "ghost-button");
        logHead.append(el("span", "local-servers-field-title", w("detailsLabel")), controls.openLogs);
        controls.log = el("pre", "local-servers-log");
        state.append(controls.status, controls.message, controls.warnings, logHead, controls.log);
        controls.saidInside = state;
        placeSaid();

        const bottom = el("div", "dialog-actions");
        controls.cancel2 = button("cancel", "ghost-button danger"); controls.setUp2 = button("setUp", "small-button primary"); controls.close2 = button("close", "ghost-button");
        bottom.append(localIcon(), controls.cancel2, controls.close2, controls.setUp2); // v0.8.19.149: [Icon picture] at the left; v0.8.19.155: [Stop] [Close] [Set up]
        controls.manual.append(hint(w("intro")), pc, llm.box, embedding.box, image.box, options, state, bottom);
        showTopButtons();

        for (const box of [controls.embedding.box, controls.sparse.box, controls.vlEmbedding.box /* T162 */, controls.sparseMode, controls.sparseDevice, controls.gpus, controls.search.box, controls.decision.box /* T131 */, controls.lan.box, controls.programSource, controls.modelSource, controls.backend, controls.device, controls.allGpus.box, ...controls.llama.controls /* T304: an NPU makes the judge possible without a GPU */]) box.addEventListener("change", update);
        controls.lan.box.addEventListener("change", () => { void applyLan(); }); // T305: the usable parts set up again with it
        controls.diagnose.addEventListener("click", () => { void diagnose(true); }); // v0.8.19.199: [Diagnose this PC again]
        controls.addImageModel.addEventListener("click", () => { addImagePick(""); showLicense(); update(); }); // v0.8.19.199
        for (const control of [controls.backend, controls.device, controls.allGpus.box /* A74-06 */]) control.addEventListener("change", () => { fillImageModels(); showLicense(); update(); });
        controls.modelSource.addEventListener("change", () => { showLicense(); openImageFile(); update(); });
        for (const node of [controls.setUp, controls.setUp2]) node.addEventListener("click", () => { void setUp(); });
        for (const node of [controls.cancel, controls.cancel2]) node.addEventListener("click", () => { void stop(true); });
        for (const node of [controls.close, controls.close2]) node.addEventListener("click", () => { void close(); });
        controls.openLogs.addEventListener("click", () => { void openLogs(); });
        controls.hints.addEventListener("change", () => { applyHints(controls.hints.checked); showHints.set(controls.hints.checked).then(applyHints).catch(() => undefined); });
        update();
    }
    /**
     * v0.8.18.7: one section: its title, "This PC" / "Local server / another PC" (neither chosen at first), what this PC runs for it
     * (`here`, filled by build) and the server PC's address with [Check connection] (`remote`).
     */
    function part(kind, titleKey) {
        const box = section(titleKey);
        const places = el("div", "local-servers-places"); places.setAttribute("role", "radiogroup"); places.setAttribute("aria-label", w(titleKey));
        const radio = (value, key) => { const label = el("label", "checkbox-label"); const input = el("input"); input.type = "radio"; input.name = `local-servers-place-${kind}`; input.value = value; label.append(input, el("span", "", w(key))); places.append(label); return input; };
        const thisPc = radio("here", "placeThisPc"), remotePc = radio("remote", "placeRemote");
        const now = el("div", "local-servers-current"); now.hidden = true; // v0.8.19.64: what is set now
        const here = el("div", "local-servers-sub"); here.hidden = true;
        const remote = el("div", "local-servers-sub local-servers-remote"); remote.hidden = true;
        const address = el("input"); address.type = "text"; address.placeholder = "192.168.0.20"; address.spellcheck = false; address.autocomplete = "off";
        address.setAttribute("aria-label", `${w(titleKey)} ${w("remoteAddress")}`);
        const checkButton = el("button", "small-button", w("remoteCheck")); checkButton.type = "button"; checkButton.disabled = true;
        const result = el("p", "form-note local-servers-message"); result.hidden = true; result.setAttribute("role", "status");
        const line = el("div", "local-servers-remote-row");
        line.append(el("span", "local-servers-field-title", w("remoteAddress")), address, checkButton);
        remote.append(line, hint(w("remoteNote")), ...remoteNotes(kind), result); // v0.8.19.201: where another PC's SearXNG is set
        box.append(now, places, here, remote);
        const entry = { kind, box, now, here, remote, thisPc, remotePc, address, checkButton, result, checking: false };
        controls.parts[kind] = entry;
        for (const input of [thisPc, remotePc]) input.addEventListener("change", update);
        address.addEventListener("input", update);
        checkButton.addEventListener("click", () => { void checkRemote(entry, address.value.trim()); });
        return entry;
    }
    /**
     * v0.8.19.161: the candidates of the speech AI's "This PC": the languages and this PC's memory they are chosen for, the switch
     * (off: the recommended ones; on: every candidate). v0.8.19.162 (three pull-downs, none chosen at first; the switch,
     * off at first, changes what they offer): a pull-down per candidate (candidatePick) instead of a list of boxes.
     * v0.8.19.195: the switch between "Recommended" (its left) and "All" (its right); one pull-down at first and [+] for another; the
     * line of the languages chosen for is gone, and the note says the disk's space.
     */
    function candidatesPart() {
        const box = el("div", "local-servers-candidates");
        const head = el("div", "local-servers-head");
        const toggle = el("label", "local-servers-switch");
        const sw = el("span", "switch"); controls.candidatesAll = el("input"); controls.candidatesAll.type = "checkbox"; controls.candidatesAll.setAttribute("role", "switch");
        controls.candidatesAll.setAttribute("aria-label", w("candidatesAll"));
        sw.append(controls.candidatesAll, el("span", "switch-track")); sw.lastChild.setAttribute("aria-hidden", "true");
        toggle.append(el("span", "", w("candidatesRecommended")), sw, el("span", "", w("candidatesAll")));
        head.append(el("span", "local-servers-field-title", w("candidatesTitle")), toggle);
        controls.candidatesNone = el("p", "form-note local-servers-candidates-none", w("candidatesNone")); controls.candidatesNone.hidden = true;
        controls.candidatePicks = [];
        controls.pickList = el("div", "local-servers-candidate-picks");
        controls.addPick = button("candidatesAdd", "small-button local-servers-add-pick"); controls.addPick.title = w("candidatesAddTitle");
        box.append(head, hint(w("candidatesHint")), controls.candidatesNone, controls.pickList, controls.addPick);
        controls.candidatesAll.addEventListener("change", () => { allCandidates = controls.candidatesAll.checked; showCandidates(); });
        controls.addPick.addEventListener("click", () => { chosenCandidates.push(""); showChosen(); update(); });
        syncPicks();
        return box;
    }
    /** v0.8.19.195: as many pull-downs as choices (one more with [+]); [+] only when every pull-down has a candidate and one is left. */
    function syncPicks() {
        while (controls.candidatePicks.length < chosenCandidates.length) {
            const pick = candidatePick(controls.candidatePicks.length);
            controls.candidatePicks.push(pick); controls.pickList.append(pick.box);
        }
        controls.addPick.disabled = running || !found || !canAddPick(chosenCandidates, candidateList);
    }
    /** v0.8.19.162: one pull-down of the candidates ("Candidate 1"...; none chosen at first) and, under it, the candidate chosen in it. */
    function candidatePick(index) {
        const box = el("div", "local-servers-candidate-pick");
        const label = el("label", "local-servers-field inline");
        const select = el("select");
        label.append(el("span", "local-servers-field-title", w("candidatesPick", { n: index + 1 })), select);
        const info = el("div", "local-servers-candidate-text");
        box.append(label, info);
        select.addEventListener("change", () => { chosenCandidates[index] = select.value; showChosen(); update(); });
        return { box, select, info };
    }
    /** v0.8.19.161: a language's name in the page's language ("multi": the multilingual candidates). */
    function languageName(code) {
        if (code === "multi") return w("candidatesMulti");
        return new Intl.DisplayNames([document.documentElement.lang], { type: "language" }).of(code);
    }
    /** v0.8.19.161: the list as it is now (detect and local-current both read); v0.8.19.162: what the pull-downs offer, each choice kept that is still offered. */
    function showCandidates() {
        const languages = current?.languages ?? null;
        if (!found || !languages) return; // v0.8.19.195: "This PC" says it is looking (the line of the languages is gone)
        candidateList = candidateRows(found.llmCatalog, languages, allCandidates);
        chosenCandidates = keptChoices(chosenCandidates, candidateList);
        showChosen();
        update();
    }
    /** v0.8.19.162: every pull-down filled again (a candidate chosen in one cannot be chosen in another), and the note when none is recommended. */
    function showChosen() {
        controls.candidatesNone.hidden = candidateList.some((row) => row.recommended);
        syncPicks(); // v0.8.19.195
        controls.candidatePicks.forEach((pick, index) => fillPick(pick, index));
    }
    /** v0.8.19.162: one pull-down: "None", the recommended candidates and (the switch on) the others, each a group; its choice shown under it. */
    function fillPick(pick, index) {
        pick.select.replaceChildren(choiceOption("", w("candidatesNoneChosen")), ...candidateGroups(candidateList).map((group) => candidateGroup(group, index)));
        pick.select.value = chosenCandidates[index];
        const entry = candidateList.find((row) => row.entry.id === chosenCandidates[index])?.entry;
        pick.info.replaceChildren(...(entry ? candidateInfo(entry) : []));
    }
    function choiceOption(value, text) { const node = el("option", null, text); node.value = value; return node; }
    /** v0.8.19.162: a group of a pull-down: its candidates with their size and state; one Ollama cannot install here, or chosen in another pull-down, cannot be chosen. */
    function candidateGroup(group, index) {
        const node = el("optgroup"); node.label = w(group.key);
        for (const { entry } of group.rows) {
            const option = choiceOption(entry.id, `${entry.name} — ${entry.sizeGB} GB · ${candidateStatus(entry)}`);
            option.disabled = !entry.tag || takenElsewhere(entry.id, index);
            node.append(option);
        }
        return node;
    }
    /** v0.8.19.162: whether another pull-down has this candidate. */
    function takenElsewhere(id, index) { return chosenCandidates.filter((_, at) => at !== index).includes(id); }
    /** v0.8.19.161: whether a candidate runs here, the memory it needs, or why it cannot be installed here. */
    function candidateStatus(entry) {
        if (!entry.tag) return w(`candidatesReason_${entry.reason}`);
        return entry.fits ? w("candidatesFits") : w("candidatesTooLarge", { gb: Math.ceil(entry.needMiB / 1024) });
    }
    /** v0.8.19.167: a candidate's description in the UI language (the dictionary's text of its key), else the catalog's English. */
    function catalogText(entry, field) { return words[entry[`${field}Key`]] ?? entry[field]; }
    /** v0.8.19.161: the candidate chosen: its size, languages and state, and [Details] (its license, fit, refusals, notes and page). */
    function candidateInfo(entry) {
        const meta = [`${entry.sizeGB} GB`, entry.languages.map((item) => languageName(item.language)).join(", "), candidateStatus(entry)].join(" · ");
        const more = el("details", "local-servers-candidate-more");
        const page = el("a", "", entry.url); page.href = entry.url; page.target = "_blank"; page.rel = "noopener noreferrer";
        more.append(el("summary", "", w("candidatesDetails")), ...[["candidatesLicense", catalogText(entry, "license")], ["candidatesCulture", catalogText(entry, "culture")], ["candidatesRefusal", catalogText(entry, "refusal")], ["candidatesNotes", catalogText(entry, "notes")]].filter(([, value]) => value).map(([key, value]) => el("p", "form-note", w(key, { text: value }))));
        const link = el("p", "form-note", w("candidatesPage")); link.append(" ", page); more.append(link);
        return [el("span", `form-note local-servers-candidate-meta${entry.fits ? "" : " warning"}`, meta), more];
    }
    /** v0.8.19.161: the pull-downs as the choices allow (not with "every GPU", whose balancer holds Ollama's port: then none is chosen). */
    function updateCandidates(ready) {
        for (const pick of controls.candidatePicks) pick.select.disabled = !ready; // v0.8.19.162: "every GPU" is one shipped model's alone (builtinAlone)
        controls.candidatesAll.disabled = running;
        syncPicks(); // v0.8.19.195: [+]
    }
    /**
     * v0.8.19.162 (one list): the model setup-local-llm.js ships (Qwen3.5, Gemma 4) when it is the only candidate chosen (its size,
     * else ""): only it can run on every GPU behind the balancer.
     */
    /** v0.8.19.162: whether the speech AI's "This PC" runs a shipped model on every GPU behind the balancer ("Load balancer"). */
    // v0.8.19.199: the candidates chosen, any of them and several (until 0.8.19.198 one shipped model alone: builtinAlone)
    // v0.8.19.201: not a choice: whenever two GPUs chosen at the top each hold the largest candidate chosen
    function balanced() { return controls.parts.llm.thisPc.checked && balancerGpus().length >= 2; }
    /** v0.8.19.201: the GPUs chosen at the top that hold the largest candidate chosen ([] when no candidate is chosen). */
    function balancerGpus() {
        const need = chosenNeedMiB(), use = new Set(controls.gpuBoxes.filter((box) => box.checked).map((box) => Number(box.value)));
        return gpusTaking(found.gpus.filter((gpu) => use.has(gpu.index)), need); // T305: the rule [Auto setup] uses too
    }
    /** v0.8.19.201: whether the balancer is used, and why not, said with this PC's GPUs. */
    function balancerText() {
        if (!controls.parts.llm.thisPc.checked || !chosenCandidates.some(Boolean)) return w("balancerPending");
        const gpus = balancerGpus();
        if (gpus.length >= 2) return w("balancerOn", { list: gpus.join(", ") });
        return w(controls.gpuBoxes.filter((box) => box.checked).length < 2 ? "balancerOffOne" : "balancerOffLarge");
    }
    function showBalancer(ready) {
        controls.balancerBox.hidden = (found?.gpus ?? []).length < 2;
        for (const gpu of controls.gpuBoxes) gpu.disabled = !ready;
        controls.balancer.textContent = balancerText();
    }
    /** v0.8.19.162: the choices of the speech model: on every GPU (setup-local-llm.js --multi-gpu), else each candidate a step of its own. */
    function balancedChoice() { return balanced() ? { enabled: true, multiGpu: true, gpus: balancerGpus(), candidates: chosenCandidates.filter(Boolean) } : { enabled: false }; }
    function chosenIds() { return balanced() ? [] : chosenCandidates.filter(Boolean); }
    function candidatesChoice() { const ids = chosenIds(); return { enabled: controls.parts.llm.thisPc.checked && ids.length > 0, ids }; }
    /** v0.8.19.161: whether the speech AI's "This PC" installs anything (v0.8.19.162: a candidate, alone on every GPU or not). */
    function speechChosen() { return balanced() || candidatesChoice().enabled; }
    /** v0.8.19.200: the memory the largest candidate chosen takes (llm-catalog.js needMiB; until 0.8.19.199 all of them together); 0 when none is chosen. */
    function chosenNeedMiB() { return chosenCandidates.filter(Boolean).reduce((most, id) => Math.max(most, candidateList.find((row) => row.entry.id === id).entry.needMiB), 0); }
    /** Whether a part was set up on this PC (v0.8.19.161: out of finished; the speech AI's by its model or a candidate). */
    function partDone(kind, done) {
        if (kind === "embedding") return done.has("embedding") || done.has("sparse") || done.has("vlEmbedding"); // T162
        return kind === "llm" ? SPEECH_STEPS.some((step) => done.has(step)) : done.has(kind);
    }
    /** v0.8.18.7: a file at hand: its place (read-only) and [Browse...] (this PC's file dialog through Akane Chat's server). */
    function pathInput(kind) {
        const input = el("input"); input.type = "text"; input.readOnly = true; input.spellcheck = false;
        const browse = button("browse", "small-button");
        const box = el("div", "local-servers-path");
        box.append(input, browse);
        browse.addEventListener("click", async () => {
            const mine = session;
            browse.disabled = true;
            try {
                const answer = await request("/api/admin/local-file-pick", { method: "POST", body: JSON.stringify({ kind, initial: input.value.trim() }) });
                if (answer.path) { input.value = answer.path; update(); }
            } catch (error) { showIn(mine, error.message, true); }
            finally { update(); }
        });
        return { row: box, input, browse, get value() { return input.value; }, set value(text) { input.value = text; } };
    }
    /** [Check connection] of a section (and the same after a setup on this PC: 127.0.0.1): what answered is set in Yaori. */
    async function checkRemote(entry, host, dense = denseChoice(entry.kind, host)) {
        entry.checking = true; update();
        entry.result.hidden = false; entry.result.classList.remove("error", "success"); entry.result.textContent = w("remoteChecking");
        const lines = [];
        let ok = false;
        try {
            const answer = await request("/api/admin/local-remote", { method: "POST", body: JSON.stringify({ kind: entry.kind, host, ...dense }) });
            ok = answer.ok;
            lines.push(!answer.ok ? t("localRemote.failed", { url: answer.baseUrl, message: answer.message })
                : entry.kind === "llm" ? t("localRemote.llmOk", { url: answer.baseUrl, models: answer.models.join(", ") })
                : entry.kind === "embedding" ? t("localRemote.embeddingOk", { models: answer.models.join(", ") }) : t("localRemote.imageOk", { url: answer.baseUrl, model: answer.model }));
            if (answer.searchUrl) lines.push(t("localRemote.searchOk", { url: answer.searchUrl }));
            if (answer.linked?.length) lines.push(t("localRemote.linked", { models: answer.linked.join(", ") }));
            if (answer.ok) { onDone(); void loadCurrent(false, false); } // v0.8.19.64: what is set now, again (T311, R16: "On this PC" not: a run reads it once at its end)
        } catch (error) { lines.push(error.message); }
        finally { entry.checking = false; }
        entry.result.classList.toggle("success", ok); entry.result.classList.toggle("error", !ok);
        entry.result.textContent = lines.join("\n");
        update();
        return { ok, lines };
    }
    /** v0.8.19.64: the Brave Search key's row: configured or not, and [Settings] (the page's key dialog, the event "yaori-open-api-key"). */
    async function showBrave() {
        const mine = session;
        let status = null;
        try { status = await request("/api/admin/api-keys"); } catch { status = null; }
        if (mine !== session) return;
        if (!status?.source?.apiKeyStatus) { controls.brave.hidden = true; return; }
        const set = el("button", "small-button", t("characterEditor.modelDetails.braveKeySet")); set.type = "button";
        set.addEventListener("click", () => {
            document.getElementById("api-key-dialog")?.addEventListener("close", () => { void showBrave(); }, { once: true });
            window.dispatchEvent(new CustomEvent("yaori-open-api-key", { detail: { slot: "brave_search" } }));
        });
        const line = el("div", "local-servers-brave-row");
        line.append(el("span", "form-note", t(status.source.apiKeyStatus.brave_search ? "characterEditor.modelDetails.braveKeyConfigured" : "characterEditor.modelDetails.braveKeyNotConfigured")), set);
        controls.brave.replaceChildren(el("span", "local-servers-field-title", t("characterEditor.modelDetails.fields.braveKey")), hint(t("characterEditor.modelDetails.help.braveKey")), line);
        controls.brave.hidden = false;
    }
    /** v0.8.19.64: what IC-Source has for the local servers now (null when it cannot be read); T311: and "On this PC" read again unless `installed` is false (a removal brought it). */
    async function loadCurrent(choose, installed = true) {
        const mine = session;
        currentRead = readCurrent(); // T305 (A73-02): [Auto setup] waits for it
        const answer = await currentRead;
        if (mine !== session) return;
        current = answer;
        showCurrent(choose);
        showStatusList(); // T305
        if (installed) void controls.installed.refresh(); // "On this PC", as it is now
        if (!running && !auto && found) autoBox.start(found, current); // T305: [Set up the rest automatically] once something is set
    }
    /** What is set now (/api/admin/local-current), null when it cannot be read. */
    async function readCurrent() { try { return await request("/api/admin/local-current"); } catch { return null; } }
    /** v0.8.19.64: each part's "Current settings"; `choose`: a server PC's part chosen with its address (when nothing is chosen yet). */
    function showCurrent(choose) {
        for (const kind of ["llm", "embedding", "image"]) showPartCurrent(kind, choose);
        applyCurrentChoices();
        showCandidates(); // v0.8.19.161: the languages are known now
        update();
    }
    /** One part's "Current settings" (and its server PC chosen, see showCurrent). T54 (R24): split from showCurrent (14) */
    function showPartCurrent(kind, choose) {
        const entry = controls.parts[kind], part = current?.[kind] ?? null;
        entry.now.replaceChildren(el("span", "local-servers-field-title", t("localCurrent.title")));
        entry.now.hidden = !current;
        if (!current) return;
        if (!part) { entry.now.append(el("p", "form-note", t("localCurrent.none"))); return; }
        const urls = [...new Set(part.servers.map((server) => server.baseUrl))];
        const lines = [t("localCurrent.server", { url: urls.join(", ") })];
        if (kind === "llm" && part.searchUrl) lines.push(t("localCurrent.search", { url: part.searchUrl }));
        lines.push(t("localCurrent.models", { models: part.servers.map((server) => server.label).join(", ") })); // v0.8.19.208: an image model without its time-out (set and seen in its details, as the others')
        for (const line of lines) entry.now.append(el("p", "form-note local-servers-current-line", line));
        entry.now.append(hint(t("localCurrent.hint")));
        if (choose && !entry.thisPc.checked && !entry.remotePc.checked && part.host && !isThisPcHost(part.host)) { entry.remotePc.checked = true; entry.address.value = part.host; }
    }
    /** v0.8.19.64: this PC's choices as set now (its Web search), once what this PC has is known (v0.8.19.162: no model chosen at first). */
    function applyCurrentChoices() {
        const llm = current?.llm;
        if (!found || !llm || openedItem) return; // a part opened in its row chooses only itself
        if (llm.searchUrl) controls.search.box.checked = true; // the update() after it takes it out where SearXNG cannot run (the box is still off when the diagnosis has just come)
    }
    /** v0.8.19.201: what is said under a part's address: the speech AI's Web search (SearXNG on that PC, or elsewhere). */
    function remoteNotes(kind) { return kind === "llm" ? [el("p", "form-note", w("remoteSearchNote"))] : []; }
    /** v0.8.19.201: one line that does not break: a box with its name, then its pull-downs. */
    function line(...children) { const node = el("div", "local-servers-line"); node.append(...children); return node; }
    /** [Set up]'s checks of the image part (v0.8.19.152: out of setUp); false: said, not started. */
    function imageReady() {
        const source = controls.modelSource.value;
        if ((controls.programSource.value === "file" && !controls.program.value.trim()) || ((source === "file" || source === "url") && !controls.model.value.trim())) { alert(w("errorImageProgram")); return false; }
        if (needsLicense() && !controls.accept.box.checked) { alert(w("errorImageLicense")); return false; } // v0.8.19.199: the added models' too
        if (!imageSizeTyped()) { alert(w("errorImageSize")); return false; }
        return true;
    }
    /** v0.8.22.65: the size the fields stand for (a side alone, or both empty, takes the size in grey) has the setup's form; the setup checks it again. */
    function imageSizeTyped() { return /^\d{2,4}x\d{2,4}$/u.test(sizeUsed(controls.sizeFields)); }
    /** The `model` of the image choices: the window's path or URL (a file of the user's, or an address). */
    function imageModelChoice() { return controls.model.value.trim(); }
    function applyHints(show) { dialog.classList.toggle("hints-off", !show); if (controls.hints) controls.hints.checked = show; }
    function showMessage(text, error = false) { controls.message.textContent = text; controls.message.hidden = !text; controls.message.classList.toggle("error", error); }
    function showStatus(text, kind = "") { controls.status.textContent = text; controls.status.hidden = !text; for (const name of ["success", "warning", "error"]) controls.status.classList.toggle(name, kind === name); }

    /** v0.8.19.207: the catalogue's models that fit one of the GPUs typed (T309; until then every one), or (A74-06) of the GPUs "all" draws on (image-server-editor.js; the same in [Detailed settings]'s "Install on this PC"). */
    const fittingImageModels = () => imageCatalogForGpus(found.imageCatalog, found.gpus, controls.backend.value, controls.device.value, controls.allGpus.box.checked ? found.imageEvery : null, found.imageGpuNumbers); // A74-06: the GPUs "all" draws on; T309 (A77-04): the program's numbers as the diagnosis'
    /** The catalogue's models that fit the chosen GPU, then a URL and a file at hand. */
    function fillImageModels() {
        const before = controls.modelSource.value;
        const fits = fittingImageModels();
        controls.modelSource.replaceChildren();
        for (const entry of fits) { const option = el("option", null, entry.recommended ? `${entry.label} ${w("imageCatalogRecommended")}` : entry.label); option.value = entry.id; controls.modelSource.append(option); }
        for (const [value, key] of [["url", "imageModelUrl"], ["file", "imageModelFile"]]) { const option = el("option", null, w(key)); option.value = value; controls.modelSource.append(option); }
        const keep = [...controls.modelSource.options].some((option) => option.value === before) ? before : "";
        controls.modelSource.value = keep || (fits.find((entry) => entry.recommended) ?? fits[0])?.id || "file";
        refillImagePicks(); // v0.8.19.199
    }
    function refillImagePicks() { for (const pick of controls.extraModels) fillImagePick(pick, pick.value); }
    /** v0.8.19.201: BGE-M3 at first: chosen, dense and sparse, on a GPU where PyTorch's CUDA build runs (an NVIDIA one), else the CPU (with why). */
    function showSparse() {
        const nvidia = nvidiaGpus();
        controls.sparseDevice.replaceChildren(...sparseDevices(nvidia).map(([value, text]) => { const option = el("option", null, text); option.value = value; return option; }));
        if (openedItem) return; // a part opened in its row chooses only itself
        controls.sparse.box.checked = true; controls.sparseMode.value = "both"; controls.sparseNote.hidden = nvidia.length > 0;
    }
    function nvidiaGpus() { return found.gpus.filter((gpu) => gpu.vendor === "nvidia"); }
    /** v0.8.19.201: where BGE-M3 can run on this PC: PyTorch's first GPU, each NVIDIA GPU (CUDA's number), the CPU; the CPU alone without an NVIDIA GPU. */
    function sparseDevices(nvidia) {
        const cpu = ["cpu", w("sparseDeviceCpu")];
        return nvidia.length ? [["", w("sparseGpuAuto")], ...nvidia.map((gpu, at) => [String(at), `GPU ${gpu.index}: ${gpu.name}`]), cpu] : [cpu];
    }
    function syncSparse(ready) {
        controls.sparse.box.disabled = !ready;
        for (const control of [controls.sparseMode, controls.sparseDevice]) control.disabled = !ready || !controls.sparse.box.checked;
    }
    /** v0.8.19.201: BGE-M3's choices: the CPU, or the NVIDIA GPU chosen (CUDA's number; null: PyTorch's first). */
    function sparseChoice(here) {
        const device = controls.sparseDevice.value;
        return { enabled: here && controls.sparse.box.checked, cpu: device === "cpu", gpu: device === "" || device === "cpu" ? null : Number(device) };
    }
    /** v0.8.19.201: the details opened when the model is the user's own file or URL (its field is there). */
    function openImageFile() { if (["file", "url"].includes(controls.modelSource.value)) controls.imageMore.open = true; }
    /** The chosen model's licenses (or the note of a URL / a file), and its size. */
    function showLicense() {
        // v0.8.19.199: the licenses of every model chosen ([+] too)
        controls.license.textContent = [controls.modelSource.value, ...extraImagePicks()].map(licenseText).filter(Boolean).join("\n");
        const entry = imageEntry(controls.modelSource.value);
        if (entry?.size) { setSizeFields(controls.sizeFields, entry.size); showSizeDefault(controls.sizeFields, entry.size); } // v0.8.22.65: the model's size, in grey too
    }
    function imageEntry(id) { return found.imageCatalog.find((item) => item.id === id); }
    /** One model's licenses (or the note of a URL / a file). */
    function licenseText(source) {
        if (source === "file") return w("imageLicenseFileNote");
        if (source === "url") return w("imageLicenseUrlNote");
        return imageEntry(source).licenses.map((license) => `${license.name}: ${license.url}`).join("\n");
    }
    /** v0.8.19.199: whether a license is to be agreed to (a model of the catalogue or a URL, the first or one added). */
    function needsLicense() { return controls.modelSource.value !== "file" || extraImagePicks().length > 0; }
    /** v0.8.19.199: the image models added with [+] (the catalogue's; each once, not the first one). */
    function extraImagePicks() { return [...new Set(controls.extraModels.map((pick) => pick.value).filter((id) => id && id !== controls.modelSource.value))]; }
    /** v0.8.19.199: the image models of the setup: the first (its file, URL or the catalogue's) and the added ones. */
    function imageModelsChoice() { return [{ modelSource: controls.modelSource.value, model: imageModelChoice() }, ...extraImagePicks().map((id) => ({ modelSource: id }))]; }
    /** v0.8.19.199: one more pull-down of the catalogue's models that fit ("" first: none). */
    function addImagePick(value) {
        const pick = el("select"); pick.setAttribute("aria-label", w("imageModelSource"));
        controls.extraModels.push(pick); controls.imagePicks.append(pick);
        fillImagePick(pick, value);
        pick.addEventListener("change", () => { showLicense(); update(); });
    }
    function fillImagePick(pick, value) {
        const fits = fittingImageModels();
        pick.replaceChildren(el("option", null, w("candidatesNoneChosen")), ...fits.map((entry) => { const option = el("option", null, entry.label); option.value = entry.id; return option; }));
        pick.firstChild.value = "";
        pick.value = fits.some((entry) => entry.id === value) ? value : "";
    }
    /** v0.8.19.199: [+] when the first model is the catalogue's and every added pull-down has a model. */
    function syncImagePicks(ready) {
        for (const pick of controls.extraModels) pick.disabled = !ready;
        controls.addImageModel.disabled = !ready || !imageEntry(controls.modelSource.value) || controls.extraModels.some((pick) => !pick.value);
    }
    /** v0.8.19.199: BGE-M3's dense as chosen, when BGE-M3 of this PC is set (`dense` of /api/admin/local-remote). */
    function denseChoice(kind, host) {
        return kind === "embedding" && host === "127.0.0.1" && controls.parts.embedding.thisPc.checked && controls.sparse.box.checked ? { dense: controls.sparseMode.value === "both" } : {};
    }
    /**
     * Whether anything is chosen to be set up on this PC: a speech AI, an Embedding, the image generation, or (v0.8.19.202) the
     * Web search alone, which is sent and set up on its own ([Set up] used to stay off for it).
     */
    function somethingChosen() {
        const here = (kind) => controls.parts[kind].thisPc.checked;
        const embedding = here("embedding") && (controls.embedding.box.checked || controls.sparse.box.checked || controls.vlEmbedding.box.checked); // T162
        return speechChosen() || embedding || here("image") || (here("llm") && (controls.search.box.checked || controls.decision.box.checked)); // T131: the judge alone too
    }
    /** What can be chosen now (a control that does nothing is inactive); a section shows what its choice needs. */
    function update() {
        const ready = Boolean(found) && !running;
        syncPlaces();
        showBalancer(ready); // v0.8.19.201
        syncEmbedding(ready);
        syncInstaller(ready);
        for (const box of [controls.search.box, controls.lan.box, ...controls.llama.controls /* T304 */]) box.disabled = !ready;
        syncDecision(ready); // T131
        syncImageModel(ready);
        syncImageDevice(ready);
        syncImagePicks(ready); // v0.8.19.199: the image models' [+]
        syncImageServerButtons(ready); // v0.8.19.207
        controls.diagnose.disabled = running || diagnosing;
        if (found?.dockerTooOld) { controls.search.box.checked = false; controls.search.box.disabled = true; }
        updateCandidates(ready); // v0.8.19.161
        syncSetUpButtons(ready);
    }
    /**
     * T131: the judge of how a Character answers (a decision model on llama-server): only with a GPU; checked while the largest GPU
     * holds it beside the largest speech model chosen (on the CPU alone an answer takes seconds, too long before a reply), until it is chosen by hand.
     * The 0.9.71 audit's A71-02: with an NPU chosen as the llama.cpp build's device, it may be chosen without a GPU (its setup tries the
     * NPU); A711-01: so too with each one's build kept while the judge runs on an NPU.
     */
    function syncDecision(ready) {
        const gpus = found?.gpus ?? [];
        controls.decision.box.disabled = !ready || (!gpus.length && !judgeOnNpu());
        if (!controls.decisionByHand) controls.decision.box.checked = judgeFits(gpus, chosenNeedMiB(), found?.sizes?.decision); // T305: the rule [Auto setup] uses too
        if (controls.decision.box.disabled) controls.decision.box.checked = false;
    }
    /** T304: whether the judge is to run on an NPU: chosen as the build's device, or kept ("Keep each one's build") where it runs on one. */
    function judgeOnNpu() {
        const choice = controls.llama.choice();
        if (choice.kind === "keep") return Boolean(found?.llama?.roles?.some((item) => item.role === "decision" && item.device === "npu"));
        return choice.device === "npu";
    }
    /** Each part's place (this PC / another PC): the section of the place chosen, and the other PC's address and [Check]. */
    function syncPlaces() {
        for (const entry of Object.values(controls.parts)) {
            entry.here.hidden = !entry.thisPc.checked;
            entry.remote.hidden = !entry.remotePc.checked;
            for (const input of [entry.thisPc, entry.remotePc, entry.address]) input.disabled = running;
            entry.checkButton.disabled = running || entry.checking || !entry.address.value.trim();
        }
    }
    /** The Embedding of this PC: Qwen3-Embedding (its box and size) and BGE-M3's sparse. */
    function syncEmbedding(ready) {
        // v0.8.19.200: Qwen3-Embedding with the balancer too (set up after the speech AI's, behind the balancer); until 0.8.19.199 on another PC then
        controls.embedding.box.disabled = !ready;
        controls.embeddingSize.disabled = !ready || !controls.embedding.box.checked;
        controls.vlEmbedding.box.disabled = !ready; controls.vlEmbeddingSize.disabled = !ready || !controls.vlEmbedding.box.checked; // T162
        syncSparse(ready); // v0.8.19.201
    }
    /** Ollama's installer, needed by Qwen3-Embedding or the speech AI of this PC. */
    function syncInstaller(ready) {
        const here = (kind) => controls.parts[kind].thisPc.checked;
        const ollama = (here("embedding") && controls.embedding.box.checked) || here("llm");
        controls.installer.input.disabled = !ready || !ollama; controls.installer.browse.disabled = !ready || !ollama;
    }
    /** The image generation's program and model: where each comes from (a file, a URL, the catalogue) and the license to agree to. */
    function syncImageModel(ready) {
        for (const control of [controls.programSource, controls.modelSource, controls.backend, controls.size]) control.disabled = !ready;
        const source = controls.modelSource.value;
        controls.program.input.disabled = !ready || controls.programSource.value !== "file"; controls.program.browse.disabled = controls.program.input.disabled;
        controls.model.input.disabled = !ready || !(source === "file" || source === "url");
        controls.model.input.readOnly = source !== "url"; // a file is chosen with [Browse...]; a URL is typed
        controls.model.browse.disabled = !ready || source !== "file";
        controls.accept.box.disabled = !ready || !needsLicense(); // v0.8.19.199: the added models' too
    }
    /** The image generation's GPU: one device, or every GPU (none for the CPU). */
    function syncImageDevice(ready) {
        controls.device.disabled = !ready || controls.backend.value === "cpu";
        controls.allGpus.box.disabled = !ready || controls.backend.value === "cpu"; // v0.8.19.4
        if (controls.allGpus.box.checked && !controls.allGpus.box.disabled) controls.device.disabled = true;
    }
    /** [Set up] (when something is chosen) and [Cancel] (while a setup runs), at the top and the bottom. */
    /** T305: the title row's [Stop] and [Set up] are "Choose yourself"'s: shown while it is open. */
    /** T305: a node of a part that belongs to one of the list's parts (local-status.js), shown alone when that part is opened in its row. */
    function itemNode(node, id) { node.dataset.item = id; return node; }
    /** T305: the [Detailed settings] of the last run (setup-state.js): "used from other PCs on the LAN" and the installer, as chosen then. */
    function rememberedOptions() {
        const last = lastOptions(found);
        controls.lan.box.checked = last.lan;
        controls.installer.value = last.installer;
    }
    /** T305: the list, while no part is opened in its row (a setup of one part runs from there). */
    function showStatusList() { if (!openedItem) controls.statusList.show(found, current); }
    let openedItem = null; // T305: { id, entry, home, next, hidden, slot } of the part opened in its row
    /**
     * T305: [Add], [Change] or [Again] of a part of the list: its part of the window's choices moved into its row, with only that
     * part's lines and boxes; the other parts are not chosen (only it is set up), then [Set up this part] or [Cancel].
     */
    function openItem(id) {
        if (running) return;
        closeItem();
        const choice = openedChoice(id), entry = controls.parts[choice.part], slot = controls.statusList.slot(id);
        const before = choicesNow(); // put back by closeItem: "Choose yourself" as it was
        openedItem = { id, entry, slot, before, home: entry.box.parentNode, next: entry.box.nextSibling, hidden: hideOthers(entry, id, ["none", "failed"].includes(itemStates(found, current)?.[id])) };
        chooseOnly(choice);
        const cancel = button("statusCancelItem", "ghost-button"), go = button("statusSetUpItem", "small-button primary");
        cancel.addEventListener("click", () => { closeItem(); showStatusList(); });
        go.addEventListener("click", () => { void setUp(); });
        openedItem.go = go;
        const actions = el("div", "dialog-actions"); actions.append(cancel, go);
        slot.place.replaceChildren(entry.box, actions);
        slot.row.hidden = false;
        update();
    }
    /**
     * T305: the part opened shows only that item's lines; the other parts are not chosen; on this PC, not the part's title, what is
     * set now, nor "This PC / another PC" either (as in sample 08). `adding` ([Add], [Again]: the item is not usable): on "This
     * PC", where it is set up, though its part is set from another PC's server (the judge and the Web search in the speech AI's
     * part, the Embeddings in one part); [Change] keeps the place the part is set at. Returns the nodes hidden (shown again by closeItem).
     */
    function hideOthers(entry, id, adding) {
        for (const other of Object.values(controls.parts)) if (other !== entry) { other.thisPc.checked = false; other.remotePc.checked = false; }
        if (adding) entry.remotePc.checked = false;
        if (!entry.thisPc.checked && !entry.remotePc.checked) entry.thisPc.checked = true;
        const nodes = [...entry.box.querySelectorAll("[data-item]")].filter((node) => node.dataset.item !== id);
        if (entry.thisPc.checked) nodes.push(entry.box.querySelector(".local-servers-section-title"), entry.now, entry.thisPc.closest(".local-servers-places"));
        const hidden = nodes.filter((node) => node && !node.hidden);
        for (const node of hidden) node.hidden = true;
        return hidden;
    }
    /** T305: in the part opened, only its own box checked (the speech AI's candidates only for the speech AI). */
    function chooseOnly(choice) {
        for (const [name, checked] of Object.entries(choice.boxes)) controls[name].box.checked = checked;
        controls.decisionByHand = true;
        if (!choice.candidates) { chosenCandidates = [""]; showChosen(); }
    }
    /** T305: what "Choose yourself" has chosen now (each part's place, the boxes an item opened changes, the speech AI's candidates). */
    function choicesNow() {
        return {
            places: Object.values(controls.parts).map((part) => [part, part.thisPc.checked, part.remotePc.checked]),
            boxes: ["search", "decision", "embedding", "sparse", "vlEmbedding"].map((name) => [name, controls[name].box.checked]),
            candidates: [...chosenCandidates], byHand: controls.decisionByHand,
        };
    }
    function putBackChoices({ places, boxes, candidates, byHand }) {
        for (const [part, here, remote] of places) { part.thisPc.checked = here; part.remotePc.checked = remote; }
        for (const [name, checked] of boxes) controls[name].box.checked = checked;
        chosenCandidates = keptChoices(candidates, candidateList); /* the candidates offered may have been switched in the row */ controls.decisionByHand = byHand; showChosen();
    }
    /** T305: the part opened goes back where it was in "Choose yourself", its lines shown again. */
    function closeItem() {
        if (!openedItem) return;
        const { entry, slot, home, next, hidden, before } = openedItem;
        openedItem = null;
        home.insertBefore(entry.box, next);
        for (const node of hidden) node.hidden = false;
        putBackChoices(before);
        slot.place.replaceChildren(); slot.row.hidden = true;
        update();
    }
    /** [Open the log folder], and (T305) the one in [See why]'s row of a part whose last setup failed: the folder of the setups' logs. */
    async function openLogs() {
        const mine = session;
        try { await request("/api/admin/local-setup/open-logs", { method: "POST", body: "{}" }); } catch (error) { showIn(mine, error.message, true); }
    }
    /** [Set up] at the top with "Choose yourself" open; [Stop] then, and while a run goes on (a part's [Set up this part] runs with it closed). */
    function showTopButtons() { controls.setUp.hidden = !controls.manual.open; controls.cancel.hidden = !controls.manual.open && !running; }
    /**
     * T305: what a run says (its state, its message, its warnings) where it is seen: in "Choose yourself" while it is open, else
     * under the list (a part's [Set up this part], a change of the LAN box, a failure before a run): until then they were in
     * "Choose yourself" only, closed, and a failure's reason could not be read.
     */
    function placeSaid() { (controls.manual.open ? controls.saidInside : controls.saidOutside).prepend(controls.status, controls.message, controls.warnings); }
    function syncSetUpButtons(ready) {
        for (const node of [controls.setUp, controls.setUp2, openedItem?.go].filter(Boolean)) node.disabled = !ready || !somethingChosen(); // T305: and [Set up this part]
        for (const node of [controls.cancel, controls.cancel2]) node.disabled = !running;
        showTopButtons();
    }
    /** T162 (out of showFound, R24): the Embedding models' sizes offered first (Qwen3-VL-Embedding's box starts unchecked: chosen when wanted). */
    function showEmbeddingSizes(advice) {
        const sizes = embeddingSizesOf(advice); // T305: the sizes [Auto setup] takes too
        controls.embeddingSize.value = sizes.embedding; controls.vlEmbeddingSize.value = sizes.vl;
    }
    /** What this PC has, and the window's starting point for it. */
    function showFound() {
        controls.found.replaceChildren(...found.summary.map((line) => el("p", "form-note", line)));
        controls.llama.show(found); // T304
        const advice = found.recommended;
        showEmbeddingSizes(advice); // T162: with Qwen3-VL-Embedding's
        // v0.8.19.199: BGE-M3 starts with sparse and dense (the CPU's sparse only where PyTorch's GPU build, CUDA's, cannot run)
        showSparse(); // v0.8.19.201
        if (!openedItem) controls.embedding.box.checked = true; // a part opened in its row chooses only itself; v0.8.18.7: Embedding on this PC starts with both (each can be unchecked)
        controls.gpus.replaceChildren();
        controls.gpuBoxes = found.gpus.map((gpu) => {
            const label = el("label", "checkbox-label"); const box = el("input"); box.type = "checkbox"; box.value = String(gpu.index); box.checked = true; // v0.8.19.201: every GPU unless one is taken out (for another program, say)
            label.append(box, el("span", "", `${gpu.index}: ${gpu.name}`)); controls.gpus.append(label); return box;
        });
        rememberedOptions(); // T305: the [Detailed settings] of the last run, else the installer found
        if (found.imageProgram) controls.program.value = found.imageProgram;
        controls.programSource.value = found.imageProgram ? "file" : "download";
        controls.backend.replaceChildren(...found.imageBackends.map((name) => { const option = el("option", null, name); option.value = name; return option; }));
        if ([...controls.backend.options].some((option) => option.value === advice.imageBackend)) controls.backend.value = advice.imageBackend;
        controls.device.value = String(advice.imageDevice);
        // v0.8.19.4 (the report's fix 7): what the image server of this PC holds; its GPUs as they are (several: every GPU)
        showImageServer(); // v0.8.19.207: with [Remove] and [Draw a test picture]
        if (found.imageServer) controls.allGpus.box.checked = found.imageServer.devices.length > 1;
        fillImageModels(); openImageFile();
        controls.gpusFound.textContent = imageGpusText(); // v0.8.19.199: with the diagnosis
        setSizeFields(controls.sizeFields, advice.imageSize); showSizeDefault(controls.sizeFields, advice.imageSize); // v0.8.22.65
        showLicense();
        applyCurrentChoices(); // v0.8.19.64
        showCandidates(); // v0.8.19.161: the candidates and this PC's memory are known now
        update();
    }

    /**
     * v0.8.19.199 (looking at this PC took minutes at each opening, said only by a grey line): the diagnosis of this PC: kept
     * by ui-backend.js (made at the first opening, read later); `refresh` ([Diagnose this PC again], and after a setup) makes it again.
     * Meanwhile a blinking red line says it may take minutes, and the button says so.
     */
    let diagnosing = false, diagnosed = null; // `diagnosed`: the diagnosis running or made last, as what it answers (null, or why it failed)
    function diagnose(refresh) { diagnosed = diagnosisMade(refresh); return diagnosed; }
    async function diagnosisMade(refresh) {
        const mine = session;
        diagnosing = true; controls.diagnose.textContent = w("diagnosing");
        controls.found.replaceChildren(el("p", "local-servers-diagnosing", w("diagnosingNote"))); update();
        try { const detected = await request(`/api/admin/local-setup/detect${refresh ? "?refresh=1" : ""}`); if (mine !== session) return; found = detected; showFound(); showStatusList(); if (!running && !auto) autoBox.start(found, current); return null; }
        catch (error) { if (mine !== session) return null; controls.found.replaceChildren(el("p", "form-note error", error.message)); return error.message; }
        finally { diagnosing = false; controls.diagnose.textContent = w("rediagnose"); update(); }
    }
    /**
     * v0.8.19.207 (what only the commands of servers/local/command-line did; the commands are gone): the image server of this
     * PC, a line for each model it holds with [Remove] (the model out of the server, with its files no other model uses) and a line for each GPU it uses
     * with [Draw a test picture] (a small test picture on that GPU, so the GPU that works can be seen in the Task Manager), and under them
     * what the action said. Until 0.8.19.206 one line named the models and the GPUs.
     */
    let imageServerBusy = false, imageServerSaid = null;
    /** v0.8.19.208: a model's line: its id, its size, and where it came from when the image server says so. */
    const imageModelText = (model) => `${model.name} (${model.size})${model.source ? ` — ${model.source}` : ""}`;
    function showImageServer() {
        const server = found?.imageServer;
        const nodes = [el("p", "form-note", w("imageServerNote"))];
        controls.imageServerButtons = [];
        const item = (text, key, title, run) => {
            const act = button(key, "small-button"); act.title = title; act.addEventListener("click", run);
            controls.imageServerButtons.push({ act, never: Boolean(title) });
            return line(el("span", "local-servers-image-server-item", text), act);
        };
        if (server) {
            nodes.push(el("span", "local-servers-field-title", w("imageServerModels")));
            for (const model of server.models) nodes.push(item(imageModelText(model), "imageServerRemove", "", () => imageServerAction("remove", model.name, w("imageServerRemoveConfirm", { model: model.name }))));
            nodes.push(el("span", "local-servers-field-title", w("imageServerGpus")));
            for (const device of server.devices) nodes.push(item(`${device.name} ${device.gpu ?? ""}`.trim(), "imageServerTry", "", () => imageServerAction("try", device.name, "")));
            controls.imageServerResult = el("pre", "local-servers-log local-servers-image-server-result"); controls.imageServerResult.hidden = true;
            nodes.push(controls.imageServerResult);
        }
        controls.imageServer.replaceChildren(...nodes);
        showImageServerSaid();
    }
    /** [Remove] and [Draw a test picture] rest while this PC is looked at, a setup runs or one of them runs; the last model's [Remove] always. */
    function syncImageServerButtons(ready) {
        for (const { act, never } of controls.imageServerButtons ?? []) act.disabled = !ready || imageServerBusy || never;
    }
    /** What the last action on the image server said (kept across a new diagnosis, which draws the lines again). */
    function showImageServerSaid() {
        const box = controls.imageServerResult;
        if (!box) return;
        box.hidden = !imageServerSaid;
        box.textContent = imageServerSaid ? imageServerSaid.text : "";
        box.classList.toggle("error", Boolean(imageServerSaid && imageServerSaid.error));
    }
    /** [Remove] / [Draw a test picture]: asked first when `question` is given; the buttons rest while it runs; afterwards this PC is diagnosed again. */
    async function imageServerAction(action, value, question) {
        if (imageServerBusy || running || (question && !confirm(question))) return;
        const mine = session;
        let said = null;
        imageServerBusy = true; imageServerSaid = { text: w("imageServerWorking"), error: false };
        showImageServerSaid(); update();
        try {
            const answer = await request("/api/admin/local-setup/image-server", { method: "POST", body: JSON.stringify({ action, value }) });
            said = { text: (answer.lines ?? []).join("\n"), error: !answer.ok };
        } catch (error) { said = { text: error.message, error: true }; }
        finally { imageServerBusy = false; }
        if (mine === session) imageServerSaid = said; // nothing is said in a window opened again: its buttons can be pressed again, and what was removed is gone from it too
        showImageServerSaid(); update();
        if (action === "remove" && !said.error) void diagnose(true); // what the server holds changed
    }
    /** v0.8.19.199: the GPUs the image server's program sees (the diagnosis), or how to know them. */
    function imageGpusText() {
        const gpus = found?.imageGpus ?? [];
        if (gpus.length) return w("imageGpusFound", { list: gpus.map((item) => [item.name, item.description].filter(Boolean).join(" ")).join(", ") });
        const pc = found.gpus; // without the program yet: the GPUs the diagnosis found
        return pc.length ? w("imagePcGpus", { list: pc.map((gpu) => `${gpu.index}: ${gpu.name}`).join(", ") }) : w("imageDiagnoseHint");
    }

    async function open() {
        const mine = ++session;
        running = false; runId = ""; from = 0; found = null; current = null; currentRead = null; autoSource = ""; auto = null; lanRun = null; laterRuns = null; // no run goes on (close stopped it)
        chosenCandidates = [""]; allCandidates = false; candidateList = []; controls.decisionByHand = false; imageServerSaid = null; // nothing chosen in the window before is left in this one
        try { words = await request("/api/admin/local-setup/strings"); }
        catch (error) { words = {}; body.replaceChildren(el("p", "form-note error", error.message)); const close = button("close", "ghost-button"); close.textContent = t("common.close"); close.addEventListener("click", () => dialog.close()); body.append(close); dialog.showModal(); return; }
        build();
        void showHints.get().then(applyHints).catch(() => undefined);
        dialog.showModal();
        void loadCurrent(true); // v0.8.19.64: what is set now
        void showBrave(); // v0.8.19.64: the Brave Search key
        if (mine === session) await diagnose(false); // v0.8.19.199: the kept diagnosis (the first opening makes it)
    }

    /**
     * T305 [Auto setup]: what it sets up (autoChoices: what is set now is kept), and, when there is something, its plan asked of the
     * window's terms (the licenses and terms of each thing, the disks' room, the plan's id): listed with one [Agree]. From the press
     * on, a window over this one says what is going on (autoBox.checking); left meanwhile (`planning`), what comes is not shown.
     */
    let planning = 0;
    async function autoPlan(without = [], source = autoSource) { // T329: `without`, the steps of the places not reached, left out ([Auto setup with what can be reached]); `source`, the address of another source of the AI model files
        autoSource = source; // kept while the window is open: [Try again] after a run plans with it
        if (running) return;
        const mine = session, asked = ++planning, left = () => mine !== session || asked !== planning;
        auto = null;
        autoBox.checking();
        const why = await autoDiagnosed();
        if (left()) return;
        if (!found) { autoBox.done({ title: w("failedTitle"), lines: [why], ok: false }); return; }
        // A73-02: only on what is set now, read (a failed reading is read again once; still none: nothing is planned, [Try again])
        const now = (await currentRead) ?? await (currentRead = readCurrent());
        if (left()) return;
        current = now;
        const chosen = autoChosen();
        if (!chosen) return;
        const planned = await autoTerms(withSource(without.length ? withoutSteps(chosen, without) : chosen, source));
        if (!left()) autoPlanned(chosen, planned, without, source);
    }
    /** [Auto setup] pressed before this PC was looked at: its diagnosis waited for, made again when it failed; why there is none (null: there is one). */
    async function autoDiagnosed() {
        if (found) return null;
        return diagnosing ? diagnosed : diagnose(false);
    }
    /** The window of [Auto setup] left before its run: what was planned or agreed to is dropped, the start as it is now. */
    function autoLeft() {
        planning += 1;
        auto = null;
        autoBox.start(found, current);
    }
    /** What [Auto setup] sets up on what is set now (autoChoices); null once the box has said why nothing is planned (not read, nothing left, a PC that cannot). */
    function autoChosen() {
        const chosen = autoChoices(found, current);
        if (chosen.unknown) { autoBox.done({ title: w("failedTitle"), lines: [w("autoCurrentUnknown", { again: w("autoAgain") })], ok: false }); return null; }
        if (chosen.nothing) { autoBox.nothing(); return null; }
        if (chosen.cannot) { autoBox.cannot(found); return null; }
        return chosen;
    }
    /** The box once the terms of `chosen` were asked (`planned`): the places not reached now (T329), the reason of a plan that cannot be made, or the things to agree to. */
    function autoPlanned(chosen, planned, without, source) {
        if (planned.unreached) { autoBox.unreached({ ...planned.unreached, only: onlyReached(planned, without, source), source }); return; }
        if (planned.error) autoSource = ""; // an address that is none is not asked again by [Try again]
        if (planned.error) { autoBox.done({ title: w("failedTitle"), lines: [planned.error.message], ok: false }); return; }
        auto = { ...chosen, ...planned.asked, plan: planned.answer.plan, steps: planned.answer.steps, ended: [], failed: [], runId: "" };
        autoBox.agree({ ...planned.answer, parts: planned.asked.parts, found, lan: planned.asked.choices.lan });
    }
    /** T329: the plan again without the steps of the places not reached now (and those left out before); null when nothing would be left to set up. */
    function onlyReached({ asked, unreached }, without, source) {
        const off = [...new Set([...without, ...unreached.reach.filter((place) => place.unusable).flatMap((place) => place.steps)])];
        return withoutSteps(asked, off).parts.length ? () => autoPlan(off, source) : null;
    }
    /**
     * T309: the terms of [Auto setup]'s choices, and when they do not fit on the GPUs with what is set up already, of the lighter
     * choices in turn (auto-setup.js lighterOf): { asked, answer } of the first one planned, or { error } (the first one's reason).
     */
    async function autoTerms(chosen) {
        let first = null, reached = false; // T329: the places are asked once for the press (R16): a lighter choice takes from the same places
        for (const asked of [chosen, ...chosen.lighter]) {
            try {
                const answer = await request("/api/admin/local-setup/terms", { method: "POST", body: JSON.stringify({ choices: asked.choices, room: true, ...(reached ? { reached: true } : {}) }) });
                if (typeof answer.plan === "string") return { asked, answer };
                if (answer.reach) return { asked, unreached: answer }; // T329: a place that cannot be used now
                first ??= new Error(answer.error || w("failedTitle"));
                reached ||= answer.reached === true; // refused after its places were asked
            } catch (error) { first ??= error; }
        }
        return { error: first };
    }
    /** T305: the plan agreed to ([Agree]) run as the window runs its own; its progress and end are shown in the box. */
    async function autoStart() {
        if (running || !auto || auto.starting) return; // pressed again while it reads the settings again: once
        const mine = session, asked = auto;
        asked.starting = true;
        autoBox.starting(false); // at once: agreed to, and read again whether it is still so
        const same = await setUnchanged(asked.set).finally(() => { asked.starting = false; });
        if (mine !== session || running || auto !== asked) return; // the window closed or opened again meanwhile: nothing sent
        if (!same) { await autoPlan(); return; } // A73-02: set otherwise since the plan (or not read again): planned again
        controls.log.textContent = ""; showMessage("");
        autoBox.starting(true);
        try { if (!await runBegun(mine, { choices: auto.choices, agreed: auto.plan })) return; }
        catch (error) { autoBox.done({ title: w("failedTitle"), lines: [error.message], ok: false }); return; }
        auto.runId = runId; auto.ended = []; auto.failed = []; running = true; from = 0; update();
        autoBox.running({ found, steps: auto.steps, ended: auto.ended, progress: "" }); // the window over the box closes: nothing is asked any more
        await followRun(mine);
    }
    /** A73-02: whether each role is set as it was when the plan was made (what is set now and the diagnosis read again). */
    async function setUnchanged(planned) {
        const mine = session;
        currentRead = readCurrent();
        const [now, detected] = await Promise.all([currentRead, request("/api/admin/local-setup/detect").catch(() => null)]);
        if (!detected) return false; // the diagnosis not read again: planned again, never run on the old one
        if (mine !== session) return false; // the window closed meanwhile: one opened again waits for its own
        found = detected;
        current = now;
        const set = setNow(found, current);
        return Boolean(set) && JSON.stringify(set) === JSON.stringify(planned);
    }
    /**
     * T305: the end of a run of [Auto setup] in the box: what the window said (`said`) with the llama.cpp build the servers run (the
     * diagnosis after the run), or that it was stopped or did not start ([Try again] goes on from where it stopped).
     */
    async function autoEnded(state, said) {
        if (said) {
            const { diagnosed, ...rest } = said, ran = auto;
            await diagnosed;
            if (auto !== ran) return; // the window closed meanwhile, or [Auto setup] begun again
            autoBox.done({ ...rest, parts: ran.parts, planned: ran.steps, failed: ran.failed, builds: buildsOf(found?.llama?.roles, found?.llama?.anyGpu) });
        }
        else if (state.cancelled) autoBox.done({ title: w("cancelledTitle"), lines: [w("cancelledMessage")], ok: false });
        else autoBox.done({ title: w("failedTitle"), lines: [state.error || `exit code ${state.exitCode}`], ok: false });
    }

    /** [Set up]: the window's checks, its question, then the run. v0.8.22.65 (R24: worked on, at 19; split by role): the choices (setupChoices) and the following of the run (followRun). */
    async function setUp() {
        if (asking?.session === session) return; // pressed again before its question: asked and started once
        const press = asking = { session };
        try { await setUpChosen(); } finally { if (asking === press) asking = null; }
    }
    let asking = null; // the press of [Set up] whose run has not started yet, with the session of its window
    async function setUpChosen() {
        const mine = session, here = (kind) => controls.parts[kind].thisPc.checked;
        if (here("image") && !imageReady()) return; // v0.8.19.152: imageReady
        const now = (await currentRead) ?? await (currentRead = readCurrent());
        if (mine !== session) return; // the window closed meanwhile: nothing asked
        current = now; // T309 (R10): what is set up is counted on the GPUs; not read: nothing is set up
        if (!current) { showMessage(w("autoCurrentUnknown", { again: w("setUp") }), true); return; }
        const choices = setupChoices(here);
        const agreed = await agreedTo(choices); // v0.8.22.96 (T77); T104: the plan agreed to, the run's `agreed`
        if (!agreed) return;
        await startRun(choices, agreed, w("running"));
    }
    /** The parts a run's end sets in Yaori at once: none after the run that sets this PC's parts up again with the LAN box (A77-02). */
    const registeredNow = () => (lanRun ? [] : ["llm", "embedding", "image"]);
    let lanRun = null; // T305: { parts, left } of the run that sets the usable parts up again with "Used from other PCs on the LAN"
    /**
     * T305 (sample 07: a change of "Used from other PCs on the LAN" is applied to what is usable): the usable parts set up again
     * with it, each with the choices it was set up with (local-status.js lanChoices): their servers are stopped, then started
     * again (tens of seconds; nothing is fetched again). Not agreed to: the box goes back. Not while a run or a part's row is open
     * (it is then a choice of that setup).
     */
    async function applyLan() {
        if (running || openedItem || !found) return;
        const plan = lanChoices(found, current, controls.lan.box.checked);
        if (!plan) return;
        const left = lanNotes(plan);
        if (!plan.choices) { showMessage(left); return; }
        const box = controls.lan.box, agreed = await agreedTo(plan.choices);
        if (!agreed) { box.checked = !box.checked; return; } // the box of this window, not of one opened meanwhile
        lanRun = { parts: itemNames(w, plan.ids), left };
        await startRun(plan.choices, agreed, w("lanApplying", { parts: lanRun.parts }));
    }
    /** What the window says of the parts a change of the LAN box does not set up again: kept choices missing (lanLeft), only models no longer offered (A78-01: lanRetired). */
    function lanNotes(plan) {
        const notes = [["lanLeft", plan.left], ["lanRetired", plan.retired]].filter(([, ids]) => ids.length);
        return notes.map(([key, ids]) => w(key, { parts: itemNames(w, ids) })).join("\n");
    }
    /** The run of `choices` (agreed to: `agreed`) started and followed, `status` said while it runs. */
    /**
     * T311 ([Update] of the window's updates, local-updates.js): the parts of `rows` set up again with the choices each was set up
     * with (local-status.js updateChoices; what they install agreed to first; two models of one part in two runs, one after
     * another), then each run followed as every run: their `updated` (what works now, what went back), or null when none started.
     */
    async function runUpdate(rows) {
        if (running || openedItem || !found) return null;
        const updated = [], batches = updateBatches(rows); // two models of one part: one run each (local-status.js updateBatches)
        const later = laterRuns = batches.length > 1 ? { steps: [], kinds: [], more: true, from: windowNow() } : null;
        for (const [at, batch] of batches.entries()) {
            if (laterRuns) laterRuns.more = at < batches.length - 1; // the last run's end sets in Yaori and diagnoses for all of them
            const plan = updateChoices(found, batch);
            if (!plan.choices) { showMessage(w("updatesNoChoices", { names: itemNames(w, plan.missing) }), true); break; }
            const agreed = await agreedTo(plan.choices);
            if (!agreed) break;
            const said = await startRun(plan.choices, agreed, w("updatesRunning", { names: batch.map((row) => (row.nameKey ? w(row.nameKey) : row.name)).join(", ") }));
            if (!said?.updated) break;
            updated.push(...said.updated);
        }
        await settledLaterRuns(later);
        return updated.length ? updated : null;
    }
    /**
     * T311 (R16): the runs of one [Update] (runUpdate) before its last: what they set up is set in Yaori and this PC diagnosed once,
     * after the last (not after each). null: no [Update] of several runs.
     */
    let laterRuns = null;
    /** What a run's end sets in Yaori (setHere of `steps`): its lines and whether this PC is diagnosed now; nothing yet for a run of an [Update] before its last. */
    async function settledHere(steps, kinds) {
        if (laterRuns && laterRuns.more) { laterRuns.steps.push(...steps); laterRuns.kinds.push(...kinds); return { lines: [], diagnose: false }; }
        const all = laterRuns ? { steps: [...laterRuns.steps.splice(0), ...steps] /* taken: nothing left for settledLaterRuns */, kinds: [...new Set([...laterRuns.kinds, ...kinds])] } : { steps, kinds };
        laterRuns = null;
        return { lines: await setHere(all.steps, all.kinds), diagnose: true };
    }
    /** A message of this window while it is the same one (`mine`): one opened again meanwhile does not say what the one before did. */
    function showIn(mine, text, error = false) {
        if (mine === session) showMessage(text, error);
    }
    /** An [Update] that stopped before its last run: what its runs set up, set in Yaori and diagnosed now (settledHere). */
    async function settledLaterRuns(later) {
        if (laterRuns === later) laterRuns = null; // not those of an [Update] of the window opened again
        if (!later?.steps.length) return;
        const lines = await setHere(later.steps, [...new Set(later.kinds)], later.from);
        if (lines.length) showIn(later.from.session, [controls.message.textContent, ...lines].filter(Boolean).join("\n"));
        void diagnose(true);
    }
    /** A run asked for (`asked`: its choices, the plan agreed to): whether it goes on in this window (`mine`); closed before the answer, the run is stopped, as closing stops every run, and nothing is said. */
    async function runBegun(mine, asked) {
        let id;
        try { ({ id } = await request("/api/admin/local-setup/run", { method: "POST", body: JSON.stringify(asked) })); }
        catch (error) { if (mine !== session) return false; throw error; }
        if (mine === session) { runId = id; return true; }
        await request("/api/admin/local-setup/cancel", { method: "POST", body: JSON.stringify({ id }) }).catch(() => undefined);
        return false;
    }
    /** The run of `choices` (agreed to: `agreed`) started and followed, `status` said while it runs; what its end said (followRun). */
    async function startRun(choices, agreed, status) {
        const mine = session;
        controls.log.textContent = "";
        controls.warnings.textContent = ""; controls.warnings.hidden = true;
        showStatus(status); showMessage("");
        try { if (!await runBegun(mine, { choices, agreed })) return; }
        catch (error) { lanRun = null; showStatus(w("failedTitle"), "error"); showMessage(error.message, true); return; }
        running = true; from = 0; asking = null; update();
        return followRun(mine);
    }
    /**
     * v0.8.22.96 (T77: the terms of what a setup installs, agreed to before it starts, were lost with the old windows in 0.8.19.204):
     * the question before [Set up] with what the choices install, each under its license or terms and where to read them
     * (T195: image-server-editor.js agreedToTerms, the same question as "Install on this PC"). Nothing is started when it is not
     * answered yes, or when the list cannot be had. T104: the plan agreed to (agreedToTerms), else null.
     */
    async function agreedTo(choices) {
        const mine = session;
        const whileOpen = async (...asked) => { const answer = await request(...asked); if (mine !== session) throw new Error("The window was closed."); return answer; }; // closed meanwhile: no question over another window
        try { return await agreedToTerms(whileOpen, "/api/admin/local-setup", choices); }
        catch (error) { if (mine !== session) return null; showStatus(w("failedTitle"), "error"); showMessage(error.message, true); return null; }
    }
    /** The window's choices for the setup (`here`: whether a part is set up on this PC). */
    function setupChoices(here) {
        const choices = {
            // v0.8.18.7: only the parts chosen as "This PC"
            embedding: { enabled: here("embedding") && controls.embedding.box.checked, size: controls.embeddingSize.value },
            sparse: sparseChoice(here("embedding")), // v0.8.19.201
            vlEmbedding: { enabled: here("embedding") && controls.vlEmbedding.box.checked, size: controls.vlEmbeddingSize.value }, // T162
            llm: balancedChoice(), // v0.8.19.162: a shipped model alone on every GPU; else the candidates' steps
            catalog: candidatesChoice(), // v0.8.19.161: the candidates chosen
            image: { enabled: here("image"), models: imageModelsChoice() /* v0.8.19.199 */, programSource: controls.programSource.value, sd: controls.program.value.trim(), modelSource: controls.modelSource.value, model: imageModelChoice(), acceptLicense: controls.accept.box.checked, backend: controls.backend.value, device: controls.device.value.trim() || "0" /* v0.8.19.207: one number or several ("0,2") */, size: sizeUsed(controls.sizeFields) /* v0.8.22.65: both empty: the size in grey */ },
            search: { enabled: here("llm") && controls.search.box.checked },
            decision: { enabled: here("llm") && controls.decision.box.checked }, // T131
            llama: controls.llama.choice(), // T304: the llama.cpp build of the llama-server setups
            lan: controls.lan.box.checked,
            keepLoaded: KEEP_LOADED,
            installer: controls.installer.input.value.trim(),
            kept: keptOf(found, current), // T309: the local AI set up already on this PC, counted on the GPUs before the parts chosen
        };
        if (controls.allGpus.box.checked && !controls.allGpus.box.disabled) choices.image.device = "all"; // v0.8.19.4: every GPU the program sees
        return choices;
    }
    /** The run followed until it ends (its log, its warnings, its progress), while this window's session is the same (`mine`): what its end said (null: the window went on). */
    async function followRun(mine) {
        while (mine === session) {
            let state;
            try { state = await request(`/api/admin/local-setup/status?id=${encodeURIComponent(runId)}&from=${from}`); }
            catch (error) { if (mine !== session) return null; showMessage(error.message, true); await new Promise((resolve) => setTimeout(resolve, POLL_MS * 3)); continue; }
            if (mine !== session) return;
            if (state.lines.length) { controls.log.textContent += `${state.lines.join("\n")}\n`; controls.log.scrollTop = controls.log.scrollHeight; noteWarnings(state.lines); }
            from = state.next;
            if (state.running && state.cancelled) state.progress = w("cancelledTitle"); // stopped: the run ends once an update's files are put back (local-setup.ts)
            if (auto?.runId === runId) autoFollow(state); // T305
            if (state.running) { showMessage(state.progress ?? ""); await new Promise((resolve) => setTimeout(resolve, POLL_MS)); continue; }
            if (state.lines.length) continue; // the rest of the log first
            return runEnded(mine, state);
        }
        return null;
    }
    /** The end of a run (`state`: its last answer), of the window `mine`: its result said and set (finished), the part opened put back; what its end said. */
    async function runEnded(mine, state) {
        running = false;
        const said = await finished(state, registeredNow()); // with the choices of the run (a part opened in its row: its own)
        if (mine !== session) return said; // the window closed meanwhile: one opened again keeps its own list and the part open in it
        closeItem(); showStatusList(); // T305: then the part opened goes back, and the list shows its state again
        if (auto?.runId === runId) void autoEnded(state, said); // T305
        if (lanRun) lanEnded(said);
        update();
        return said;
    }
    /** T305: the end of the run that set the usable parts up again with the LAN box: said so when it ended well (its failure as any run's). */
    function lanEnded(said) {
        const { parts, left } = lanRun;
        lanRun = null;
        if (!said?.ok) return;
        showStatus(w("lanApplied", { parts }), "success");
        showMessage([...said.lines, left].filter(Boolean).join("\n"));
    }
    /** T305: a state of the run of [Auto setup]: the steps that ended, the llama.cpp builds that did not work, and the box while it runs. */
    function autoFollow(state) {
        for (const line of state.lines) { const end = /^===== exit code (-?\d+)$/u.exec(line); if (end) auto.ended.push(Number(end[1])); }
        auto.failed.push(...failedBuilds(state.lines));
        if (state.running) autoBox.running({ found, steps: auto.steps, ended: auto.ended, progress: state.progress ?? "" });
    }
    /** v0.8.19.195: the log's warnings ("WARNING: ..."; a disk nearly full) shown above the log while it runs. */
    function noteWarnings(lines) {
        const found = lines.filter((line) => line.startsWith("WARNING: ")).map((line) => line.slice("WARNING: ".length));
        if (!found.length) return;
        controls.warnings.textContent = [controls.warnings.textContent, ...found].filter(Boolean).join("\n");
        controls.warnings.hidden = false;
    }
    /** The window as it is now, for what goes on when it may have been closed and opened again: its session, its parts, and BGE-M3's dense as chosen in it. */
    const windowNow = () => ({ session, parts: controls.parts, dense: { embedding: denseChoice("embedding", "127.0.0.1") } });
    /** v0.8.18.7: what was set up on this PC is set in Yaori at once, as a server PC's is (its address: this PC), of the parts `kinds` in the window the run was of (windowNow); the lines it says. */
    async function setHere(steps, kinds, { parts, dense } = windowNow()) {
        const done = new Set(steps.filter((step) => step.ok).map((step) => step.id));
        const lines = [];
        for (const kind of kinds) {
            if (!partDone(kind, done)) continue; // v0.8.19.161: out of finished, with the candidates
            lines.push(...(await checkRemote(parts[kind], "127.0.0.1", dense[kind])).lines);
        }
        return lines;
    }
    /** T311 (R16): "On this PC" read once at the end of every run (what it installed, or left); an update's run brings it (not read again). */
    function installedAfter(result) {
        if (result && result.list) controls.installed.show(result.list); else void controls.installed.refresh();
    }
    /**
     * The result shown; and a local LLM's URL saved for its model (as the panel of v0.8.18.0 did). `kinds`: the parts set in Yaori
     * at once; none after the run that set this PC's parts up again with the LAN box (T305, A77-02: a part used from another PC's
     * server keeps its URL, this PC's parts keep theirs: 127.0.0.1).
     */
    async function finished(state, kinds) {
        installedAfter(state.result);
        if (state.cancelled) { showStatus(w("cancelledTitle"), "warning"); showMessage([w("cancelledMessage"), w("logFileLabel", { logFile: state.result?.logFile ?? "" })].join("\n")); return; }
        const result = state.result;
        if (!result) { showStatus(w("failedTitle"), "error"); showMessage(state.error || `exit code ${state.exitCode}`, true); return; }
        showStatus(result.title, result.ok ? "success" : result.again ? "warning" : "error");
        const lines = [result.message, ...(result.logFile ? [w("logFileLabel", { logFile: result.logFile })] : [])];
        const steps = result.steps ?? [];
        const mine = session;
        const here = await settledHere(steps, kinds);
        lines.push(...here.lines);
        showIn(mine, lines.join("\n"), !result.ok && !result.again);
        onDone();
        const diagnosed = here.diagnose ? diagnose(true) : null; // v0.8.19.199: what this PC has changed (Ollama, the image server)
        return { title: result.title, lines, ok: result.ok, steps, diagnosed, updated: result.updated ?? null }; // T305: what [Auto setup]'s box says too (after the diagnosis: the build); T311: an update's `updated`
    }
    /** [Stop]: asked first; the run and every process it started stop (a .part stays for the next run). */
    async function stop(ask) {
        if (!running) return; // the box of [Auto setup] has its [Stop] until this PC was looked at again after the run
        if (ask && !confirm(w("cancelConfirm"))) return;
        const mine = session;
        try { await request("/api/admin/local-setup/cancel", { method: "POST", body: JSON.stringify({ id: runId }) }); } catch (error) { showIn(mine, error.message, true); }
    }
    /** T317: the stop is asked for and the window closes without waiting for its answer (a setup's server that does not answer kept it open). */
    async function close() {
        if (running) { if (!confirm(w("closeWhileRunning"))) return; void stop(false); }
        session++; running = false;
        closeItem(); // T305: a part opened in its row goes back, so the window opens with its list again
        dialog.close();
    }
    dialog.addEventListener("cancel", (event) => { event.preventDefault(); void close(); });
    dialog.addEventListener("close", () => { window.dispatchEvent(new CustomEvent(LOCAL_SERVERS_CLOSED)); }); // T320: a [Detailed settings] under it reads what was set
    return { open };
}
