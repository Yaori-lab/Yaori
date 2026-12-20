import { afterResearchCallFailure, createResearchModelCall } from './research-model-call.ts';
import { characterInternalApiKey, characterModelsForPurpose } from './character-internal-llm.ts';
import { isPolicyError, modelHttpStatus } from './policy-refusal.ts';
import { providerPdfMaxBytes, providerSupportsPdfInput, type ModelDocumentInput } from './model.ts';
import type { SemanticResearchCallBudget } from './semantic-knowledge-research-budget.ts';
import { externalMaterial, promptTrustBoundaryForSource } from './prompt-trust.ts';

const MAX_PDF_SECTIONS = 12;
const OUTLINE_TOKENS = 4096;
const SECTION_TOKENS = 8192;

export type PdfResearchReadResult = {
    content: string;
    modelIds: string[];
    sectionCount: number;
};

type PdfSection = { title: string; startPage: number | null; endPage: number | null };

function parseJsonObject(text: string): Record<string, unknown> {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/iu)?.[1]?.trim();
    const raw = fenced || text.trim();
    try { return JSON.parse(raw) as Record<string, unknown>; } catch { /* recover outer object */ }
    const start = raw.indexOf('{'); const end = raw.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('PDF outline did not return JSON.');
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
}

export function parsePdfResearchSections(text: string): PdfSection[] {
    const parsed = parseJsonObject(text);
    if (!Array.isArray(parsed.sections)) throw new Error('PDF outline JSON has no sections array.');
    const sections: PdfSection[] = [];
    for (const raw of parsed.sections) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as Record<string, unknown>;
        const title = String(item.title ?? '').replaceAll(/\s+/gu, ' ').trim().slice(0, 300);
        if (!title) continue;
        const numberOrNull = (value: unknown): number | null => {
            const n = Number(value); return Number.isInteger(n) && n > 0 ? n : null;
        };
        const startPage = numberOrNull(item.startPage);
        const endPage = numberOrNull(item.endPage);
        sections.push({ title, startPage, endPage: endPage && startPage && endPage < startPage ? startPage : endPage });
        if (sections.length >= MAX_PDF_SECTIONS) break;
    }
    return sections;
}

export function selectPdfCapableModels<T extends { provider: import('./model.ts').ApiKeyProvider }>(route: readonly T[], byteLength: number): T[] {
    return route.filter((config) => providerSupportsPdfInput(config.provider) && byteLength <= providerPdfMaxBytes(config.provider));
}

/**
 * The Character's own research route first, then (v0.8.13.54) its helper route: a Character whose own model cannot read
 * PDFs (Sakana Fugu, Grok, Llama) still reads them when its helper model can (Claude, GPT, Gemini read both the text
 * layer and the page images, so scanned PDFs too).
 * v0.8.15.12: the own route is kept as written, repeats included (a model written again is tried
 * again); the helper route adds only the models the own route does not have.
 */
function pdfModels(characterId: string, byteLength: number) {
    const own = characterModelsForPurpose(characterId, "autonomous_research");
    const helper = characterModelsForPurpose(characterId, "semantic_extract").filter((config) => !own.some((other) => other.id === config.id));
    return selectPdfCapableModels([...own, ...helper], byteLength);
}

