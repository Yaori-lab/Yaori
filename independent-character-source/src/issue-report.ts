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

export const ISSUE_OPEN = "[[issue]]";
export const ISSUE_CLOSE = "[[/issue]]";
/** The file a report is placed as (Akane Chat's public-report.ts reads the same name). */
export const ISSUE_REPORT_FILE = "yaori-issue-report.md";
export const ISSUE_REPORT_MIME = "text/markdown";
/** The file of Akane Chat's notice of Yaori's errors (error-notices.ts ERROR_NOTICE_FILE). */
export const ERROR_NOTICE_FILE = "yaori-errors.txt";

export type IssueReport = { title: string; body: string };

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
        "The report: what happened, the error as Yaori gave it with its key, and what you think the cause is (the source lines near the error are in the file)",
        ISSUE_CLOSE,
        "The block is not shown as your words. The USER sees it as a report, reads it and decides whether to send it from their own GitHub account: opening it gives GitHub its title and text for GitHub's page of a new Issue, which is public only once the USER sends it there; Yaori posts nothing itself. The repository is public: Yaori removes folder paths, names and the USER's words from a report before it is shown, and nothing else of the conversation needs to be in it. A report with an error's key (written beside each error in the file) is matched to an Issue of the same error that is already there. You cannot change Yaori's code; you can say what you think should be changed.",
    ];
}

/**
 * The reports of an utterance and the utterance without them. A block runs from a line "[[issue]]" to a line "[[/issue]]" (a
 * block left open runs to the end); its first line that is not empty is the title, the rest the report. A block with no title
 * is no report and is left out with the others.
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
        if (trimmed === ISSUE_CLOSE) { pushReport(reports, block); block = null; }
        else block.push(line);
    }
    if (block !== null) pushReport(reports, block);
    return { text: kept.join("\n").replace(/\n{3,}/gu, "\n\n").trim(), reports };
}
function pushReport(reports: IssueReport[], lines: readonly string[]): void {
    const first = lines.findIndex((line) => line.trim() !== "");
    if (first < 0) return;
    reports.push({ title: lines[first]!.trim().replace(/^#+\s*/u, ""), body: lines.slice(first + 1).join("\n").trim() });
}

/**
 * What the Character's own record of its utterance holds (R27: what it wrote is kept as it wrote it; Akane Chat keeps the report
 * with what is personal taken out, so the file it shows is not the Character's own words): the utterance, then each report placed.
 */
export function utteranceWithReports(text: string, reports: readonly IssueReport[]): string {
    const written = reports.map((report) => `(A report of Yaori's errors I wrote, placed with this message as ${ISSUE_REPORT_FILE}:)\n${issueReportFileText(report).trim()}`);
    return [text, ...written].join("\n\n").trim();
}
/** The file of a report: its title as the heading, then the report (public-report.ts reads it back the same way). */
export function issueReportFileText(report: IssueReport): string {
    return `# ${report.title}\n\n${report.body}\n`;
}
