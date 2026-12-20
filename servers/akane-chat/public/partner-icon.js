// v0.8.19.121 (an image partner's own picture is chosen in Heaven's Door's Settings and in its chat too,
// and shown wherever its icon is, as a Character's): the [🖼] of an image partner's chat opens a dialog with its picture
// (user-icons.js). Without one, the product's own /icons/image-partner-*.svg stays.
import { userIconPicker } from "./user-icons.js";

export function installPartnerIcon({ t, chat }) {
    const button = document.querySelector("#partner-icon-open"), dialog = document.querySelector("#partner-icon-dialog");
    const target = () => { const current = chat(); return current?.imagePartner ? { kind: "imagePartner", key: current.id, name: current.title || current.id } : null; };
    const picker = userIconPicker({ t, target });
    document.querySelector("#partner-icon-rows").append(picker.element);
    button.addEventListener("click", () => {
        const item = target();
        if (!item) return;
        document.querySelector("#partner-icon-title").textContent = t("userIcons.partnerTitle", { name: item.name });
        picker.render();
        dialog.showModal();
    });
    /** The button shows in an image partner's chat only. */
    return { sync: () => { button.hidden = !target(); } };
}
