// v0.8.22.75 (R17): why Akane Chat did not save an API key D4C brought in (the problem `apiKeyRefused`: job.ts keyRefusalParams),
// as the values of the page's sentence in the reader's language: the kind of refusal with the service's own words as they
// are, or Akane Chat's own words by their name (`said`, with their values as `said.<name>`).

/** The values of `problems.apiKeyRefused` (`item`, `why`) from the problem's values, with the page's `t`. */
export function keyRefusalParams(t, params) {
    const said = Object.fromEntries(Object.entries(params).filter(([name]) => name.startsWith("said.")).map(([name, value]) => [name.slice(5), value]));
    const words = params.said ? t(`job.keySaid.${params.said}`, said) : params.message;
    return { item: params.item, why: t(`job.keyRefusal.${params.kind}`, { status: params.status, message: words }) };
}
