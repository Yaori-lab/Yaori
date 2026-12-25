// T279: Card information (in Detailed settings of the editor): what a Character Card carries besides its texts. Its pictures (assets) are
// shown small with their type and name; an asset that is not a picture in the card (a URL, a sound) by its type and name.
/**
 * An asset's picture as an <img> source: a picture inside the card (a data URL of an image), the card's own picture for
 * ccdefault: (`cardPicture`, the main icon); anything else: "".
 */
export function assetPicture(asset, cardPicture = "") {
    if (!asset || typeof asset.uri !== "string") return "";
    if (asset.uri === "ccdefault:") return cardPicture;
    return /^data:image\/[a-z0-9.+-]+;base64,/iu.test(asset.uri) ? asset.uri : "";
}
/** An asset's caption: "<type>: <name>" (the main icon, the card's picture, as its type and name too). */
export function assetCaption(asset) {
    const type = typeof asset?.type === "string" && asset.type ? asset.type : "?";
    const name = typeof asset?.name === "string" && asset.name ? asset.name : "";
    return name ? `${type}: ${name}` : type;
}
/** Shows the card's assets in `box` (none: the note that it has none); `cardPicture`: the card's picture (the main icon). */
export function renderCardAssets(box, assets, t, cardPicture = "") {
    const list = Array.isArray(assets) ? assets.filter((asset) => asset && typeof asset === "object") : [];
    box.replaceChildren();
    if (!list.length) {
        const none = document.createElement("p"); none.className = "form-note"; none.textContent = t("cardInfo.noAssets");
        box.append(none);
        return;
    }
    for (const asset of list) {
        const item = document.createElement("figure"); item.className = "card-asset";
        const picture = assetPicture(asset, cardPicture);
        if (picture) {
            const image = document.createElement("img"); image.src = picture; image.alt = assetCaption(asset); image.loading = "lazy";
            item.append(image);
        }
        const caption = document.createElement("figcaption"); caption.textContent = assetCaption(asset);
        item.append(caption);
        box.append(item);
    }
}
