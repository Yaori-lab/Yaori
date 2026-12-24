import { canonicalReferenceUrl, isBibliographicIndex } from "./research-source-provenance.ts";
import { sourceMetadata } from "./source-metadata.ts";

/**
 * v0.8.13.40 (asked for by Characters): what kind of page a fetched Source was. The same site (PMC, Google
 * Scholar) serves the article itself, its abstract, a search page or an access-check screen, and only the first two say
 * anything about the work. Recorded on each fetched Source (metadata.pageKind) and shown with every check.
 * - access-check: a bot/connection check, block or error screen. Nothing is read from it (no Claims, no check).
 * - search: a search or results page. It is not read for a check (a page of hits neither confirms nor supports).
 * - bibliographic: a bibliographic index record (Google Scholar, Semantic Scholar, ResearchGate, ...).
 * - full-text / abstract: the work itself or its abstract.
 * - other: any other page. unknown: only the address is known (Sources recorded before v0.8.13.40).
 */
export type ResearchPageKind = "full-text" | "abstract" | "bibliographic" | "search" | "access-check" | "other" | "unknown";
export const RESEARCH_PAGE_KINDS: readonly ResearchPageKind[] = ["full-text", "abstract", "bibliographic", "search", "access-check", "other", "unknown"];

const ACCESS_CHECK_TEXT = new RegExp([
    "verify (?:that )?you are (?:a )?human", "are you a robot", "not a (?:ro)?bot", "making sure you(?:'|’)re not a bot",
    "checking (?:your|the|if the site connection is) (?:browser|connection|secure)", "connection (?:is being|was|needs to be) (?:verified|checked)",
    "verifying (?:you are human|your (?:browser|connection))", "unusual traffic", "automated queries", "captcha",
    "access (?:denied|to this page has been denied)", "attention required", "just a moment\\.\\.\\.", "please enable (?:javascript|cookies)",
    "(?:can(?:no|')t|unable to) process your request", "request (?:was )?(?:blocked|unsuccessful|rejected)", "too many requests",
    "(?:403|429|503) (?:forbidden|too many requests|service unavailable)", "temporarily unavailable", "service unavailable",
    "現在システムで処理を実行できません", "処理を実行できません", "ロボットではありません", "ロボットではない", "接続(?:を|の)?(?:確認|検証)して", "アクセス(?:が|を)?(?:拒否|制限)",
    "しばらく(?:時間をおいて|してから)(?:再度)?(?:お試し|アクセス)", "自動(?:化された)?(?:クエリ|アクセス)",
    // v0.8.13.41: cookie walls (PubMed's Japanese notice to enable cookies and reload).
    "(?:enable|allow|turn on) cookies", "cookies? (?:are|is) (?:disabled|required)", "Cookie\\s*(?:を|が)?(?:有効|許可|オン)",
].join("|"), "iu");
const SEARCH_PATH = /\/(?:search|results?|scholar|find|query)(?:[/?]|$)/iu;
const SEARCH_QUERY = /[?&](?:q|query|term|search|searchtext|keywords?|as_q|text)=/iu;
const FULL_TEXT_URL = /^https?:\/\/(?:www\.)?(?:pmc\.ncbi\.nlm\.nih\.gov\/articles\/PMC\d+|ncbi\.nlm\.nih\.gov\/pmc\/articles\/PMC\d+|europepmc\.org\/article\/PMC\/|arxiv\.org\/(?:pdf|html)\/)/iu;
const ABSTRACT_URL = /^https?:\/\/(?:pubmed\.ncbi\.nlm\.nih\.gov\/\d+|(?:www\.)?ncbi\.nlm\.nih\.gov\/pubmed\/\d+|europepmc\.org\/(?:abstract|article)\/MED\/|arxiv\.org\/abs\/)/iu;
const SECTION_HEADINGS = /(?:^|\n)\s*(?:#+\s*)?(?:\d+\.?\s*)?(introduction|background|methods?|materials and methods|results|discussion|conclusions?|references|bibliography|序論|はじめに|方法|結果|考察|結論|参考文献|引用文献|文献)\s*(?:\n|$)/giu;
const ABSTRACT_MARK = /\b(?:abstract|summary)\b|抄録|要旨|概要/iu;

function urlKind(locator: string | null | undefined): ResearchPageKind | null {
    const url = canonicalReferenceUrl(String(locator ?? ""));
    if (!url) return null;
    const parsed = new URL(url);
    if (SEARCH_PATH.test(parsed.pathname) || SEARCH_QUERY.test(parsed.search)) return "search";
    if (isBibliographicIndex(url)) return "bibliographic";
    return null;
}

/** The kind of a fetched page (content known), or from its address only (content null: search / bibliographic / unknown). */
export function classifyPageKind(locator: string | null | undefined, title: string | null | undefined, content: string | null | undefined): ResearchPageKind {
    const text = content == null ? null : String(content).normalize("NFKC");
    if (text !== null && accessCheckPage(title, text)) return "access-check";
    const byUrl = urlKind(locator);
    if (byUrl) return byUrl;
    if (text === null) return "unknown";
    return textKind(String(locator ?? ""), text);
}

/** 0.9.58.1 (T54, R24: classifyPageKind was 17; split by what each part decides): a fetched page that is only an access check (a short page that says so, or an empty one). */
function accessCheckPage(title: string | null | undefined, text: string): boolean {
    const head = `${String(title ?? "")}\n${text.slice(0, 6_000)}`;
    return (text.trim().length < 8_000 && ACCESS_CHECK_TEXT.test(head)) || !text.trim();
}

/** 0.9.58.1 (T54): the kind of a page's text, by its address, its headings and its length: full text, an abstract, or another page. */
function textKind(url: string, text: string): ResearchPageKind {
    const headings = new Set([...text.matchAll(SECTION_HEADINGS)].map((match) => match[1].toLowerCase())).size;
    if (FULL_TEXT_URL.test(url) && text.length >= 4_000) return "full-text";
    if (text.length >= 12_000 && headings >= 2) return "full-text";
    if (ABSTRACT_URL.test(url)) return "abstract";
    if (text.length < 12_000 && ABSTRACT_MARK.test(text.slice(0, 4_000))) return "abstract";
    return "other";
}

/**
 * The recorded kind of a Source (metadata.pageKind), else what its address alone tells. v0.8.22.34 (R10): the metadata is
 * read by its one reader (source-metadata.ts); metadata that cannot be read is an error naming the Source (it was "no kind
 * recorded", and the address alone decided).
 */
export function sourcePageKind(source: { id?: string; sourceType?: string; locator?: string | null; metadataJson?: string | null } | null | undefined): ResearchPageKind {
    return source ? pageKindOf(source.sourceType, source.locator, sourceMetadata(source)) : "unknown";
}
/** The kind recorded in a Source's metadata, else what its address alone tells. */
export function pageKindOf(sourceType: string | undefined, locator: string | null | undefined, metadata: Record<string, unknown> | null): ResearchPageKind {
    const recorded = metadata?.pageKind as ResearchPageKind;
    if (RESEARCH_PAGE_KINDS.includes(recorded)) return recorded;
    return sourceType === "web" ? (urlKind(locator) ?? "unknown") : "other";
}

/** A check reads only pages that can say something about the work: never an access-check screen or a search page. */
export function readableForCheck(kind: ResearchPageKind): boolean { return kind !== "access-check" && kind !== "search"; }

/**
 * v0.8.13.50: the kind of page as judged by the model that reads it (for a check or to learn
 * from it), in the same answer. The program's quick checks still come first (an obvious check screen is never sent to a
 * model). The model's judgement is used to stop reading a check or search screen, and to name a page the address and
 * quick checks left as "other" or "unknown"; a kind the program recognised from the address stays.
 */
export const AI_PAGE_KINDS = ["full-text", "abstract", "bibliographic", "search", "access-check", "other"] as const;
export type AiPageKind = typeof AI_PAGE_KINDS[number];
export function parseAiPageKind(value: unknown): AiPageKind | null {
    const kind = String(value ?? "").trim();
    return (AI_PAGE_KINDS as readonly string[]).includes(kind) ? kind as AiPageKind : null;
}
/** The kind to keep: the model's, unless the program already knew a more specific kind. */
export function mergedPageKind(programKind: ResearchPageKind, aiKind: AiPageKind | null): ResearchPageKind {
    if (!aiKind) return programKind;
    if (aiKind === "access-check" || aiKind === "search") return aiKind;
    return programKind === "other" || programKind === "unknown" ? aiKind : programKind;
}
export const PAGE_KIND_PROMPT = "Also judge pageKind of the page you read: full-text (the work itself), abstract, bibliographic (a catalogue or index record), search (a list of search results), access-check (a bot, connection, cookie, sign-in or error screen with no content), or other.";
