import { canonicalReferenceUrl } from "./research-source-provenance.ts";

/**
 * v0.8.13.53: when two things are the same. Before, a Source was its exact URL plus a hash of
 * the fetched text, and a Claim was its exact text from that one Source, so:
 * - the same page fetched again (an advert or a date had changed) became a new Source and was read again in full;
 * - a PDF became a new Source on every reading (what is stored is the reading model's notes, never the same twice);
 * - one paper reached through its DOI, PubMed, PMC, Europe PMC, the publisher or arXiv (v1, v2, abs, html, pdf) was
 *   several unrelated Sources, and could even count as independent support for itself;
 * - the same fact written with one character of difference was a new Claim.
 * The keys here decide sameness in one place. They only ever join things; nothing here splits what was joined before.
 */

/** Query parameters that only track how a page was reached; they never change what the page is. */
const TRACKING_PARAMS = /^(?:utm_[a-z_]+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|ref_src|ref_url|ved|ei|usg|oq|gs_lcp|sclient|_ga|_gl|_hsenc|_hsmi|igshid|spm|scm|jsessionid|phpsessid|sessionid)$/iu;

/**
 * The URL key of a page: what makes two addresses one page. http/https, "www."/"m."/"amp.", a trailing slash,
 * index.html, letter case of the host, the order of query parameters and tracking parameters do not make a new page.
 */
export function urlKey(raw: string | null | undefined): string | null {
    const canonical = canonicalReferenceUrl(String(raw ?? ""));
    if (!canonical) return null;
    const url = new URL(canonical);
    const host = url.hostname.toLowerCase().replace(/\.$/u, "").replace(/^(?:www\d?|m|mobile|amp)\./u, "");
    let pathname = url.pathname.replace(/\/(?:index|default)\.(?:html?|php|aspx?)$/iu, "/").replace(/\/amp\/?$/u, "/");
    if (pathname.length > 1) pathname = pathname.replace(/\/+$/u, "");
    try { pathname = decodeURI(pathname); } catch { /* keep as is */ }
    const params = [...url.searchParams.entries()].filter(([name]) => !TRACKING_PARAMS.test(name))
        .sort(([a, av], [b, bv]) => a.localeCompare(b, "en") || av.localeCompare(bv, "en"));
    const query = params.length ? `?${params.map(([name, value]) => `${name}=${value}`).join("&")}` : "";
    const port = url.port ? `:${url.port}` : "";
    return `${host}${port}${pathname || "/"}${query}`;
}

export type WorkIdentifiers = { doi?: string; pmid?: string; pmcid?: string; arxiv?: string; isbn?: string };

/**
 * A DOI in its comparable form: lower case, no "doi:" or resolver prefix, no trailing punctuation. Parentheses inside a
 * DOI belong to it ("10.5555/S0000-0000(20)00001-5", "10.5555/(SICI)0000-…"); only an unbalanced closing one at the end
 * is sentence punctuation. A DOI ends at spacing, quotes, angle brackets, and Japanese/Chinese text or punctuation.
 */
