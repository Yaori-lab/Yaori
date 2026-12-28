'use strict';
// T309 (GPUs of different memory: every local AI on a GPU that holds it, with the others it shares the GPU with): where each local
// AI of a setup goes, decided in one place for the window, [Auto setup] and the setup's steps. Every model is counted whole on its
// GPU (a mixture of experts too: its experts are all kept in the GPU's memory; none is moved to the PC's memory).
//
// The parts are placed in this order, and a part placed is not moved for a later one:
//   1. the speech AI: behind the load balancer one copy on each of its GPUs that holds it (`gpus`; two at least, else it is left); one server alone on the
//      GPU with the most room that holds it, else across every GPU in the share of their memory (llama.cpp's own split);
//   2. Qwen3-Embedding: behind the load balancer on each of its GPUs (`everyGpu`), else as one part;
//   3. the judge, 4. Qwen3-VL-Embedding, 5. BGE-M3 (`nvidia`: an NVIDIA GPU only, else the CPU): each on the GPU with the most
//      room left that holds it;
//   6. the image models: each GPU that holds one of them keeps room for the largest it holds (the image server draws on it).
// A part no GPU holds is `left` (said before the setup; [Auto setup] chooses smaller parts). A GPU whose memory is not known holds
// anything, as before (nothing of it is counted). Plain JavaScript (Node.js only), no text for people.

const ORDER = Object.freeze(['llm', 'embedding', 'decision', 'vlEmbedding', 'sparse', 'image']);
/** The 0.9.80 audit's A80-01: the launch.json environment entry in which a llama-server setup records the GPUs it was kept to (gpusArgument; llama-server does not read it). */
const PLACED_ENV = 'YAORI_PLACED_GPUS';

/**
 * Where the parts go: { placed: { <role>: [GPU numbers] }, image: [GPU numbers], left: [{ role, needMiB }], roomMiB: { <GPU>: MiB left },
 * imageRoomMiB: { <GPU>: MiB left for the image models }, memoryMiB: { <GPU>: its memory }, nvidia: [the NVIDIA GPUs' numbers],
 * about: { <GPU>: { name, pci } (the diagnosis' words for it, null when not known) } }.
 * `gpus`: [{ index, memoryMiB (null: not known), vendor, name?, pci? }]; `parts`: [{ role, needMiB, gpus?, everyGpu?, anyGpu?, at?, nvidia?, orCpu?, models?, chosen? }]
 * (image: `models`, the memory of each image model, null for one held anywhere, and `chosen` [{ name, needMiB }], those asked for now,
 * each of which must fit one GPU; the others `needMiB`). A80-01: a part set up already names where it is (`at`: { gpus, how: "each",
 * a copy on each, or "split", across them in the share of their room }); those are counted first and never moved, and the parts
 * added go into the room left. `anyGpu`: a part its server places itself (Ollama), counted on each GPU that holds it.
 */
function place(gpus, parts) {
    const room = new Map(gpus.map((gpu) => [gpu.index, Number.isFinite(gpu.memoryMiB) ? gpu.memoryMiB : Infinity]));
    const state = { gpus, room, placed: {}, left: [], image: [], imageRoomMiB: null };
    const rank = (part) => (part.at ? 0 : ORDER.length) + ORDER.indexOf(part.role); // A80-01: the parts where they are, first
    for (const part of [...parts].sort((a, b) => rank(a) - rank(b))) {
        if (part.at) placeAt(state, part);
        else if (part.role === 'image') placeImage(state, part);
        else if (part.anyGpu) placeOnAny(state, part);
        else if (Array.isArray(part.gpus) || part.everyGpu) placeOnEach(state, part);
        else placeOnOne(state, part);
    }
    const memoryMiB = Object.fromEntries(gpus.map((gpu) => [gpu.index, gpu.memoryMiB]));
    const nvidia = gpus.filter((gpu) => gpu.vendor === 'nvidia').map((gpu) => gpu.index); // CUDA's numbers: their places here
    const about = Object.fromEntries(gpus.map((gpu) => [gpu.index, { name: typeof gpu.name === 'string' ? gpu.name : null, pci: typeof gpu.pci === 'string' ? gpu.pci : null }]));
    const { placed, image, left } = state;
    return { placed, image, left, roomMiB: Object.fromEntries(room), imageRoomMiB: state.imageRoomMiB || Object.fromEntries(room), memoryMiB, nvidia, about };
}
/**
 * The image models: the room before them is kept (imageRoomMiB), and the GPUs that hold one of them are the image server's. A80-02:
 * each model chosen now that no GPU holds is left by its name (until then only "none of them fits" was).
 */
