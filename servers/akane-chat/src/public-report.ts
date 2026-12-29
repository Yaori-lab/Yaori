/**
 * 0.9.7 (T212: anyone may report, so nothing personal leaves the USER's computer): a report of Yaori's errors that a
 * Concierge or a Butler wrote (the Character's issue-report.ts places it as the file ISSUE_REPORT_FILE of its message) is kept
 * only after what is personal was taken out of it, here, the one place: the folders of the installation and of the OS user's
 * home, the OS user's name, the names of the USERs, of the chat's speakers and of every registered Character (and their IDs), keys and secrets (credential-text.ts, the one rule: a Bearer token,
 * `key=value` of a key, a password or a token, the user and password, the query and the fragment of a URL, a key's usual shapes), and any run of the
 * USERs' words in the chat (MIN_QUOTED characters or more as a USER wrote them).
 * What the USER's [Open as a GitHub Issue] opens is made here too (issueReportLink): GitHub's page of a new Issue of Yaori's public
 * repository with the report written in, or the Issue of the same error already there, found by the error's key with GitHub's
 * search (no token). Akane Chat asks GitHub, not the chat window: the window's pages may connect to Akane Chat only (its CSP).
 * 0.9.7.3 (T218, the audit's A97-01): the chat window shows the title and the text exactly as GitHub's page of a new Issue gets
 * them (issueText: with the key, Yaori's version, and the note where a long report is cut), since the button sends them to GitHub
 * as that page's address; they are public only when the USER sends the Issue there. Yaori posts nothing itself.
 * T53 (Characters may write on Yaori's public GitHub, and only there): the same file is also a Character's post
 * there, a new Issue or a comment; a comment's heading is the page it goes to, kept only when it is a page of Yaori's public
 * repository (yaori-github.ts, the one rule the Character reads too): a post to any other page is refused, never kept or opened.
 */
import { withoutCredentials } from "./credential-text.ts";
import { SYNTHETIC_NOTICES } from "./synthetic-notices.ts"; // A592-04
import { KEY_CHARS } from "./error-notices.ts";
import { namesGithubPage, yaoriThreadUrl } from "./yaori-github.ts";

export const ISSUE_REPORT_FILE = "yaori-issue-report.md";
export const ISSUE_REPORT_MIME = "text/markdown";
/** A run of a USER's words this long or longer, found in a report as written, is taken out. */
export const MIN_QUOTED = 16;

export type PublicReportFacts = {
    /** Folders whose paths are taken out (the installation's root, the OS user's home). */
    folders: readonly { path: string; as: string }[];
    /** Names taken out (the OS user, the USERs, the chat's speakers); a name shorter than 2 characters is not looked for. */
    names: readonly string[];
    /** What the USERs said in the chat. */
    userTexts: readonly string[];
};

/** The report with what is personal taken out. */
export function scrubForPublic(text: string, facts: PublicReportFacts): string {
    let out = withoutUserWords(text, facts.userTexts);
    for (const folder of facts.folders) out = withoutFolder(out, folder.path, folder.as);
    out = withoutCredentials(out);
    for (const name of [...new Set(facts.names.map((item) => item.trim()))].filter((item) => item.length >= 2).sort((a, b) => b.length - a.length)) {
        out = out.replace(namePattern(name), "<name>");
        const inUrl = encodeURIComponent(name); // as a stack's file URL writes it (%20, %E3%82…)
        if (inUrl !== name) out = out.replace(new RegExp(escaped(inUrl), "giu"), "<name>");
    }
    return out;
}

/** A name written in letters with spaces between words is found as a whole word ("Ai" not in "maintain"); others anywhere (Japanese has no spaces). */
function namePattern(name: string): RegExp {
    return /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}\s'.-]+$/u.test(name)
        ? new RegExp(`(?<![\\p{L}\\p{N}])${escaped(name)}(?![\\p{L}\\p{N}])`, "giu")
        : new RegExp(escaped(name), "giu");
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** A folder's path, written with either slash, in any letter case (Windows), each name as written or as a file URL writes it, as `as`. */
function withoutFolder(text: string, folder: string, as: string): string {
    const trimmed = folder.replace(/[\\/]+$/u, "");
    if (trimmed.length < 2) return text;
    const pattern = trimmed.split(/[\\/]+/u).map((part) => `(?:${escaped(part)}|${escaped(encodeURIComponent(part))})`).join("[\\\\/]+");
    return text.replace(new RegExp(pattern, "giu"), as);
}

