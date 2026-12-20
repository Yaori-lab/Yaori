// v0.8.10.11: choose the part of a picture to show, as in SillyTavern (portrait 2:3).
// v0.8.19.77 (the part as it is, made smaller only when it is over a Character's picture's limit): the part is
// saved at the picture's own pixels (it was 400x600); its PNG over CROP_MAX_BYTES is made smaller until it fits.
// Drag the frame to move it; drag its lower-right corner (or use the slider) to change its size.
// Resolves with a PNG Blob, or null when cancelled.

export const CROP_ASPECT = 2 / 3;
/** v0.8.19.77: a Character's picture at most (IC character-picture.ts MAX_CHARACTER_PICTURE_BYTES). */
export const CROP_MAX_BYTES = 14_000_000;
/** v0.8.19.77: at most this many smaller tries (a PNG's size does not follow its pixels exactly). */
const CROP_FIT_TRIES = 8;
const MAX_VIEW = 520;
const HANDLE = 18;
const MIN_BOX = 40;

/** The largest frame of the given aspect that fits the image, centred horizontally and placed at the top. */
export function initialCropBox(width, height, aspect = CROP_ASPECT) {
    let w = width, h = w / aspect;
    if (h > height) { h = height; w = h * aspect; }
    return { x: (width - w) / 2, y: 0, w, h };
}

/** Keeps the frame inside the image, at the aspect, and at least MIN_BOX wide. */
export function clampCropBox(box, width, height, aspect = CROP_ASPECT) {
    let w = Math.max(MIN_BOX, Math.min(box.w, width, height * aspect));
    const h = w / aspect;
    const x = Math.max(0, Math.min(box.x, width - w));
    const y = Math.max(0, Math.min(box.y, height - h));
    return { x, y, w, h };
}

/**
 * v0.8.19.77: the frame `box` (in the view's pixels, the picture shown at `scale`) in the picture's own pixels, whole pixels
 * within the picture.
 */
export function sourceCropRect(box, scale, width, height) {
    const x = Math.max(0, Math.min(width - 1, Math.round(box.x / scale)));
    const y = Math.max(0, Math.min(height - 1, Math.round(box.y / scale)));
    const w = Math.max(1, Math.min(width - x, Math.round(box.w / scale)));
    const h = Math.max(1, Math.min(height - y, Math.round(box.h / scale)));
    return { x, y, w, h };
}

/** v0.8.19.77: the next smaller size of a PNG of `bytes` at width × height, toward CROP_MAX_BYTES (its shape kept). */
export function smallerCropSize(width, height, bytes) {
    const shrink = Math.min(0.95, Math.sqrt(CROP_MAX_BYTES / bytes) * 0.97);
    return { width: Math.max(1, Math.floor(width * shrink)), height: Math.max(1, Math.floor(height * shrink)) };
}