function placeImage(state, part) {
    const models = part.models || [];
    state.imageRoomMiB = Object.fromEntries(state.room);
    const before = [...state.room.values()];
    state.image = imageGpus(state.gpus, state.room, models);
    const unheld = (part.chosen || []).filter((model) => Number.isFinite(model.needMiB) && !before.some((mib) => mib >= model.needMiB));
    for (const model of unheld) state.left.push({ role: 'image', needMiB: model.needMiB, name: model.name });
    if (!unheld.length && models.length && !state.image.length) state.left.push({ role: 'image', needMiB: Math.min(...models.filter(Number.isFinite)) });
}
/** A80-01: a part set up already, where it is (`at`): its memory taken there, never moved and never left (it runs). */
function placeAt(state, part) {
    const on = part.at.gpus.filter((index) => state.room.has(index));
    if (part.at.how === 'split' && on.length > 1) spread(state.gpus.filter((gpu) => on.includes(gpu.index)), state.room, part.needMiB, true);
    else on.forEach((index) => state.room.set(index, state.room.get(index) - part.needMiB));
    state.placed[part.role] = on;
}
/** A80-01: a part its server places itself (Ollama chooses the GPU): counted on each GPU that holds it, as it may go to any of them. */
function placeOnAny(state, part) {
    const on = state.gpus.filter((gpu) => state.room.get(gpu.index) >= part.needMiB).map((gpu) => gpu.index);
    if (!on.length) { state.left.push({ role: part.role, needMiB: part.needMiB }); return; }
    on.forEach((index) => state.room.set(index, state.room.get(index) - part.needMiB));
    state.placed[part.role] = on;
}
/** A part with one copy on each of its GPUs (the load balancer's speech AI, `gpus`: those that hold it; Qwen3-Embedding behind it, `everyGpu`). */
function placeOnEach(state, part) {
    const balancer = Array.isArray(part.gpus), asked = balancer ? part.gpus : (state.placed.llm || []);
    const on = asked.filter((index) => state.room.has(index) && state.room.get(index) >= part.needMiB);
    // the balancer on those of its GPUs that hold the model (two at least: one is no balancer); what is behind it, on each of them
    if (balancer ? on.length < 2 : on.length !== asked.length) { state.left.push({ role: part.role, needMiB: part.needMiB }); return; }
    on.forEach((index) => state.room.set(index, state.room.get(index) - part.needMiB));
    state.placed[part.role] = [...on];
}
/** A part on the GPU with the most room left that holds it (NVIDIA only for `nvidia`); one speech server else across every GPU. */
function placeOnOne(state, part) {
    const { gpus, room } = state, need = part.needMiB;
    const among = part.nvidia ? gpus.filter((gpu) => gpu.vendor === 'nvidia') : gpus;
    const one = among.filter((gpu) => room.get(gpu.index) >= need).sort((a, b) => room.get(b.index) - room.get(a.index) || a.index - b.index)[0];
    if (one) { room.set(one.index, room.get(one.index) - need); state.placed[part.role] = [one.index]; return; }
    if (part.role === 'llm' && spread(gpus, room, need)) { state.placed.llm = gpus.map((gpu) => gpu.index); return; }
    if (!part.orCpu) state.left.push({ role: part.role, needMiB: need }); // BGE-M3 runs on the CPU when no NVIDIA GPU holds it
}
/** One speech server across every GPU in the share of their memory (llama.cpp splits a model so): taken when the room left takes it (`running`: it runs so already, taken however little room is left). */
function spread(gpus, room, needMiB, running = false) {
    const total = gpus.reduce((sum, gpu) => sum + room.get(gpu.index), 0);
    if (!Number.isFinite(total) || !(total > 0) || (!running && !(total >= needMiB))) return false;
    for (const gpu of gpus) room.set(gpu.index, room.get(gpu.index) - needMiB * (room.get(gpu.index) / total));
    return true;
}
/** The GPUs the image server draws on: each one that holds one of the models, keeping room for the largest of them it holds. */
function imageGpus(gpus, room, models) {
    const on = [];
    for (const gpu of gpus) {
        const held = models.filter((needMiB) => !Number.isFinite(needMiB) || needMiB <= room.get(gpu.index));
        if (!held.length) continue;
        const largest = Math.max(...held.map((needMiB) => (Number.isFinite(needMiB) ? needMiB : 0)));
        room.set(gpu.index, room.get(gpu.index) - largest);
        on.push(gpu.index);
    }
    return on;
}

