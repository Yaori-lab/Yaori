import { sourceMetadata } from "./source-metadata.ts";

/** R08: explicit documentary references, not a generic crawler or a truth oracle. */
export const REFERENCE_TRACE_VERSION = "r08-v1";
export type ExplicitReference = {
    url: string;
    kind: "citation" | "reprint";
    evidence: string;
};
export type ReferenceExtraction = {
    references: ExplicitReference[];
    unresolved: string[];
    truncated: boolean;
};
export type TracedReference = ExplicitReference & {
    status: "fetched" | "failed" | "pending" | "cycle";
    resolvedUrl?: string;
    error?: string;
    targetSourceId?: string;
    targetContentHash?: string;
};
export type SourceReferenceTrace = {
    version: typeof REFERENCE_TRACE_VERSION;
    documentUrl: string;
    observedAt: string;
    references: TracedReference[];
    unresolved: string[];
    truncated: boolean;
    primaryStatus: "unconfirmed";
    independence: "unknown";
};

const SOURCE_MARKER = /\b(?:sources?|references?|citation)\s*:|\b(?:according to|based on|reprinted from|republished from|originally published)\b|\u51fa\u5178|\u5f15\u7528\u5143|\u8ee2\u8f09\u5143|\u521d\u51fa|\u53c2\u8003\u6587\u732e|\u53c2\u8003\u8cc7\u6599|\u539f\u8ad6\u6587/iu;
const REPRINT_WORDS = /\b(?:reprinted from|republished from|originally published (?:at|in|on|by)|republication of)\b|\u8ee2\u8f09\u5143|\u521d\u51fa/iu;
const REFERENCE_REGION = /(?:^|[\s_-])(?:references?|sources?|bibliography|citations?|endnotes?|footnotes?)(?:$|[\s_-])/iu;

function entities(value: string): string {
    return value.replace(/&#(?:x([\da-f]+)|(\d+));?/giu, (all, hex: string, dec: string) => {
        const point = Number.parseInt(hex || dec, hex ? 16 : 10);
        return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : all;
    }).replace(/&(amp|lt|gt|quot|apos|nbsp);/giu, (_, name: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }[name.toLowerCase()]!));
}
function plain(value: string): string {
    return entities(value.replace(/<[^>]*>/gu, " ")).replace(/\s+/gu, " ").trim();
}
function attrs(tag: string): Record<string, string> {
    const result: Record<string, string> = Object.create(null);
    const text = tag.replace(/^<\/?[\w:-]+/u, "");
    for (const m of text.matchAll(/([^\s=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s<>]+)))?/gu)) {
        const key = m[1]!.toLowerCase();
        if (!(key in result)) result[key] = entities(m[2] ?? m[3] ?? m[4] ?? "");
    }
    return result;
}
export function canonicalReferenceUrl(raw: string, base?: string): string | null {
    if (!raw || /[\u0000-\u0020\u007f]/u.test(raw.trim()) || raw.trim().startsWith("#")) return null;
    try {
        const url = new URL(raw.trim(), base);
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
        url.hash = "";
        return url.href.length <= 2048 ? url.href : null;
    } catch { return null; }
}

/** References are taken from actual links/DOIs and nearby attribution, never synthesized by an LLM. */
export function extractExplicitReferences(document: string, documentUrl: string, html: boolean): ReferenceExtraction {
    const found: FoundReferences = { documentUrl, references: [], unresolved: [], truncated: false, seen: new Set() };
    if (html) htmlReferences(document, found); else textReferences(document, found);
    return { references: found.references, unresolved: [...new Set(found.unresolved)], truncated: found.truncated };
}

