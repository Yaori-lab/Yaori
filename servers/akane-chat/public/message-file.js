// T277 (an attachment that is not a picture, such as a PDF, was shown by its name only and could not be opened): what a message's
// attachment is shown as, and the link that downloads one that is not a picture. Akane Chat keeps an attachment under an ID
// (a UUID) and serves it at GET /api/attachments/{id}: a PNG as a picture, any other kind as a download (src/server.ts getAttachment).

/** What app.js shows an attachment as: "picture" (a PNG kept here), "report" (a Character's report of Yaori's errors: issue-report.js), "file" (another kind kept here: a link that downloads it), "name" (one not kept here: its name only). */
export function attachmentShown(item, { user, isReport }) {
    const served = /^[0-9a-f-]{36}$/u.test(item.id); // an attachment Akane Chat keeps (and serves by its ID)
    if (!served) return "name";
    if (/\.png$/iu.test(item.name)) return "picture";
    return !user && isReport(item) ? "report" : "file";
}

/** The link that downloads an attachment that is not a picture, named as it was attached. */
export function messageFileLink(doc, item) {
    const link = doc.createElement("a"); link.className = "message-file";
    link.href = `/api/attachments/${encodeURIComponent(item.id)}`; link.download = item.name; link.textContent = `📎 ${item.name}`;
    return link;
}