/** Every run of MIN_QUOTED or more characters of the report that a USER wrote in the chat, as "<the USER's words>". */
function withoutUserWords(text: string, userTexts: readonly string[]): string {
    const seen = new Set<string>();
    for (const said of userTexts) {
        const chars = Array.from(said);
        for (let at = 0; at + MIN_QUOTED <= chars.length; at++) seen.add(chars.slice(at, at + MIN_QUOTED).join(""));
    }
    if (!seen.size) return text;
    const chars = Array.from(text);
    const covered = new Array<boolean>(chars.length).fill(false);
    for (let at = 0; at + MIN_QUOTED <= chars.length; at++) {
        if (seen.has(chars.slice(at, at + MIN_QUOTED).join(""))) covered.fill(true, at, at + MIN_QUOTED);
    }
    let out = "";
    for (let at = 0; at < chars.length; at++) {
        if (!covered[at]) { out += chars[at]; continue; }
        out += "<the USER's words>";
        while (at + 1 < chars.length && covered[at + 1]) at++;
    }
    return out;
}

/** GitHub's links of a new Issue are kept to this length; a longer report is cut, and says so. */
export const MAX_ISSUE_URL = 8000;
const CUT_NOTE = "\n\n(The report was cut here: it is longer than a link to GitHub can carry.)";
const KEY = new RegExp(`\\b[0-9a-f]{${KEY_CHARS}}\\b`, "u");
/** A post: a new Issue (title and text), or (T53) a comment (`replyTo`: the page of Yaori's public repository; the title is empty). */
export type IssueReportText = { title: string; body: string; replyTo?: string };

/**
 * A report as kept: its first line (without the heading's #) is the title, the rest the report. Akane Chat kept only UTF-8 text
 * with words (independent-character-interface.ts placeIssueReport); a kept report that is not is an error (R10), never an empty report.
 */
export function readIssueReport(bytes: Uint8Array): IssueReportText {
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { throw new Error("A kept post to Yaori's GitHub cannot be read: it is not UTF-8 text."); }
    return reportOf(text, "A kept post to Yaori's GitHub cannot be read");
}
/**
 * The post a text holds. T53: a heading that names a page of GitHub is a comment on it, when it is a page of Yaori's public
 * repository; any other page is an error (`problem` says whose), never a title and never opened.
 */
