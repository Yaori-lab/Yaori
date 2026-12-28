// v0.8.19.152 ([+ Add] right of the Aux model's pull-down, [Add local LLM] of the Embedding model and
// [Add a local image model] of the image model open the window "Add local AI models"): Heaven's Door's editor of a Character and its
// form to add have no window of the local servers of their own (it is the Settings page's: local-servers.js, its words, its styles and
// Akane Chat's settings through /api/chat). On the event of the AI model's [Detailed settings] (image-server-editor.js OPEN_LOCAL_SERVERS) the
// Settings page opens over this page in a see-through frame (?local=1&single=1&popup=1: the window alone), in a dialog of its own so
// that it is above the [Detailed settings] dialog (style.css .local-ai-models-frame); the page in it says { yaoriPopup: { closed } } when the
// window closes (settings/app.js leaveSingleLocal, giveBackLocal), and the frame goes. Every text is set as text, never HTML.
import { OPEN_LOCAL_SERVERS } from "./image-server-editor.js";
import { LOCAL_SERVERS_CLOSED } from "./image-server-editor.js"; // T320: said when the window closes
import { FRAME_MAY } from "./popup-frame.js"; // v0.8.22.49

let current = null; // { box, frame } while the window is over this page

/** Listens for the event of the AI model's [Detailed settings] (once per page). */
export function installLocalAiModels() {
    window.addEventListener(OPEN_LOCAL_SERVERS, openLocalAiModels);
    window.addEventListener("message", onAnswer);
}

/** The Settings page's window of the local AI models over this page (one at a time). */
export function openLocalAiModels() {
    if (current) return;
    const box = document.createElement("dialog");
    box.className = "local-ai-models-frame";
    box.addEventListener("cancel", (event) => { event.preventDefault(); }); // Esc is the window's (it asks while a setup runs)
    const frame = document.createElement("iframe");
    frame.allow = FRAME_MAY; // v0.8.22.49: this page may itself be in a frame of Akane Chat's; a frame within it says so too
    frame.src = "/settings/?local=1&single=1&popup=1";
    box.append(frame);
    document.body.append(box);
    box.showModal();
    frame.focus();
    current = { box, frame };
}

/** The answer of the page in the frame (only from that frame, of this origin): the window closed (with what went wrong, if it could not open). */
function onAnswer(event) {
    const answer = event.data?.yaoriPopup;
    if (!current || !answer || answer.shown || event.source !== current.frame.contentWindow || event.origin !== location.origin) return;
    current.box.close();
    current.box.remove();
    current = null;
    window.dispatchEvent(new CustomEvent(LOCAL_SERVERS_CLOSED)); // T320: a [Detailed settings] under it reads what was set
    if (answer.error && answer.message) alert(answer.message);
}
