'use strict';
// T305 ([Auto setup]: the licenses read in full in one frame of the window before the one [Agree], as sample 03 shows):
// the full text of each thing a plan installs, fetched when the window asks (nothing of it is shipped with Yaori). From the
// address of its license: a file on GitHub as its raw text, a model's page on Hugging Face as the LICENSE file of that model;
// and the published text of the license named, where there is one (TEXT_OF). A thing whose text cannot be had keeps its link,
// with why (`textError`).

/** The published full text of a license, by the name the plans give it. */
const TEXT_OF = Object.freeze({ 'Apache License 2.0': 'https://www.apache.org/licenses/LICENSE-2.0.txt' });
const TIMEOUT_MS = 15000;
const MAX_CHARS = 300000;

/** The addresses tried for a thing's full text ({ url, terms } of a plan's terms), in order. */
function textUrlsOf(item) {
    const urls = [];
    const github = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/(.+)$/u.exec(item.url);
    if (github) urls.push(`https://raw.githubusercontent.com/${github[1]}/${github[2]}`);
    const model = /^https:\/\/huggingface\.co\/([^/?#]+\/[^/?#]+)\/?$/u.exec(item.url);
    if (model) urls.push(`https://huggingface.co/${model[1]}/raw/main/LICENSE`);
    if (TEXT_OF[item.terms]) urls.push(TEXT_OF[item.terms]);
    return urls;
}
/** One answer as a license text: plain text (not a web page), not empty, not too long; else why not (thrown). */
async function textFrom(answer, url) {
    if (!answer.ok) throw new Error(`HTTP ${answer.status} (${url})`);
    if (/html/iu.test(answer.headers.get('content-type') || '')) throw new Error(`a web page, not the text (${url})`);
    const text = await answer.text();
    if (!text.trim() || text.length > MAX_CHARS) throw new Error(`not a license text (${url})`);
    return text;
}
/** A thing's full text ({ text }) from the first address that gives it, or why none did ({ text: null, textError }). */
async function textOf(item, get) {
    const urls = textUrlsOf(item);
    if (!urls.length) return { text: null, textError: 'no address of its plain text is known' };
    const errors = [];
    for (const url of urls) {
        try { return { text: await textFrom(await get(url, { signal: AbortSignal.timeout(TIMEOUT_MS) }), url) }; }
        catch (error) { errors.push(error.message); }
    }
    return { text: null, textError: errors.join('; ') };
}
/** The plan's terms, each with its full text or why it has none (fetched side by side, each address once: R16). `get`: fetch (tests give their own). */
async function withTexts(terms, get = globalThis.fetch) {
    const once = new Map();
    const textFor = (item) => {
        const key = textUrlsOf(item).join(' ');
        if (!once.has(key)) once.set(key, textOf(item, get));
        return once.get(key);
    };
    const texts = await Promise.all(terms.map(textFor));
    return terms.map((item, index) => ({ ...item, ...texts[index] }));
}

module.exports = { TEXT_OF, textUrlsOf, textOf, withTexts };