export function normalizeDoi(raw: string | null | undefined): string | null {
    let text = String(raw ?? "").trim();
    try { text = decodeURIComponent(text); } catch { /* keep as is */ }
    const start = /10\.\d{4,9}\//u.exec(text);
    if (!start) return null;
    // "<" and ">" belong to a SICI DOI ("…<1661::AID-XYZ968>3.0.CO;2-2"), where a digit follows them.
    let doi = /^(?:[^\s"'<>{}\u3000-\u303f\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]|[<>](?=\d))+/u.exec(text.slice(start.index))?.[0] ?? "";
    for (let next = withoutEndPunctuation(doi); next !== doi; next = withoutEndPunctuation(doi)) doi = next;
    return /^10\.\d{4,9}\/.+/u.test(doi) ? doi.toLowerCase() : null;
}
/** A DOI without the sentence punctuation at its end: trailing ".,;:" and one unbalanced closing parenthesis or bracket. */
function withoutEndPunctuation(doi: string): string {
    const trimmed = doi.replace(/[.,;:]+$/u, "");
    const count = (pattern: RegExp): number => (trimmed.match(pattern) ?? []).length;
    if (trimmed.endsWith(")") && count(/\)/gu) > count(/\(/gu)) return trimmed.slice(0, -1);
    if (trimmed.endsWith("]") && count(/\]/gu) > count(/\[/gu)) return trimmed.slice(0, -1);
    return trimmed;
}
function normalizeIsbn(raw: string): string | null {
    const digits = raw.replace(/[^0-9Xx]/gu, "").toUpperCase();
    if (digits.length === 13 && /^\d{13}$/u.test(digits)) return digits;
    if (digits.length !== 10 || !/^\d{9}[\dX]$/u.test(digits)) return null;
    // ISBN-10 → ISBN-13, so both spellings of one book are one key.
    const core = `978${digits.slice(0, 9)}`;
    const sum = [...core].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
    return `${core}${(10 - (sum % 10)) % 10}`;
}

/** The DOI in an address: a doi.org path, a publisher's /doi/… path, else a ?doi= parameter. */
function doiFromUrl(url: URL, host: string, path: string): string | undefined {
    const inPath = /^(?:dx\.)?doi\.org$/u.test(host) ? null : /\/(?:doi(?:\/(?:abs|full|pdf|epdf|book))?|article(?:s)?\/doi)\/(10\.\d{4,9}\/.+)$/iu.exec(path);
    const fromPath = /^(?:dx\.)?doi\.org$/u.test(host) ? normalizeDoi(path) : inPath ? normalizeDoi(inPath[1]) : null;
    if (fromPath) return fromPath;
    const doiParam = url.searchParams.get("doi");
    return doiParam ? normalizeDoi(doiParam) ?? undefined : undefined;
}

/** PubMed's and PubMed Central's numbers in an address (PMC only on NCBI's and Europe PMC's hosts). */
function pubmedIdsFromUrl(ids: WorkIdentifiers, host: string, path: string): void {
    const pmid = /^(?:pubmed\.ncbi\.nlm\.nih\.gov\/|ncbi\.nlm\.nih\.gov\/pubmed\/|europepmc\.org\/(?:abstract|article)\/med\/)(\d{1,9})\b/iu.exec(`${host}${path}`);
    if (pmid) ids.pmid = pmid[1];
    const pmc = /\b(PMC\d{3,9})\b/iu.exec(`${host}${path}`);
    if (pmc && /(?:ncbi\.nlm\.nih\.gov|europepmc\.org)$/u.test(host)) ids.pmcid = pmc[1]!.toUpperCase();
}

/** An arXiv paper (any version or representation) and an ISBN written in an address. */
function arxivAndIsbnFromUrl(ids: WorkIdentifiers, host: string, path: string): void {
    const arxiv = /^(?:export\.)?arxiv\.org$/u.test(host) ? /^\/(?:abs|pdf|html|format)\/((?:\d{4}\.\d{4,5})|(?:[a-z-]+(?:\.[A-Z]{2})?\/\d{7}))(?:v\d+)?(?:\.pdf)?\/?$/iu.exec(path) : null;
    if (arxiv) ids.arxiv = arxiv[1]!.toLowerCase();
    const isbn = /\/isbn[/:=]?([0-9Xx-]{10,17})(?:[/?]|$)/iu.exec(path);
    if (isbn) { const value = normalizeIsbn(isbn[1]!); if (value) ids.isbn = value; }
}

/** The identifiers an address names (nothing for an address that is not a reference's). */
function identifiersFromLocator(ids: WorkIdentifiers, locator: string | null | undefined): void {
    const canonical = canonicalReferenceUrl(String(locator ?? ""));
    if (!canonical) return;
    const url = new URL(canonical);
    const host = url.hostname.toLowerCase().replace(/^www\./u, "");
    let path = url.pathname;
    try { path = decodeURIComponent(path); } catch { /* keep as is */ }
    ids.doi = doiFromUrl(url, host, path);
    pubmedIdsFromUrl(ids, host, path);
    arxivAndIsbnFromUrl(ids, host, path);
}

/** The DOI and PMID printed in the head of a page (its own header, never a reference list further down), where the address gave none. */
function doiAndPmidFromHead(ids: WorkIdentifiers, head: string): void {
    if (!ids.doi) { const doi = /\b(?:doi|DOI)\s*[:：]?\s*(10\.\d{4,9}\/\S+)/u.exec(head) ?? /https?:\/\/(?:dx\.)?doi\.org\/(10\.\d{4,9}\/\S+)/iu.exec(head); if (doi) ids.doi = normalizeDoi(doi[1]) ?? undefined; }
    if (!ids.pmid) { const pmid = /\bPMID\s*[:：]?\s*(\d{1,9})\b/u.exec(head); if (pmid) ids.pmid = pmid[1]; }
}

/** The PMCID and ISBN printed in the head of a page, where the address gave none. */
function pmcidAndIsbnFromHead(ids: WorkIdentifiers, head: string): void {
    if (!ids.pmcid) { const pmc = /\bPMCID\s*[:：]?\s*(PMC\d{3,9})\b/iu.exec(head); if (pmc) ids.pmcid = pmc[1]!.toUpperCase(); }
    if (!ids.isbn) { const isbn = /\bISBN(?:-1[03])?\s*[:：]?\s*([0-9Xx][0-9Xx -]{8,16}[0-9Xx])\b/u.exec(head); if (isbn) { const value = normalizeIsbn(isbn[1]!); if (value) ids.isbn = value; } }
}

/**
 * The identifiers of the work a page is, from its address (and, when given, the first part of its text: a DOI or PMID
 * printed on the page). arXiv versions (v1, v2) and representations (abs, html, pdf) are one work.
 * v0.8.22.106 (T54: it was one function of 32): the address's identifiers and the page head's are read by the functions above.
 */
export function workIdentifiers(locator: string | null | undefined, text?: string | null): WorkIdentifiers {
    const ids: WorkIdentifiers = {};
    identifiersFromLocator(ids, locator);
    if (text) {
        const head = String(text).slice(0, 2_000).normalize("NFKC");
        doiAndPmidFromHead(ids, head);
        pmcidAndIsbnFromHead(ids, head);
    }
    for (const key of Object.keys(ids) as Array<keyof WorkIdentifiers>) if (!ids[key]) delete ids[key];
    return ids;
}

/** Every alias a work can be found by ("doi:10.1/x", "pmid:123", ...). */
export function workAliases(ids: WorkIdentifiers): string[] {
    return (["doi", "pmid", "pmcid", "arxiv", "isbn"] as const).filter((key) => ids[key]).map((key) => `${key}:${ids[key]}`);
}

/**
 * The key of a title: two titles that differ only by letter case, width, punctuation, spacing, quotation marks or an
 * edition / version note ("2nd ed." (also in Japanese), "revised edition", "(2019)") are one work. Used only to join; a title alone
 * never splits.
 */
const GENERIC_TITLES = /^(?:response to|reply to|letter to the editor|editorial|erratum|errata|correction|corrigendum|retraction|introduction|preface|foreword|contents|table of contents|abstract|index|home|untitled|book review|commentary|news|untitled document)\b|^(?:目次|はじめに|序文|まえがき|あとがき|書評|正誤表|訂正|ホーム|トップページ)/u;
export function titleKey(title: string | null | undefined): string | null {
    let text = String(title ?? "").normalize("NFKC").toLowerCase();
    // A title carrying a site name ("… | Site", "… - Wikipedia") or a generic title names no single work.
    if (/[|｜]/u.test(text) || GENERIC_TITLES.test(text.trim())) return null;
    // v0.8.13.54: a year, an edition or a printing does not make another work — the 2nd or 3rd
    // printing, a corrected reprint or a revised edition is the same work (what changed, if anything, is in the text).
    text = text
        .replace(/[([（［]\s*(?:1[5-9]|20)\d{2}\s*[)\]）］]|(?:^|\s|,)(?:1[5-9]|20)\d{2}(?=\s|$|[,.;:])|(?:1[5-9]|20)\d{2}\s*年(?:版|度版)?/gu, " ")
        .replace(/\b(?:\d+(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|revised|updated|new|expanded|enlarged|corrected|international|student)\s+(?:edition|ed\.?|printing|impression|reprint)\b/gu, " ")
        .replace(/\b(?:edition|ed\.|printing|impression)\s*\d+\b|\breprint(?:ed)?\b/gu, " ")
        .replace(/第\s*\d+\s*(?:版|刷)|改訂(?:第\s*\d+\s*)?版|新版|増補(?:改訂)?版|新装版|初版|重版|復刻版|[0-9]+\s*刷/gu, " ")
        .replace(/[\s\p{P}\p{S}]+/gu, "");
    // Long enough to name one work: 8 letters, or 4 CJK characters (a Japanese or Chinese title is short).
    return text.length >= 8 || (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text) && text.length >= 4) ? text : null;
}

/**
 * The key of a Claim's wording: letter case, width, spacing, punctuation and quotation marks do not make a new Claim
 * (corner brackets vs "", "." vs the ideographic full stop, "Author's" vs "Author’s").
 */
export function claimKey(text: string | null | undefined): string {
    const value = String(text ?? "").normalize("NFKC").toLowerCase().replace(/[’‘`´]/gu, "'");
    // Punctuation touching a digit is meaning ("1.5" is not "15", "-3" is not "3", "50%" is not "50", "1-2" is not "12"):
    // kept (spacing removed); any other punctuation, spacing and quotation is not.
    return value.replace(/[\s\p{P}\p{S}]+/gu, (run, offset: number) => {
        const before = value[offset - 1] ?? "", after = value[offset + run.length] ?? "";
        return /\d/u.test(before) || /\d/u.test(after) ? run.replace(/\s+/gu, "") : "";
    });
}

/** A search query's key: case, width, spacing and word order do not make a new search. */
export function queryKey(tool: string, query: string): string {
    const words = String(query ?? "").normalize("NFKC").toLowerCase().replace(/["'“”「」]/gu, " ").split(/\s+/u).filter(Boolean).sort();
    return `${tool}:${words.join(" ")}`;
}

/**
 * v0.8.13.54: the fingerprint of a text, so that the same text at another address — a typo fixed,
 * a 2nd or 3rd printing, a mirror — is known as the same without reading it again. A 64-bit SimHash over 5-character
 * shingles of the text (letter case, width, spacing and punctuation aside): two texts that differ only a little differ
 * in only a few bits.
 */
export type TextFingerprint = { hash: string; length: number };
export const NEAR_DUPLICATE_MAX_BITS = 4;
export const NEAR_DUPLICATE_MIN_LENGTH = 1500;
function fnv1a32(text: string, seed: number): number {
    let h = seed >>> 0;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
}
export function textFingerprint(text: string | null | undefined): TextFingerprint | null {
    const plain = String(text ?? "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "").slice(0, 160_000);
    if (plain.length < NEAR_DUPLICATE_MIN_LENGTH) return null;
    const counts = new Int32Array(64);
    for (let i = 0; i + 5 <= plain.length; i++) {
        const shingle = plain.slice(i, i + 5);
        const lo = fnv1a32(shingle, 0x811c9dc5), hi = fnv1a32(shingle, 0x01000193 ^ 0x5bd1e995);
        for (let bit = 0; bit < 32; bit++) { counts[bit] += (lo >>> bit) & 1 ? 1 : -1; counts[32 + bit] += (hi >>> bit) & 1 ? 1 : -1; }
    }
    let hex = "";
    for (let nibble = 15; nibble >= 0; nibble--) {
        let value = 0;
        for (let k = 3; k >= 0; k--) value = (value << 1) | (counts[nibble * 4 + k]! > 0 ? 1 : 0);
        hex += value.toString(16);
    }
    return { hash: hex, length: plain.length };
}
/** Whether two fingerprints are of the same text (a few characters changed at most, about the same length). */
export function sameText(a: TextFingerprint | null, b: TextFingerprint | null): boolean {
    if (!a || !b) return false;
    const ratio = a.length / b.length;
    if (ratio < 0.9 || ratio > 1 / 0.9) return false;
    let bits = 0;
    for (let i = 0; i < 16; i++) { let x = parseInt(a.hash[i]!, 16) ^ parseInt(b.hash[i]!, 16); while (x) { bits += x & 1; x >>= 1; } }
    return bits <= NEAR_DUPLICATE_MAX_BITS;
}