/**
 * The GPUs a placement gives a setup, in one argument (`--llama-gpus`, `--gpu-memory`): [{ memoryMiB, name, pci }] as JSON. A setup's
 * program counts its GPUs its own way (llama.cpp, stable-diffusion.cpp, the diagnosis), so a GPU goes by what tells it apart (its
 * PCI address, its name, its memory), not by the diagnosis' number. `gpus`: [{ memoryMiB (null: not known), name, pci }].
 */
function gpusArgument(gpus) { return JSON.stringify(gpus.map((gpu) => ({ memoryMiB: Number.isFinite(gpu.memoryMiB) ? Math.floor(gpu.memoryMiB) : null, name: gpu.name || null, pci: gpu.pci || null }))); }
/** gpusArgument read back (`flag`: the option's name for the error): [{ memoryMiB, name, pci }]; an Error when it is not of that shape. */
function readGpusArgument(text, flag) {
    const wrong = () => new Error(flag + ' must be the GPUs as the window gives them: [{ "memoryMiB": <MiB (0: no room left) or null>, "name": <name or null>, "pci": <PCI address or null> }, ...]');
    let gpus;
    try { gpus = JSON.parse(String(text)); } catch { throw wrong(); } // a command-line argument the window wrote, not stored data
    const shaped = (gpu) => gpu && typeof gpu === 'object' && (gpu.memoryMiB === null || (Number.isInteger(gpu.memoryMiB) && gpu.memoryMiB >= 0)) && (gpu.name === null || typeof gpu.name === 'string') && (gpu.pci === null || typeof gpu.pci === 'string');
    if (!Array.isArray(gpus) || !gpus.length || !gpus.every(shaped)) throw wrong();
    return gpus;
}
/**
 * Each of a program's GPUs (`devices`: [{ index, gpu (its name as the program says it), pci }]) matched to one of the GPUs given
 * (`gpus`: [{ name, pci, ... }]): the one of the same PCI address, else, of those not yet taken whose name holds the device's or is
 * held by it (letters only), the one whose name is nearest in length ("Example GPU" is not taken for "Example GPU Ti (driver)" while
 * "Example GPU Ti" is there; GPUs of one name are of one kind). Map <device index> -> the GPU given; a device none is found for is not in it.
 */
function matchByIdentity(devices, gpus) {
    const letters = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/gu, '');
    const left = [...gpus], found = new Map();
    const samePci = (device) => left.filter((gpu) => device.pci && gpu.pci && device.pci.toLowerCase() === gpu.pci.toLowerCase());
    const named = (device) => {
        const own = letters(device.gpu);
        const near = (gpu) => Math.abs(letters(gpu.name).length - own.length);
        return left.filter((gpu) => own && letters(gpu.name) && (own.includes(letters(gpu.name)) || letters(gpu.name).includes(own))).sort((a, b) => near(a) - near(b));
    };
    for (const finds of [samePci, named]) {
        for (const device of devices.filter((one) => !found.has(one.index))) {
            const gpu = finds(device)[0];
            if (gpu) { found.set(device.index, gpu); left.splice(left.indexOf(gpu), 1); }
        }
    }
    return found;
}
/** The memory of each of a program's GPUs out of the GPUs given (readGpusArgument), by matchByIdentity: { <device index>: MiB }; a device none is found for is left out (it holds anything). */
function memoryByIdentity(devices, gpus) {
    const memory = {};
    for (const [index, gpu] of matchByIdentity(devices, gpus.filter((one) => Number.isFinite(one.memoryMiB)))) memory[index] = gpu.memoryMiB;
    return memory;
}

module.exports = { ORDER, PLACED_ENV, place, gpusArgument, readGpusArgument, matchByIdentity, memoryByIdentity };
