'use strict';
// v0.8.19.180 (every place that uses fetch was to be looked at, not only the one that failed): the setup's checks that may
// wait five minutes or more for an answer (a first chat or a first picture while the model loads, a first embedding) go by
// node:http, as the image server's requests to sd-server do since 0.8.19.17 (image-server.js httpFetch): Node's own fetch
// gives up by itself on an answer whose headers have not come within 300 s, whatever the signal says.
const { httpFetch } = require('./image-server.js');

/** Node's own fetch as it was when this file loaded (a test that gives its own fetch keeps its own). */
const NODE_FETCH = globalThis.fetch;

/** `fetchImpl`, with node:http in the place of Node's own fetch for an http:// address (the local servers'). */
function withoutNodeLimits(fetchImpl) {
    if (fetchImpl !== NODE_FETCH) return fetchImpl;
    return (url, init) => (String(url).startsWith('http://') ? httpFetch(url, init) : fetchImpl(url, init));
}

module.exports = { withoutNodeLimits };
