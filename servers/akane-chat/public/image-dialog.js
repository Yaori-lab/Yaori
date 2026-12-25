// T276 (on a phone or tablet the prompt took half the small screen and hid the picture): the picture at full size
// closes by a click outside the prompt (v0.8.15.170), by Escape, and by its [✖] at the top right; the prompt's [Close] beside
// [Copy] closes only the prompt, so the picture fills the window (it shows again when a picture is opened).
/** Wires the picture window (index.html #image-dialog) once. */
export function installImageDialog(dialog) {
    const panel = dialog.querySelector("#image-dialog-prompt");
    dialog.addEventListener("click", (event) => { if (!event.target.closest?.("#image-dialog-prompt")) dialog.close(); });
    dialog.querySelector("#image-dialog-close").addEventListener("click", () => dialog.close());
    dialog.querySelector("#image-prompt-close").addEventListener("click", () => { panel.hidden = true; dialog.classList.remove("with-prompt"); });
}
