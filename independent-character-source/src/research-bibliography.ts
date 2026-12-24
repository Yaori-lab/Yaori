import { normalizeDoi, queryKey, workAliases, type WorkIdentifiers } from "./research-identity.ts";
import type { SemanticKnowledgeDatabase } from "./semantic-knowledge-db.ts";

/**
 * v0.8.13.53 (suggested by Characters): bibliographic facts (who wrote a work, when, in
 * which journal or edition, its DOI / PubMed / PMC numbers, where its full text is open) are looked up in the
 * bibliographic databases themselves (Europe PMC, Crossref, OpenAlex), not guessed from search pages. No API key is used.
 * Every answer is kept in the Character's store (research_lookups): the same lookup is never made again, and with no
 * connection the kept answers are still there. The identifiers found join the pages of one work (DOI, PMID, PMCID).
 */
export type BibliographicRecord = {
    service: "europepmc" | "crossref" | "openalex";
    title: string | null; authors: string[]; year: number | null; venue: string | null; publisher: string | null;
    type: string | null; edition: string | null; identifiers: WorkIdentifiers; isbn: string[];
    /** Where the work itself can be read (open full text first). */
    readAt: string[];
};
export type BibliographyQuery = { query?: string; doi?: string; pmid?: string; pmcid?: string };
export type JsonFetcher = (url: string, signal?: AbortSignal) => Promise<unknown>;

const str = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.replace(/\s+/gu, " ").trim() : null;
const num = (value: unknown): number | null => { const n = Number(value); return Number.isInteger(n) && n > 0 ? n : null; };
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

function europePmc(item: Record<string, unknown>): BibliographicRecord {
    const pmcid = str(item.pmcid)?.toUpperCase() ?? null;
    const urls = list((item.fullTextUrlList as { fullTextUrl?: unknown } | undefined)?.fullTextUrl)
        .map((entry) => entry as Record<string, unknown>)
        .filter((entry) => ["Open access", "Free"].includes(String(entry.availability ?? "")) && String(entry.documentStyle ?? "") !== "pdf")
        .map((entry) => str(entry.url)).filter((url): url is string => Boolean(url));
    const journal = (item.journalInfo as { journal?: { title?: unknown } } | undefined)?.journal?.title;
    return {
        service: "europepmc", title: str(item.title), authors: (str(item.authorString) ?? "").split(/,\s*/u).filter(Boolean).slice(0, 12),
        year: num(item.pubYear), venue: str(journal) ?? str(item.bookOrReportDetails && (item.bookOrReportDetails as Record<string, unknown>).publisher), publisher: null,
        type: str(item.pubType), edition: null,
        identifiers: { ...(normalizeDoi(str(item.doi)) ? { doi: normalizeDoi(str(item.doi))! } : {}), ...(str(item.pmid) ? { pmid: str(item.pmid)! } : {}), ...(pmcid ? { pmcid } : {}) },
        isbn: [],
        readAt: [...(pmcid ? [`https://pmc.ncbi.nlm.nih.gov/articles/${pmcid}/`] : []), ...urls].filter((url, index, all) => all.indexOf(url) === index).slice(0, 4),
    };
}
function crossref(item: Record<string, unknown>): BibliographicRecord {
    const issued = list((item.issued as { "date-parts"?: unknown } | undefined)?.["date-parts"])[0];
    const links = list(item.link).map((entry) => entry as Record<string, unknown>)
        .filter((entry) => String(entry["content-type"] ?? "").includes("html") || String(entry["intended-application"] ?? "") === "text-mining")
        .map((entry) => str(entry.URL)).filter((url): url is string => Boolean(url));
    const doi = normalizeDoi(str(item.DOI));
    return {
        service: "crossref", title: str(list(item.title)[0]), year: num(list(issued)[0]),
        authors: list(item.author).map((entry) => { const a = entry as Record<string, unknown>; return [str(a.given), str(a.family)].filter(Boolean).join(" ") || str(a.name) || ""; }).filter(Boolean).slice(0, 12),
        venue: str(list(item["container-title"])[0]), publisher: str(item.publisher), type: str(item.type), edition: str(item["edition-number"]),
        identifiers: doi ? { doi } : {}, isbn: list(item.ISBN).map((value) => String(value)).slice(0, 4),
        readAt: [...(doi ? [`https://doi.org/${doi}`] : []), ...links].filter((url, index, all) => all.indexOf(url) === index).slice(0, 4),
    };
}
/** An OpenAlex work's identifiers: its DOI, and the PubMed and PubMed Central numbers its ids carry. */
function openAlexIds(item: Record<string, unknown>): { doi?: string; pmid?: string; pmcid?: string } {
    const ids = (item.ids ?? {}) as Record<string, unknown>;
    const pmid = str(ids.pmid)?.match(/(\d+)\/?$/u)?.[1];
    const pmcid = str(ids.pmcid)?.match(/(PMC\d+)/iu)?.[1]?.toUpperCase();
    const doi = normalizeDoi(str(item.doi) ?? str(ids.doi));
    return { ...(doi ? { doi } : {}), ...(pmid ? { pmid } : {}), ...(pmcid ? { pmcid } : {}) };
}
/** Where an OpenAlex work can be read: its best open copy, its open-access link, its PubMed Central page (4 at most, no repeats). */
function openAlexReadAt(item: Record<string, unknown>, pmcid: string | undefined): string[] {
    const oa = (item.open_access ?? {}) as Record<string, unknown>;
    const best = (item.best_oa_location ?? {}) as Record<string, unknown>;
    return [str(best.landing_page_url), str(oa.oa_url), ...(pmcid ? [`https://pmc.ncbi.nlm.nih.gov/articles/${pmcid}/`] : [])]
        .filter((url): url is string => Boolean(url)).filter((url, index, all) => all.indexOf(url) === index).slice(0, 4);
}
function openAlex(item: Record<string, unknown>): BibliographicRecord {
    const identifiers = openAlexIds(item);
    const source = ((item.primary_location ?? {}) as Record<string, unknown>).source as Record<string, unknown> | undefined;
    return {
        service: "openalex", title: str(item.title) ?? str(item.display_name), year: num(item.publication_year),
        authors: list(item.authorships).map((entry) => str(((entry as Record<string, unknown>).author as Record<string, unknown> | undefined)?.display_name) ?? "").filter(Boolean).slice(0, 12),
        venue: str(source?.display_name), publisher: str(source?.host_organization_name), type: str(item.type), edition: null,
        identifiers, isbn: [], readAt: openAlexReadAt(item, identifiers.pmcid),
    };
}

