// 0.9.7 (T212: the user approves each report, and anyone may report): a report of Yaori's errors that a Concierge or a Butler
// wrote (a file of its message, kept by Akane Chat with what is personal taken out: src/public-report.ts) is shown under the
// message with [Open as a GitHub Issue], its title and text as GitHub's page of a new Issue gets them (0.9.7.3, A97-01: with the
// key, Yaori's version, and the note where it is cut). Yaori holds no GitHub token and posts nothing: the button is a link that
// opens a new tab (as the chat's other links do) on GET /api/attachments/{id}/issue-report/open, which Akane Chat sends on to
// GitHub's page of a new Issue of Yaori's public repository with the report written in, or to the Issue of the same error already
// there (asked of GitHub by the key); the USER reads it and sends it from their own account there (that is the USER's approval;
// the card's note says that the button gives GitHub the title and the text). What the report holds was written by an AI model: shown as text, never as HTML.
// T53 (Characters may write on Yaori's public GitHub, and only there): the same card shows a Character's post there,
// a new Issue as above, or a comment on a page of Yaori's public repository (the answer's replyTo, checked by Akane Chat:
// src/yaori-github.ts). GitHub's page of an Issue cannot be opened with a comment written in, so a comment's card has [Copy the
// text] and [Open the page on GitHub]: the USER pastes the text there and sends it from their own account.
import { copyOrSelect } from "./recent-errors.js";

/** Whether an attachment is a report: the file Akane Chat names (`/api/info` issueReportFile; app.js asks it of a Character's message only). */
export function isIssueReport(item, reportFile) {
    return typeof reportFile === "string" && item?.name === reportFile;
}

/** The answer of Akane Chat as JSON, or an error with its status. */
async function answer(url) {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
    return response.json();
}

/** The card under a message: the report's title and text, as text, and the link that opens it on GitHub. */
export function issueReportCard(t, { attachmentId }) {
    const base = `/api/attachments/${encodeURIComponent(attachmentId)}/issue-report`;
    const card = document.createElement("section"); card.className = "issue-report";
    const heading = document.createElement("div"); heading.className = "issue-report-heading"; heading.textContent = t("issueReport.heading");
    const title = document.createElement("div"); title.className = "issue-report-title";
    const body = document.createElement("pre"); body.className = "issue-report-body"; body.textContent = t("issueReport.loading");
    const note = document.createElement("p"); note.className = "issue-report-note"; note.textContent = t("issueReport.note");
    const open = document.createElement("a"); open.className = "small-button issue-report-open"; open.textContent = t("issueReport.open");
    open.href = `${base}/open`; open.target = "_blank"; open.rel = "noopener noreferrer"; open.hidden = true;
    const copy = document.createElement("button"); copy.type = "button"; copy.className = "small-button issue-report-copy"; copy.textContent = t("issueReport.copy"); copy.hidden = true;
    const status = document.createElement("span"); status.className = "issue-report-status"; status.setAttribute("aria-live", "polite"); status.hidden = true; // shown with what [Copy] did: the new Issue's card (T212) stays as it was
    card.append(heading, title, body, note, copy, open, status);
    copy.addEventListener("click", async () => { status.textContent = t(`issueReport.${await copyOrSelect(body.textContent, body, { selectOnRefusal: true })}`); status.hidden = false; });
    void answer(base).then((report) => {
        body.textContent = report.body;
        if (report.replyTo) { // T53: a comment
            heading.textContent = t("issueReport.commentHeading"); title.textContent = report.replyTo; note.textContent = t("issueReport.commentNote");
            open.textContent = t("issueReport.openComment"); copy.hidden = false; open.hidden = false; return;
        }
        title.textContent = report.title; open.hidden = !report.title;
    }).catch((error) => { body.textContent = ""; note.textContent = t("issueReport.failed", { error: error?.message ?? String(error) }); });
    return card;
}
