// T304 (llama.cpp of every kind it publishes; NPUs too): the row "llama.cpp build" of the window "Add local AI models", under
// "This PC". The llama-server setups (the speech AI on one GPU, the Embedding of pictures, the judge) take the build chosen here
// (ui-backend.js llamaArgs). The kinds this PC may choose and the build each of its servers runs now come with the diagnosis
// (detect's `llama`: ui-backend.js llamaBuilds); "Automatic" is chosen by the setup from this PC's GPUs (llama-cpp-release.js
// autoKinds, then the build for any maker's GPU). Each setup falls back on its own, so its build is shown on a line of its own; when
// they run different builds, "Keep each one's build" is chosen (none is taken for the others: the 0.9.71 audit's A71-01). A kind
// with devices (OpenVINO: NPU, GPU, CPU) gets a second pull-down. Every text is set as text, never HTML.

/** The kinds' names as llama.cpp's releases call them (product names: the same in every language). */
const KIND_NAMES = Object.freeze({ "vulkan": "Vulkan", "metal": "Metal", "cuda-13": "CUDA 13 (NVIDIA)", "cuda-12": "CUDA 12 (NVIDIA)", rocm: "ROCm (AMD)", sycl: "SYCL (Intel)", "sycl-fp32": "SYCL FP32 (Intel)", openvino: "OpenVINO (Intel)", opencl: "OpenCL", snapdragon: "Snapdragon (Qualcomm)" });
/** A kind's name for the pull-down (its id when it has none here). */
export function kindName(id) { return KIND_NAMES[id] ?? id; }
/** A device's name (npu, gpu, cpu) as it is written everywhere. */
export function deviceName(id) { return String(id ?? "").toUpperCase(); }

/**
 * The row: { box, show(found), choice(), controls }. `tools`: the window's el, select, field, hint and its words (w). `controls`: the
 * pull-downs (the window disables them while a setup runs).
 */
export function llamaBuildRow({ el, select, field, hint, w }) {
    const kind = select([]), device = select([]);
    kind.setAttribute("aria-label", w("llamaBuild")); device.setAttribute("aria-label", w("llamaDevice"));
    const now = el("div", "form-note local-servers-llama-now");
    const none = el("p", "form-note", w("llamaNoBuild"));
    const row = el("div", "local-servers-line"); row.append(kind, device);
    const box = field("llamaBuild", row);
    box.append(now, none, hint(w("llamaHint")));
    box.hidden = true;
    let devices = {};
    kind.addEventListener("change", () => showDevices(null));
    /** The second pull-down: the chosen kind's devices (hidden when it has none), `chosen` selected when it is one of them. */
    function showDevices(chosen) {
        const list = devices[kind.value] ?? [];
        device.replaceChildren(...list.map((id) => { const option = el("option", null, deviceName(id)); option.value = id; return option; }));
        if (list.includes(chosen)) device.value = chosen;
        device.hidden = list.length === 0;
    }
    /** The diagnosis' kinds and the build each server runs now (selected when they all run the same one). */
    function show(found) {
        const llama = found?.llama ?? null;
        box.hidden = !llama;
        if (!llama) return;
        none.hidden = llama.system; row.hidden = !llama.system;
        devices = Object.fromEntries(llama.kinds.map((item) => [item.id, item.devices]));
        const roles = (llama.roles ?? []).filter((item) => item.kind === "auto" || item.kind in devices);
        const same = roles.every((item) => item.kind === roles[0].kind && item.device === roles[0].device);
        const options = [...(same ? [] : [["keep", w("llamaKeep")]]), ["auto", w("llamaAuto")], ...llama.kinds.map((item) => [item.id, kindName(item.id)])];
        kind.replaceChildren(...options.map(([value, text]) => { const option = el("option", null, text); option.value = value; return option; }));
        kind.value = !same ? "keep" : roles.length ? roles[0].kind : "auto";
        showDevices(same && roles.length ? roles[0].device : null);
        now.replaceChildren(...roles.map((item) => el("p", null, nowText(item))));
        now.hidden = roles.length === 0;
    }
    /** What a server runs now: its role, the build and its device. */
    function nowText(item) {
        const build = item.kind === "auto" ? w("llamaAuto") : kindName(item.kind) + (item.device ? ` / ${deviceName(item.device)}` : "");
        return w("llamaNowOf", { role: w(item.role), build });
    }
    /** The window's choice: { kind, device } ("auto": the automatic build; "keep": each server stays on its build). */
    function choice() {
        if (box.hidden || row.hidden || !kind.value) return { kind: "auto" };
        if (kind.value === "auto" || kind.value === "keep") return { kind: kind.value };
        return { kind: kind.value, ...(device.hidden || !device.value ? {} : { device: device.value }) };
    }
    return { box, show, choice, controls: [kind, device] };
}