function requests(input: BibliographyQuery): Array<{ service: BibliographicRecord["service"]; url: string; read: (body: unknown) => BibliographicRecord[] }> {
    const enc = encodeURIComponent;
    const epmc = (query: string) => ({ service: "europepmc" as const, url: `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${enc(query)}&format=json&resultType=core&pageSize=5`,
        read: (body: unknown) => list(((body as Record<string, unknown> | null)?.resultList as { result?: unknown } | undefined)?.result).map((item) => europePmc(item as Record<string, unknown>)) });
    const doi = normalizeDoi(input.doi);
    if (doi) return [
        epmc(`DOI:"${doi}"`),
        { service: "crossref", url: `https://api.crossref.org/works/${enc(doi)}`, read: (body) => { const message = (body as Record<string, unknown> | null)?.message; return message ? [crossref(message as Record<string, unknown>)] : []; } },
    ];
    if (input.pmid?.trim()) return [epmc(`EXT_ID:${input.pmid.trim()} AND SRC:MED`)];
    if (input.pmcid?.trim()) return [epmc(`PMCID:${input.pmcid.trim().toUpperCase()}`)];
    const query = String(input.query ?? "").replace(/\s+/gu, " ").trim().slice(0, 300);
    if (!query) return [];
    return [
        epmc(query),
        { service: "crossref", url: `https://api.crossref.org/works?query.bibliographic=${enc(query)}&rows=5`,
            read: (body) => list(((body as Record<string, unknown> | null)?.message as { items?: unknown } | undefined)?.items).map((item) => crossref(item as Record<string, unknown>)) },
        { service: "openalex", url: `https://api.openalex.org/works?search=${enc(query)}&per-page=5`,
            read: (body) => list((body as Record<string, unknown> | null)?.results).map((item) => openAlex(item as Record<string, unknown>)) },
    ];
}

/**
 * Look a work up. Kept answers are used first (no network); each service's answer is kept as it comes. A service that
 * cannot be reached is reported, the others still answer. The identifiers of each record are joined as one work.
 */
export async function lookupBibliography(input: BibliographyQuery, deps: { db: SemanticKnowledgeDatabase; fetchJson: JsonFetcher; notebookId?: string | null; signal?: AbortSignal })
    : Promise<{ records: BibliographicRecord[]; fromLibrary: number; unreachable: string[] }> {
    const records: BibliographicRecord[] = []; const unreachable: string[] = []; let fromLibrary = 0;
    for (const request of requests(input)) {
        const key = queryKey(`bibliography:${request.service}`, request.url);
        const kept = deps.db.lookupCached(key);
        let found: BibliographicRecord[];
        if (kept) { found = (kept.result as BibliographicRecord[] | null) ?? []; fromLibrary++; }
        else {
            try { found = request.read(await deps.fetchJson(request.url, deps.signal)); }
            catch (error) { deps.signal?.throwIfAborted(); unreachable.push(`${request.service}: ${error instanceof Error ? error.message : String(error)}`.slice(0, 300)); continue; }
            deps.db.recordLookup(key, `bibliography:${request.service}`, request.url, found, deps.notebookId ?? null);
        }
        for (const record of found) {
            const aliases = workAliases({ ...record.identifiers });
            if (aliases.length > 1) deps.db.joinWorkAliases(aliases);
            records.push(record);
        }
    }
    return { records, fromLibrary, unreachable };
}
