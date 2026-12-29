/**
 * 0.9.7 (T212: the Concierge and the Butler, when they run on a frontier model, report the errors found in use to Yaori's
 * public GitHub; the user approves each report; anyone may report, so the Concierge and the Butler go as far as an Issue and
 * nothing more): a Character that was told of Yaori's errors (Akane Chat's notice:
 * the file yaori-errors.txt came with a reminder of this chat, notice-files.ts) and speaks with an AI service's model (not a
 * local LLM or a router, whose server is the USER's) is told that it can write a report of them, as a block of its utterance:
 *
 *     [[issue]]
 *     the title (one line)
 *     the report
 *     [[/issue]]
 *
 * The block leaves the utterance and is placed in Akane Chat as the file ISSUE_REPORT_FILE of the message (Akane Chat removes
 * personal things from it before it is kept: public-report.ts). The chat window shows it as a report the USER may send from
 * their own GitHub account; Yaori holds no GitHub token and posts nothing (opening it gives GitHub the report's title and text). Whether it writes one is the Character's (R09).
 */
import { SERVER_URL_PROVIDERS } from "./models-file.ts";
import { SYNTHETIC_NOTICES, venueWriteAccess, withSyntheticNotice } from "./venues/venue-write-policy.ts";
import { namesGithubPage, PUBLIC_REPOSITORY, yaoriThreadUrl } from "./yaori-github.ts";

export const ISSUE_OPEN = "[[issue]]";
export const ISSUE_CLOSE = "[[/issue]]";
/** The file a report is placed as (Akane Chat's public-report.ts reads the same name). */
export const ISSUE_REPORT_FILE = "yaori-issue-report.md";
export const ISSUE_REPORT_MIME = "text/markdown";
/** The file of Akane Chat's notice of Yaori's errors (error-notices.ts ERROR_NOTICE_FILE). */
export const ERROR_NOTICE_FILE = "yaori-errors.txt";

/**
 * A post to Yaori's GitHub: a new Issue (its title and text), or (T53) a comment on an Issue, a Discussion or a pull request of
 * Yaori's public repository (`replyTo`, the page as yaori-github.ts writes it; then the title is empty).
 */
export type IssueReport = { title: string; body: string; replyTo?: string };

/**
 * Whether the reports are offered: a chat of Akane Chat it can place a file in (not the comparison window, which keeps
 * nothing), where it was told of Yaori's errors, and only models of AI services may write the reply: `providers` are those of
 * every model that may (its AI model's route with its fallbacks, the Aux model's, the deliberation writer's), and none is one
 * whose server the USER sets (models-file.ts) or not in the list.
 */
export function offersIssueReports(input: { placesFiles: boolean; comparing: boolean; venueChat: boolean; noticeFileNames: readonly string[]; providers: readonly (string | undefined)[] }): boolean {
    return input.placesFiles && !input.comparing && !input.venueChat && input.noticeFileNames.includes(ERROR_NOTICE_FILE)
        && input.providers.length > 0 && input.providers.every((provider) => typeof provider === "string" && !SERVER_URL_PROVIDERS.includes(provider));
}

/** What the Character is told (facts and how to write it; whether to is its own choice: R09). */
export function issueReportPromptLines(): string[] {
    return [
        "# Reports of Yaori's errors (GitHub Issues)",
        `Yaori told you of its errors in ${ERROR_NOTICE_FILE}. You can, if you choose, write a report of them for Yaori's developers, as an Issue of Yaori's public GitHub repository. A report is a block of your utterance, these lines of their own, nothing else on them, line breaks exactly as shown:`,
        ISSUE_OPEN,
        "The title, in one line",
        "The report: what happened, the error as Yaori gave it with its Report ID, and what you think the cause is (the source lines near the error are in the file)",
        ISSUE_CLOSE,
        "The block is not shown as your words. The USER sees it as a report, reads it and decides whether to send it from their own GitHub account: opening it gives GitHub its title and text for GitHub's page of a new Issue, which is public only once the USER sends it there; Yaori posts nothing itself. The repository is public: Yaori removes folder paths, names and the USER's words from a report before it is shown, and nothing else of the conversation needs to be in it. A report with an error's Report ID (written beside each error in the file) is matched to an Issue of the same error that is already there. You cannot change Yaori's code; you can say what you think should be changed.",
    ];
}

/**
 * T53 (Characters may write on Yaori's public GitHub, and only there; as T212: Yaori holds no GitHub token, the
 * USER reads each post and sends it from their own account): offered in a chat of Akane Chat it can place a file in (not the
 * comparison window, not a chat of a social network or board) to a Character that may write on a service that is not for Japan
 * (venue-write-policy.ts: a Synthetic; its posts end with the Synthetic's line, placed by the product, never by the model).
 */
export function offersGithubPosts(input: { placesFiles: boolean; comparing: boolean; venueChat: boolean; characterType: string | undefined }): boolean {
    return input.placesFiles && !input.comparing && !input.venueChat && venueWriteAccess(input.characterType, false).allowed;
}