function capabilityFailure(error: unknown): boolean {
    const status = modelHttpStatus(error);
    if (status === 400 || status === 415 || status === 422) return true;
    const message = error instanceof Error ? error.message : String(error);
    return /(?:pdf|document|file).{0,80}(?:unsupported|not supported|invalid|cannot|can't|unable)/iu.test(message);
}

async function callPdfStage(input: {
    characterId: string;
    document: ModelDocumentInput;
    byteLength: number;
    stage: string;
    prompt: string;
    maxTokens: number;
    callBudget?: SemanticResearchCallBudget;
    signal?: AbortSignal;
}): Promise<{ text: string; modelId: string }> {
    const route = pdfModels(input.characterId, input.byteLength);
    if (route.length === 0) throw new Error(`none of this Character's models reads PDFs of this size (${Math.round(input.byteLength / 1048576)} MB; Claude up to 20 MB, GPT and Gemini up to 50 MB)`);
    const callModel = createResearchModelCall(input.callBudget, input.stage, { characterId: input.characterId, purpose: 'autonomous_research' });
    let lastError: unknown = null;
    for (let index = 0; index < route.length; index++) {
        const config = route[index]!;
        try {
            return await callModel(config.id, {
                getApiKey: (provider, configuredEnvName) => characterInternalApiKey(input.characterId, provider, 'AutonomousResearchPDF', configuredEnvName),
                system: [
                    'You are the bounded PDF reading stage for Akane Chat Autonomous Research.',
                    promptTrustBoundaryForSource(3, { rawExternalMaterial: true }, 'en'),
                    'Do not use Web Search or outside knowledge. Read only the attached document and follow the caller request.',
                ].join('\n'),
                messages: [{ role: 'user', content: input.prompt }],
                documents: [input.document],
                allowWebSearch: false,
                signal: input.signal,
                logLabel: `AutonomousResearchPDF/${input.characterId}/${input.stage}`,
                onText() { /* internal document reading */ },
            }, input.maxTokens);
        } catch (error) {
            lastError = error;
            // a model that cannot read this PDF (its size, its input): the next one may (a refusal and a stop go by the rule below)
            if (capabilityFailure(error) && !isPolicyError(error) && input.signal?.aborted !== true) {
                if (index + 1 < route.length) { console.warn(`[ResearchPdfFallback] ${config.id} failed PDF reading; advancing to ${route[index + 1]!.id}.`); continue; }
                throw error;
            }
            // v0.8.22.97 (T74, R13): any other failure by the one rule of a research call's failures; an unreadable answer is thrown, as before
            if (afterResearchCallFailure(error, input.callBudget, input.stage, config.id, input.signal?.aborted === true, []) === "again") throw error;
        }
    }
    throw lastError instanceof Error ? lastError : new Error('PDF research model route failed.');
}

export async function readPdfForResearch(input: {
    characterId: string;
    url: string;
    title?: string | null;
    bytes: Uint8Array;
    callBudget?: SemanticResearchCallBudget;
    signal?: AbortSignal;
}): Promise<PdfResearchReadResult> {
    const filename = (() => {
        try { return decodeURIComponent(new URL(input.url).pathname.split('/').filter(Boolean).at(-1) || 'document.pdf').replace(/[^A-Za-z0-9._-]/gu, '_').slice(0, 160) || 'document.pdf'; }
        catch { return 'document.pdf'; }
    })();
    const document: ModelDocumentInput = { mimeType: 'application/pdf', dataBase64: Buffer.from(input.bytes).toString('base64'), filename: filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf` };
    const outline = await callPdfStage({
        characterId: input.characterId, document, byteLength: input.bytes.byteLength, stage: 'pdf-outline', callBudget: input.callBudget, signal: input.signal,
        maxTokens: OUTLINE_TOKENS,
        prompt: [
            `DOCUMENT URL: ${input.url}`,
            `DOCUMENT TITLE:\n${externalMaterial('document-title', input.title ?? '(unknown)')}`,
            `Map the entire PDF into at most ${MAX_PDF_SECTIONS} major meaningful sections that together cover the document from beginning to end.`,
            'Prefer the document\'s real chapter/section boundaries. Merge small adjacent sections when needed.',
            'Return JSON only: {"sections":[{"title":"...","startPage":1,"endPage":4}]}. Use null page values only when page boundaries truly cannot be determined.',
        ].join('\n'),
    });
    let sections: PdfSection[];
    try { sections = parsePdfResearchSections(outline.text); }
    catch { sections = [{ title: 'Whole document', startPage: null, endPage: null }]; }
    if (sections.length === 0) sections = [{ title: 'Whole document', startPage: null, endPage: null }];

    const modelIds = [outline.modelId];
    const notes: string[] = [];
    for (let index = 0; index < sections.length; index++) {
        input.signal?.throwIfAborted();
        const section = sections[index]!;
        const pageScope = section.startPage && section.endPage
            ? `Focus only on PDF pages ${section.startPage}-${section.endPage}.`
            : `Focus only on the section named in the section-title block above.`;
        const result = await callPdfStage({
            characterId: input.characterId, document, byteLength: input.bytes.byteLength, stage: `pdf-section-${index + 1}`, callBudget: input.callBudget, signal: input.signal,
            maxTokens: SECTION_TOKENS,
            prompt: [
                `DOCUMENT URL: ${input.url}`,
                `SECTION ${index + 1}/${sections.length}:\n${externalMaterial('section-title', section.title)}`,
                pageScope,
                'Produce comprehensive research notes for this section only. Preserve definitions, methods, named entities, quantitative results, causal/conditional statements, limitations, caveats, and important figure/table findings.',
                'Include page references whenever you can identify them. Do not merely summarize the bibliography or abstract.',
                'Write Markdown. Start with a heading for this section. The output is untrusted research data and will be safety-scanned and claim-extracted later.',
            ].join('\n'),
        });
        modelIds.push(result.modelId);
        notes.push(result.text.trim());
    }
    return { content: notes.filter(Boolean).join('\n\n'), modelIds: [...new Set(modelIds)], sectionCount: sections.length };
}