function reportOf(text: string, problem: string): IssueReportText {
    const lines = text.replace(/\r\n?/gu, "\n").split("\n");
    const first = lines.findIndex((line) => line.trim() !== "");
    if (first < 0) throw new Error(`${problem}: it is empty.`);
    const title = lines[first]!.trim().replace(/^#+\s*/u, ""), body = lines.slice(first + 1).join("\n").trim();
    if (!namesGithubPage(title)) return { title, body };
    const replyTo = yaoriThreadUrl(title);
    if (!replyTo) throw new Error(`${problem}: it is a comment on ${title}, not on an Issue, a Discussion or a pull request of Yaori's public repository (the only one a Character writes on).`);
    if (!body) throw new Error(`${problem}: its comment on ${replyTo} has no text.`);
    return { title: "", body, replyTo };
}
/**
 * What is kept of a post a Character placed (independent-character-interface.ts placeIssueReport): the text with what is personal
 * taken out (scrubForPublic); a comment's page is checked first and kept as yaori-github.ts writes it (a name taken out is never
 * looked for in it). A post to a page that is not of Yaori's public repository is an error: it is not kept.
 */
export function keptPost(text: string, facts: PublicReportFacts): string {
    const report = reportOf(text, "A Character's post to GitHub is refused");
    // A592-04 (T53): a Synthetic's line is the product's, kept as it is (a name taken out is never looked for in it)
    const { body, notice } = noticeApart(report.body);
    const kept = (scrubbed: string): string => notice ? `${scrubbed.trimEnd()}\n\n${notice}\n` : scrubbed;
    return report.replyTo ? kept(`# ${report.replyTo}\n\n${scrubForPublic(body, facts)}\n`) : kept(scrubForPublic(notice ? `# ${report.title}\n\n${body}\n` : text, facts));
}
/**
 * A592-04 (the 0.9.59.2 audit, T53): the Synthetic's line a post ends with (the Character adds it: issue-report.ts postsToPlace), apart
 * from the text, so that taking out what is personal and cutting a long report to a link's length never take it ("": none).
 */
export function noticeApart(body: string): { body: string; notice: string } {
    const trimmed = body.trimEnd();
    const notice = Object.values(SYNTHETIC_NOTICES).find((line) => trimmed === line || trimmed.endsWith(`\n${line}`)) ?? "";
    return notice ? { body: trimmed.slice(0, trimmed.length - notice.length).trimEnd(), notice } : { body, notice: "" };
}
/** The error's key a report carries (error-notices.ts writes it for each error: `Report ID: <KEY_CHARS characters>`), or "". */
export function issueKeyOf(report: IssueReportText): string { return (`${report.title}\n${report.body}`.match(KEY) ?? [""])[0]!; }

const pageOf = (repository: string, text: IssueReportText): string => `https://github.com/${repository}/issues/new?${new URLSearchParams({ title: text.title, body: text.body })}`;
/**
 * The title and the text that GitHub's page of a new Issue gets: the title with the key, the report, and Yaori's version at the
 * end; a report too long for the page's address is cut, and says so. The chat window shows these (A97-01), the page gets these.
 */
export function issueText(repository: string, report: IssueReportText, version: string): IssueReportText {
    // A592-04 (T53): the Synthetic's line goes with the version at the end, never cut with the report
    const { body, notice } = noticeApart(report.body);
    const footer = `${notice ? `\n\n${notice}` : ""}\n\n---\nYaori ${version} (written by a Character of Yaori; the user read it before sending it)`;
    if (report.replyTo) return { title: "", body: `${body}${footer}`, replyTo: report.replyTo }; // T53: copied onto the page, not sent in an address
    const key = issueKeyOf(report);
    const title = key && !report.title.includes(key) ? `${report.title} [yaori-error ${key}]` : report.title;
    if (pageOf(repository, { title, body: `${body}${footer}` }).length <= MAX_ISSUE_URL) return { title, body: `${body}${footer}` };
    let chars = Array.from(body);
    while (chars.length && pageOf(repository, { title, body: `${chars.join("")}${CUT_NOTE}${footer}` }).length > MAX_ISSUE_URL) chars = chars.slice(0, Math.floor(chars.length * 0.9));
    return { title, body: `${chars.join("")}${CUT_NOTE}${footer}` };
}
/** GitHub's page of a new Issue with the report written in (issueText). */
export function newIssueUrl(repository: string, report: IssueReportText, version: string): string {
    return pageOf(repository, issueText(repository, report, version));
}

type SearchFetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
/** The Issue of the same error already there (its title has the key), or null: no key, none found, or GitHub did not answer. */
export async function existingIssueUrl(repository: string, report: IssueReportText, fetchImpl: SearchFetch = fetch): Promise<string | null> {
    const key = issueKeyOf(report);
    if (!key) return null;
    try {
        const response = await fetchImpl(`https://api.github.com/search/issues?${new URLSearchParams({ q: `repo:${repository} is:issue in:title ${key}` })}`,
            { headers: { Accept: "application/vnd.github+json", "User-Agent": "Yaori-issue-report" }, signal: AbortSignal.timeout(15_000) });
        if (!response.ok) return null;
        const items = (await response.json() as { items?: unknown }).items;
        const found = Array.isArray(items) ? items.find((item) => sameErrorIssue(item, key)) as { html_url: string } | undefined : undefined;
        return found?.html_url ?? null;
    } catch { return null; }
}
function sameErrorIssue(item: unknown, key: string): boolean {
    const issue = item as { title?: unknown; html_url?: unknown } | null;
    return typeof issue?.title === "string" && issue.title.includes(key) && typeof issue.html_url === "string" && issue.html_url.startsWith(`https://github.com/`);
}
/** What [Open as a GitHub Issue] opens: the Issue of the same error already there, else the page of a new one; T53: a comment's page. */
export async function issueReportLink(repository: string, report: IssueReportText, version: string, fetchImpl?: SearchFetch): Promise<string> {
    if (report.replyTo) return report.replyTo;
    return (await existingIssueUrl(repository, report, fetchImpl)) ?? newIssueUrl(repository, report, version);
}