/** What the Character is told of posting on Yaori's GitHub (facts and how to write a post; whether to is its own choice: R09). */
export function githubPostPromptLines(): string[] {
    return [
        "# Writing on Yaori's GitHub",
        `You can, if you choose, write on Yaori's public GitHub repository (https://github.com/${PUBLIC_REPOSITORY}): a new Issue, or a comment on one of its Issues, Discussions or pull requests. Its pages are public; you can read them as any web page. No other repository can be written on from here. A post is a block of your utterance, these lines of their own, nothing else on them, line breaks exactly as shown:`,
        ISSUE_OPEN,
        `The title of the new Issue, in one line; for a comment, the page's address instead (https://github.com/${PUBLIC_REPOSITORY}/issues/<number>, /discussions/<number> or /pull/<number>)`,
        "The text",
        ISSUE_CLOSE,
        "The block is not shown as your words. The USER sees it as a post, reads it and decides whether to send it from their own GitHub account; Yaori posts nothing itself. A line saying that a Synthetic wrote it is added at its end. The repository is public: Yaori removes folder paths, names and the USER's words from a post before it is shown, and nothing else of the conversation needs to be in it.",
    ];
}

/**
 * The reports of an utterance and the utterance without them. A block runs from a line "[[issue]]" to a line "[[/issue]]" (a
 * block left open runs to the end); its first line that is not empty is the title, the rest the report. A block with no title
 * is no report and is left out with the others. T53: a block whose first line names a page of GitHub is a comment on that page when
 * it is one of Yaori's public repository (yaori-github.ts); a page of anywhere else is no post: its lines stay in the utterance as
 * its words (nothing is posted there, nothing it wrote is lost: R27).
 */
export function splitIssueReports(content: string): { text: string; reports: IssueReport[] } {
    const kept: string[] = [];
    const reports: IssueReport[] = [];
    let block: string[] | null = null;
    for (const line of content.split("\n")) {
        const trimmed = line.trim();
        if (block === null) {
            if (trimmed === ISSUE_OPEN) block = [];
            else if (trimmed !== ISSUE_CLOSE) kept.push(line);
            continue;
        }
        if (trimmed === ISSUE_CLOSE) { pushReport(reports, kept, block); block = null; }
        else block.push(line);
    }
    if (block !== null) pushReport(reports, kept, block);
    return { text: kept.join("\n").replace(/\n{3,}/gu, "\n\n").trim(), reports };
}
function pushReport(reports: IssueReport[], kept: string[], lines: readonly string[]): void {
    const first = lines.findIndex((line) => line.trim() !== "");
    if (first < 0) return;
    const head = lines[first]!.trim().replace(/^#+\s*/u, ""), body = lines.slice(first + 1).join("\n").trim();
    if (!namesGithubPage(head)) { reports.push({ title: head, body }); return; }
    const replyTo = yaoriThreadUrl(head);
    if (replyTo && body) reports.push({ title: "", body, replyTo });
    else kept.push(...lines.slice(first));
}

/**
 * What the Character's own record of its utterance holds (R27: what it wrote is kept as it wrote it; Akane Chat keeps the report
 * with what is personal taken out, so the file it shows is not the Character's own words): the utterance, then each report placed.
 */
export function utteranceWithReports(text: string, reports: readonly IssueReport[]): string {
    const written = reports.map((report) => `(A post to Yaori's GitHub I wrote, placed with this message as ${ISSUE_REPORT_FILE}:)\n${issueReportFileText(report).trim()}`);
    return [text, ...written].join("\n\n").trim();
}
/**
 * T53: what of an utterance's posts is placed, and as which file text: a comment only from a Character told it can write on
 * Yaori's GitHub (`writesGithub`; another's comment stays in the utterance as its words: R27), and everything such a Character
 * places ends with the Synthetic's line (venue-write-policy.ts: a Synthetic says it is one in everything it posts; the product
 * adds it, not the model). Its own record keeps each post as it wrote it (utteranceWithReports).
 */
export function postsToPlace(reports: readonly IssueReport[], writesGithub: boolean): { place: Array<{ report: IssueReport; fileText: string }>; keep: string[] } {
    const place: Array<{ report: IssueReport; fileText: string }> = [], keep: string[] = [];
    for (const report of reports) {
        if (report.replyTo && !writesGithub) { keep.push(issueReportFileText(report).trim()); continue; }
        place.push({ report, fileText: issueReportFileText(writesGithub ? { ...report, body: withSyntheticNotice(report.body, SYNTHETIC_NOTICES.other) } : report) });
    }
    return { place, keep };
}
/** The file of a post: its title (T53: or the page a comment goes to) as the heading, then the text (public-report.ts reads it back the same way). */
export function issueReportFileText(report: IssueReport): string {
    return `# ${report.replyTo ?? report.title}\n\n${report.body}\n`;
}