/** v0.8.22.90 (R24, T54: extractExplicitReferences, 60, by its parts): what a document's references are gathered into. */
type FoundReferences = { documentUrl: string; references: ExplicitReference[]; unresolved: string[]; truncated: boolean; seen: Set<string> };
/** An open element of an HTML document: its name, whether it is a references region, and where its content starts. */
type OpenElement = { name: string; reference: boolean; start: number };
/** Reading an HTML document tag by tag: the cleaned text, the open elements, and whether a references heading is in force. */
type HtmlWalk = { cleaned: string; stack: OpenElement[]; headingReference: boolean; headingLevel: number };

const DOI_REFERENCE = /\bdoi\s*:\s*(10\.\d{4,9}\/[^\s<>"']+)/giu;
const VOID_ELEMENTS = ["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"];

/**
 * An entry with no usable link, kept as unresolved, not guessed as a primary source. v0.8.23.4.3 (T87, R27): every entry,
 * each whole (until then 32 at most, each cut at 600 characters).
 */
function keepUnresolved(found: FoundReferences, text: string): void {
    if (text) found.unresolved.push(text);
}
/** The doi.org address of an explicit DOI identifier (its trailing punctuation left out). */
function doiUrl(match: RegExpMatchArray): string {
    return `https://doi.org/${match[1]!.replace(/[.,;]+$/u, "")}`;
}

/**
 * One reference found: kept when its context names it a source (or `forceCitation`), each address and kind once. v0.8.23.4.4
 * (T87, R27): every reference, its evidence (the words around the link) whole (until then 128 references, the evidence cut at 600).
 */
function addReference(found: FoundReferences, raw: string, context: string, forceCitation = false, quotedFragment = false): void {
    if (raw.trim().startsWith("#")) return;
    const evidence = plain(context);
    if (!forceCitation && !SOURCE_MARKER.test(evidence) && !/^(?:sources?|references?|citation)$/iu.test(evidence)) return;
    const url = canonicalReferenceUrl(raw, found.documentUrl);
    if (!url) { keepUnresolved(found, evidence); return; }
    const kind = !quotedFragment && REPRINT_WORDS.test(evidence) ? "reprint" : "citation";
    const key = `${url}\n${kind}`;
    if (found.seen.has(key)) return;
    found.seen.add(key);
    found.references.push({ url, kind, evidence });
}

/** The references of an HTML document: its links, quotations and bibliography entries, then the explicit DOIs in its text. */
function htmlReferences(document: string, found: FoundReferences): void {
    // Ignore executable/inert/navigation content. Not a browser DOM or a site-wide link scraper.
    const cleaned = document.replace(/<!--[\s\S]*?(?:-->|$)/gu, " ")
        .replace(/<(script|style|noscript|template|nav|form)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/giu, " ");
    const walk: HtmlWalk = { cleaned, stack: [], headingReference: false, headingLevel: 7 };
    for (const match of cleaned.matchAll(/<\/?[a-z][^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*>/giu)) htmlTag(walk, match[0], match.index!, found);
    // Explicit DOI identifiers in citation text can be resolved without guessing a URL.
    for (const match of plain(cleaned).matchAll(DOI_REFERENCE)) addReference(found, doiUrl(match), match[0], true);
}

/** The lower-case name of a tag. */
function tagName(tag: string): string {
    return /^<\/?([\w:-]+)/u.exec(tag)?.[1]?.toLowerCase() ?? "";
}

/** One tag of an HTML document: an element closed, or one opened with what it says of references. */
function htmlTag(walk: HtmlWalk, tag: string, pos: number, found: FoundReferences): void {
    const name = tagName(tag);
    if (tag.startsWith("</")) { closeElement(walk.stack, name); return; }
    const attr = attrs(tag);
    if (/^h[1-6]$/u.test(name)) noteHeading(walk, name, pos + tag.length);
    const inReferences = walk.headingReference || walk.stack.some((v) => v.reference);
    if ((name === "blockquote" || name === "q") && attr.cite) quotationReference(walk, name, pos, pos + tag.length, attr.cite, found);
    if (name === "a" && attr.href) anchorReference(walk, pos, pos + tag.length, attr, inReferences, found);
    if ((name === "p" || name === "li") && inReferences) bibliographyEntry(walk, name, pos + tag.length, found);
    openElement(walk.stack, name, tag, pos + tag.length, attr);
}

/** A closing tag: the element and those opened inside it are closed. */
function closeElement(stack: OpenElement[], name: string): void {
    const at = stack.map((v) => v.name).lastIndexOf(name);
    if (at >= 0) stack.splice(at);
}
/** An element that has content: open until it is closed (256 at most). */
function openElement(stack: OpenElement[], name: string, tag: string, start: number, attr: Record<string, string>): void {
    if (/\/>$/u.test(tag) || VOID_ELEMENTS.includes(name) || stack.length >= 256) return;
    stack.push({ name, reference: REFERENCE_REGION.test(`${attr.id ?? ""} ${attr.class ?? ""}`) || attr.role === "doc-bibliography", start });
}

/** A heading: a references heading puts what follows in references, until a heading of its level or higher. */
function noteHeading(walk: HtmlWalk, name: string, start: number): void {
    const end = walk.cleaned.indexOf(`</${name}`, start);
    const text = plain(walk.cleaned.slice(start, end < 0 ? start : end));
    const level = Number(name[1]);
    if (level <= walk.headingLevel) walk.headingReference = false;
    if (/^(?:sources?|references?|bibliography|citations?|参考文献|出典)\s*[:：]?$/iu.test(text)) { walk.headingReference = true; walk.headingLevel = level; }
}

/** A quotation's cite address, with what it quotes as its context. */
function quotationReference(walk: HtmlWalk, name: string, pos: number, start: number, cite: string, found: FoundReferences): void {
    const end = walk.cleaned.indexOf(`</${name}`, start);
    addReference(found, cite, walk.cleaned.slice(start, end < 0 ? start + 600 : Math.min(end, pos + 1000)), true, true);
}

/** A link: a reference when its context names a source or it is explicitly one (in references, a cite, a bibliographic role, a DOI). */
function anchorReference(walk: HtmlWalk, pos: number, start: number, attr: Record<string, string>, inReferences: boolean, found: FoundReferences): void {
    if (/\b(?:license|privacy-policy|terms-of-service|tag|author)\b/u.test(attr.rel ?? "")) return;
    const explicit = inReferences || walk.stack.some((v) => v.name === "cite") || /\bdoc-biblioref\b/u.test(attr.role ?? "")
        || /\bcitation\b/u.test(attr.itemprop ?? "") || /^https?:\/\/(?:dx\.)?doi\.org\//iu.test(attr.href!);
    addReference(found, attr.href!, anchorContext(walk, pos, start), explicit);
}
/** A link's context: the text before it in its paragraph (300 characters at most), its label, and the text after it (300). */
function anchorContext(walk: HtmlWalk, pos: number, start: number): string {
    const { cleaned, stack } = walk;
    const end = cleaned.indexOf("</a", start);
    const label = plain(cleaned.slice(start, end < 0 ? start : end));
    const parent = [...stack].reverse().find((v) => ["p", "li", "dd", "div", "cite"].includes(v.name));
    const before = plain(cleaned.slice(Math.max(parent?.start ?? pos, pos - 300), pos));
    const afterEnd = cleaned.indexOf("</", end < 0 ? start : end + 4);
    const after = plain(cleaned.slice(end < 0 ? start : end + 4, afterEnd < 0 ? (end + 4) : Math.min(afterEnd, end + 304)));
    return `${before} ${label} ${after}`;
}

/** An entry of a references region without a link or an address: kept as unresolved. */
function bibliographyEntry(walk: HtmlWalk, name: string, start: number, found: FoundReferences): void {
    const end = walk.cleaned.indexOf(`</${name}`, start);
    const entry = walk.cleaned.slice(start, end < 0 ? start : end);
    if (entry && !/<a\b/iu.test(entry) && !/https?:\/\/|\b10\.\d{4,9}\//iu.test(entry)) keepUnresolved(found, plain(entry));
}

/** The references of a plain-text document: the lines of its bibliography and the lines that name a source. */
function textReferences(document: string, found: FoundReferences): void {
    let bibliography = false;
    for (const line of document.split(/\r?\n/u)) {
        if (/^\s*(?:#{1,6}\s*)?(?:references|sources|bibliography|参考文献|出典)\s*[:：]?\s*$/iu.test(line)) { bibliography = true; continue; }
        if (/^#{1,6}\s/u.test(line)) bibliography = false;
        if (bibliography || SOURCE_MARKER.test(line)) textLine(found, line);
    }
}
/** One such line: its addresses and DOIs, or the line itself as unresolved when it has none. */
function textLine(found: FoundReferences, line: string): void {
    const urls = [...line.matchAll(/https?:\/\/[^\s<>"'\]]+/giu)];
    for (const match of urls) addReference(found, match[0].replace(/[).,;]+$/u, ""), line, true);
    for (const match of line.matchAll(DOI_REFERENCE)) addReference(found, doiUrl(match), line, true);
    if (!urls.length && !/\bdoi\s*:\s*10\.\d{4,9}\//iu.test(line)) keepUnresolved(found, line.trim());
}

/**
 * The reference trace recorded in a Source's metadata. v0.8.22.34 (R10): the metadata is read by its one reader
 * (source-metadata.ts); metadata that cannot be read is an error naming the Source (it was "no trace", inside a catch that
 * also hid any other error). `sourceId` is said in that error.
 */
export function readReferenceTrace(metadataJson: string | null | undefined, sourceId?: string): SourceReferenceTrace | null {
    return referenceTraceOf(sourceMetadata({ id: sourceId, metadataJson })?.referenceTrace);
}
/** The reference trace of a Source's record, from its metadata as it was read (source-metadata.ts: once for the record). */
export function sourceReferenceTrace(source: { id?: string; metadataJson?: string | null }): SourceReferenceTrace | null {
    return referenceTraceOf(sourceMetadata(source)?.referenceTrace);
}
/** Whether a value has the parts every trace of this version has (its lists, the page it was read on, when). */
function hasTraceParts(value: Record<string, unknown>): value is Record<string, unknown> & { references: unknown[]; unresolved: unknown[]; documentUrl: string; observedAt: string } {
    return value.version === REFERENCE_TRACE_VERSION && Array.isArray(value.references) && Array.isArray(value.unresolved)
        && typeof value.documentUrl === "string" && Boolean(canonicalReferenceUrl(value.documentUrl))
        && typeof value.observedAt === "string" && Number.isFinite(Date.parse(value.observedAt));
}
/** The parts a traced reference may have beside its address, kind, status and evidence. */
function referenceExtras(item: Record<string, unknown>): Partial<TracedReference> {
    const extras: Partial<TracedReference> = {};
    if (typeof item.resolvedUrl === "string" && canonicalReferenceUrl(item.resolvedUrl)) extras.resolvedUrl = canonicalReferenceUrl(item.resolvedUrl)!;
    if (typeof item.error === "string") extras.error = item.error; // v0.8.23.4.3 (T87, R10, R27): whole (until then cut at 2,000 characters)
    if (typeof item.targetSourceId === "string") extras.targetSourceId = item.targetSourceId.slice(0, 80);
    if (typeof item.targetContentHash === "string" && /^[a-f0-9]{64}$/u.test(item.targetContentHash)) extras.targetContentHash = item.targetContentHash;
    return extras;
}
/** One reference of a trace; none for an item that is not one (its address, kind, status or evidence is not what a trace holds). */
function tracedReference(value: unknown): TracedReference[] {
    const item = (value ?? {}) as Record<string, unknown>;
    if (typeof item.url !== "string" || !canonicalReferenceUrl(item.url) || typeof item.evidence !== "string"
        || !["citation", "reprint"].includes(item.kind as string) || !["fetched", "failed", "pending", "cycle"].includes(item.status as string)) return [];
    return [{ url: canonicalReferenceUrl(item.url)!, kind: item.kind as TracedReference["kind"], status: item.status as TracedReference["status"], evidence: item.evidence, ...referenceExtras(item) }];
}
/**
 * A reference trace as metadata holds it (metadata.referenceTrace), or as it is given to be recorded; none for a value that is not a
 * trace of this version. v0.8.23.4.3 (T87; R10 nothing is cut when it is read, R27 nor when it is recorded): every reference with its
 * evidence and error and every unresolved entry, whole (until then 128 references, evidence 600 and an error 2,000 characters,
 * 32 unresolved entries of 600 characters). `truncated` is what was recorded: the references a page had beyond those it kept.
 */
export function referenceTraceOf(held: unknown): SourceReferenceTrace | null {
    const value = (held ?? {}) as Record<string, unknown>;
    if (typeof value !== "object" || !hasTraceParts(value)) return null;
    return { version: REFERENCE_TRACE_VERSION, documentUrl: canonicalReferenceUrl(value.documentUrl)!, observedAt: value.observedAt,
        references: value.references.flatMap(tracedReference),
        unresolved: value.unresolved.filter((v): v is string => typeof v === "string"),
        truncated: Boolean(value.truncated),
        primaryStatus: "unconfirmed", independence: "unknown" };
}

/** Known reprint/attribution connections are grouped; no URL/domain proves independence. */
export function sourceOriginGroups(sources: Array<{ id: string; sourceType: string; locator?: string | null; metadataJson?: string | null }>): Map<string, string> {
    const parents = new Map<string, string>();
    const find = (key: string): string => {
        let root = key;
        while (parents.has(root) && parents.get(root) !== root) root = parents.get(root)!;
        let cursor = key;
        while (parents.has(cursor) && parents.get(cursor) !== root) { const next = parents.get(cursor)!; parents.set(cursor, root); cursor = next; }
        return root;
    };
    const join = (a: string, b: string): void => { const left = find(a), right = find(b); if (left !== right) parents.set(left > right ? left : right, left > right ? right : left); };
    const keyFor = (s: typeof sources[number]) => s.locator ? `${s.sourceType}\n${canonicalReferenceUrl(s.locator) ?? s.locator}` : `id\n${s.id}`;
    for (const source of sources) {
        const key = keyFor(source); const trace = sourceReferenceTrace(source);
        if (!trace) continue;
        for (const link of trace.references) {
            // A bibliography citation is not proof that ALL original work was copied.
            if (link.kind !== "reprint" || link.status !== "fetched") continue;
            const target = canonicalReferenceUrl(link.resolvedUrl ?? link.url);
            if (target) join(key, `web\n${target}`);
        }
    }
    return new Map(sources.map((s) => [s.id, find(keyFor(s))]));
}

/**
 * v0.8.13.36: the site a web Source belongs to (its registrable domain, roughly: "pubmed.ncbi.nlm.nih.gov" and
 * "pmc.ncbi.nlm.nih.gov" are both "nih.gov"; "www.example.co.jp" is "example.co.jp"). Pages of one site are one origin
 * when support is counted. null for a Source without a web address.
 */
const SECOND_LEVEL_LABELS = new Set(["ac", "co", "com", "edu", "go", "gov", "gr", "lg", "ne", "net", "or", "org", "mil", "ed"]);
/**
 * v0.8.13.38: bibliographic index / aggregator sites. They pass the same bibliographic records around (often without
 * saying where from), so they are all one origin ("bibliographic-index"), and a page of theirs counts neither as
 * independent support nor as confirmation in the original work: the publisher, DOI or PubMed record is the original.
 */
const BIBLIOGRAPHIC_INDEX_HOSTS = [/^scholar\.google\.[a-z.]+$/u, /(^|\.)semanticscholar\.org$/u, /(^|\.)researchgate\.net$/u,
    /(^|\.)academia\.edu$/u, /(^|\.)scite\.ai$/u, /(^|\.)connectedpapers\.com$/u, /(^|\.)dimensions\.ai$/u, /(^|\.)lens\.org$/u,
    /(^|\.)openalex\.org$/u, /(^|\.)citeseerx\.ist\.psu\.edu$/u, /(^|\.)paperity\.org$/u, /(^|\.)scilit\.com$/u];
export const BIBLIOGRAPHIC_INDEX_SITE = "bibliographic-index";
export function isBibliographicIndex(locator: string | null | undefined): boolean {
    const url = canonicalReferenceUrl(String(locator ?? ""));
    if (!url) return false;
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./u, "").replace(/\.$/u, "");
    return BIBLIOGRAPHIC_INDEX_HOSTS.some((pattern) => pattern.test(host));
}

export function sourceSite(locator: string | null | undefined): string | null {
    const url = canonicalReferenceUrl(String(locator ?? ""));
    if (!url) return null;
    if (isBibliographicIndex(url)) return BIBLIOGRAPHIC_INDEX_SITE;
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./u, "").replace(/\.$/u, "");
    if (/^[\d.]+$/u.test(host) || host.includes(":") || !host.includes(".")) return host;
    const labels = host.split(".");
    const keep = labels.length >= 3 && labels.at(-1)!.length === 2 && SECOND_LEVEL_LABELS.has(labels.at(-2)!) ? 3 : 2;
    return labels.slice(-keep).join(".");
}

/**
 * v0.8.13.36: whether a Source can count as an origin independent of a Claim's original Sources. Before, any Source that
 * carried a reference trace (every page autonomous research fetches) was never independent, so autonomous research could
 * never support a Claim and its knowledge stayed at 0.30. Still conservative; independent only when, as far as can be
 * observed, it does not come from the same place:
 * - it is not one of the original Sources, and not on the same site as any of them;
 * - its explicit references (citations, reprints, whatever their fetch status) point neither to an original Source nor
 *   to an original Source's site;
 * - it is not grouped with an original Source by a known reprint (sourceOriginGroups);
 * - v0.8.13.46 (asked by a Character): it is not where an original Source says it came from (an original's explicit
 *   reference, citation or reprint, points to it): a column's own source agreeing with the column is the same lineage.
 * Copying without attribution cannot be observed; that is why one site counts once and the result stays below "high"
 * until several sites agree (verificationSummary).
 */
/**
 * v0.8.13.47 (asked for by a Character): why a checked Source is not independent of the Claim's original Sources, so the
 * record shows which pages were joined into one lineage, the wording that decided it, on which page it was written and
 * in which direction. null: independent.
 */
export type LineageNote = {
    reason: "bibliographic-index" | "is-original" | "same-site" | "cites-original" | "original-cites-it" | "reprint-group"
        // v0.8.13.48: judged by the evaluator from the content (its quote found in what it was shown); "independent" is a
        // record of the evaluator's reading only.
        | "ai-from-original" | "ai-original-from-this" | "ai-same-publisher" | "independent"
        // v0.8.13.53: another page of the same work (its DOI, PubMed, PMC or publisher page, another edition).
        | "same-work";
    /** The original Source's address it is joined with. */
    with: string | null;
    /** The wording that decided it (a citation or reprint line), when there is one. */
    evidence?: string;
    /** On which page that wording is written: this checked page, or the original. */
    writtenOn?: "this" | "original";
    /** v0.8.13.48: the evaluator's own reading (kept also when it was not used). */
    ai?: { judgement: string; quote: string | null; quoteOn: "this" | "original" | null; verified: boolean; modelId: string; originHadContent?: "yes" | "no" | "unclear" };
};
type LineageSource = { id: string; sourceType: string; locator?: string | null; metadataJson?: string | null };
type LineageOriginals = ReadonlyArray<LineageSource>;

/** Whether two Sources are the same Source: the same type and address when both have one, else the same id. */
function isSameSource(a: LineageSource, b: LineageSource): boolean {
    return (a.locator && b.locator)
        ? a.sourceType === b.sourceType && (canonicalReferenceUrl(a.locator) ?? a.locator) === (canonicalReferenceUrl(b.locator) ?? b.locator)
        : a.id === b.id;
}

/** The checked Source is one of the originals, or on the same site as one of them. */
function sameSourceOrSite(source: LineageSource, originals: LineageOriginals): LineageNote | null {
    const same = originals.find((original) => isSameSource(source, original));
    if (same) return { reason: "is-original", with: same.locator ?? null };
    const site = sourceSite(source.locator);
    const sameSite = site ? originals.find((original) => sourceSite(original.locator) === site) : undefined;
    return sameSite ? { reason: "same-site", with: sameSite.locator ?? null } : null;
}

/** The original a reference target of the checked Source points to: its address, or else its site. */
function originalAtTarget(target: string, originals: LineageOriginals, originalSites: ReadonlySet<string>): LineageSource | undefined {
    const targetSite = sourceSite(target);
    return originals.find((item) => canonicalReferenceUrl(String(item.locator ?? "")) === target)
        ?? (targetSite && originalSites.has(targetSite) ? originals.find((item) => sourceSite(item.locator) === targetSite) : undefined);
}

/** The checked Source's explicit references point to an original Source or its site. */
function citesOriginal(source: LineageSource, originals: LineageOriginals): LineageNote | null {
    const originalSites = new Set(originals.map((original) => sourceSite(original.locator)).filter((value): value is string => Boolean(value)));
    const trace = readReferenceTrace(source.metadataJson);
    for (const link of trace?.references ?? []) {
        for (const target of [link.url, link.resolvedUrl]) {
            if (!target) continue;
            const original = originalAtTarget(target, originals, originalSites);
            if (original) return { reason: "cites-original", with: original.locator ?? null, evidence: link.evidence.slice(0, 300), writtenOn: "this" };
        }
    }
    return null;
}

/** The reference line of one original that points to the given address, if any. */
function referenceTo(sourceUrl: string, original: LineageSource): TracedReference | undefined {
    return readReferenceTrace(original.metadataJson)?.references
        .find((link) => [link.url, link.resolvedUrl].some((target) => target && (canonicalReferenceUrl(target) ?? target) === sourceUrl));
}

/** v0.8.13.47 (asked by a Character): the checked Source is where an original Source says it came from. */
function originalCitesIt(source: LineageSource, originals: LineageOriginals): LineageNote | null {
    const sourceUrl = canonicalReferenceUrl(String(source.locator ?? ""));
    if (!sourceUrl) return null;
    for (const original of originals) {
        const link = referenceTo(sourceUrl, original);
        if (link) return { reason: "original-cites-it", with: original.locator ?? null, evidence: link.evidence.slice(0, 300), writtenOn: "original" };
    }
    return null;
}

/** The checked Source is grouped with an original Source by a known reprint (sourceOriginGroups). */
function reprintGroup(source: LineageSource, originals: LineageOriginals): LineageNote | null {
    const groups = sourceOriginGroups([source, ...originals]);
    const group = groups.get(source.id);
    const grouped = originals.find((original) => groups.get(original.id) === group);
    return grouped ? { reason: "reprint-group", with: grouped.locator ?? null } : null;
}

export function lineageWithOriginals(source: LineageSource, originals: LineageOriginals): LineageNote | null {
    // v0.8.13.38: a bibliographic index page is never independent support (see isBibliographicIndex).
    if (isBibliographicIndex(source.locator)) return { reason: "bibliographic-index", with: null };
    if (originals.length === 0) return null;
    return sameSourceOrSite(source, originals) ?? citesOriginal(source, originals)
        ?? originalCitesIt(source, originals) ?? reprintGroup(source, originals);
}