export function cropImage(file, { t }) {
    return new Promise((resolve) => {
        // Decoded directly (the page's Content Security Policy does not allow blob: images).
        createImageBitmap(file).then(open, () => { alert(t("character.imageCropLoadFailed")); resolve(null); });

        function open(img) {
            const scale = Math.min(1, MAX_VIEW / Math.max(img.width, img.height));
            const viewW = Math.round(img.width * scale), viewH = Math.round(img.height * scale);
            const dialog = document.createElement("dialog"); dialog.className = "editor-dialog image-crop-dialog";
            const title = document.createElement("h2"); title.textContent = t("character.imageCropTitle");
            const hint = document.createElement("p"); hint.className = "form-note"; hint.textContent = t("character.imageCropHint");
            const canvas = document.createElement("canvas"); canvas.width = viewW; canvas.height = viewH; canvas.className = "image-crop-canvas";
            canvas.tabIndex = 0; canvas.setAttribute("aria-label", t("character.imageCropTitle"));
            const size = document.createElement("input"); size.type = "range"; size.min = "10"; size.max = "100"; size.className = "image-crop-size";
            size.setAttribute("aria-label", t("character.imageCropSize"));
            const actions = document.createElement("div"); actions.className = "dialog-actions";
            const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "ghost-button"; cancel.textContent = t("common.cancel");
            const apply = document.createElement("button"); apply.type = "button"; apply.className = "small-button primary"; apply.textContent = t("character.imageCropApply");
            actions.append(cancel, apply);
            dialog.append(title, hint, canvas, size, actions);
            document.body.append(dialog);

            const maxW = Math.min(viewW, viewH * CROP_ASPECT);
            let box = initialCropBox(viewW, viewH);
            size.value = String(Math.round(box.w / maxW * 100));
            const ctx = canvas.getContext("2d");
            function draw() {
                ctx.clearRect(0, 0, viewW, viewH);
                ctx.drawImage(img, 0, 0, viewW, viewH);
                ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
                ctx.fillRect(0, 0, viewW, box.y); ctx.fillRect(0, box.y + box.h, viewW, viewH - box.y - box.h);
                ctx.fillRect(0, box.y, box.x, box.h); ctx.fillRect(box.x + box.w, box.y, viewW - box.x - box.w, box.h);
                ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.strokeRect(box.x + 1, box.y + 1, box.w - 2, box.h - 2);
                ctx.fillStyle = "#ffffff"; ctx.fillRect(box.x + box.w - HANDLE / 2, box.y + box.h - HANDLE / 2, HANDLE / 2, HANDLE / 2);
            }
            function set(next) { box = clampCropBox(next, viewW, viewH); size.value = String(Math.round(box.w / maxW * 100)); draw(); }
            let drag = null;
            const point = (event) => { const r = canvas.getBoundingClientRect(); return { x: (event.clientX - r.left) * viewW / r.width, y: (event.clientY - r.top) * viewH / r.height }; };
            canvas.addEventListener("pointerdown", (event) => {
                const p = point(event);
                const corner = Math.abs(p.x - (box.x + box.w)) <= HANDLE && Math.abs(p.y - (box.y + box.h)) <= HANDLE;
                const inside = p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;
                if (!corner && !inside) { set({ ...box, x: p.x - box.w / 2, y: p.y - box.h / 2 }); }
                drag = { mode: corner ? "resize" : "move", start: p, box: { ...box } };
                canvas.setPointerCapture(event.pointerId); event.preventDefault();
            });
            canvas.addEventListener("pointermove", (event) => {
                const p = point(event);
                canvas.style.cursor = Math.abs(p.x - (box.x + box.w)) <= HANDLE && Math.abs(p.y - (box.y + box.h)) <= HANDLE ? "nwse-resize" : "move";
                if (!drag) return;
                const dx = p.x - drag.start.x, dy = p.y - drag.start.y;
                if (drag.mode === "move") set({ ...drag.box, x: drag.box.x + dx, y: drag.box.y + dy });
                else { const w = Math.max(drag.box.w + dx, (drag.box.h + dy) * CROP_ASPECT); set({ ...drag.box, w, h: w / CROP_ASPECT }); }
            });
            const end = () => { drag = null; };
            canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
            canvas.addEventListener("keydown", (event) => {
                const step = event.shiftKey ? 20 : 4;
                const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
                if (!moves[event.key]) return;
                event.preventDefault(); set({ ...box, x: box.x + moves[event.key][0], y: box.y + moves[event.key][1] });
            });
            size.addEventListener("input", () => {
                const w = maxW * Number(size.value) / 100, cx = box.x + box.w / 2, cy = box.y + box.h / 2;
                set({ x: cx - w / 2, y: cy - w / CROP_ASPECT / 2, w, h: w / CROP_ASPECT });
            });
            function finish(result) { dialog.close(); dialog.remove(); img.close?.(); resolve(result); }
            cancel.addEventListener("click", () => finish(null));
            dialog.addEventListener("cancel", (event) => { event.preventDefault(); finish(null); });
            apply.addEventListener("click", () => {
                // v0.8.19.77: the part at the picture's own pixels; smaller only while its PNG is over CROP_MAX_BYTES
                const part = sourceCropRect(box, scale, img.width, img.height);
                apply.disabled = true;
                const encode = (width, height, tries) => {
                    const out = document.createElement("canvas"); out.width = width; out.height = height;
                    const o = out.getContext("2d"); o.imageSmoothingQuality = "high";
                    o.drawImage(img, part.x, part.y, part.w, part.h, 0, 0, width, height);
                    out.toBlob((blob) => {
                        if (blob && blob.size > CROP_MAX_BYTES && tries > 0) { const next = smallerCropSize(width, height, blob.size); encode(next.width, next.height, tries - 1); return; }
                        finish(blob);
                    }, "image/png");
                };
                encode(part.w, part.h, CROP_FIT_TRIES);
            });
            draw();
            dialog.showModal();
            canvas.focus();
        }
    });
}
