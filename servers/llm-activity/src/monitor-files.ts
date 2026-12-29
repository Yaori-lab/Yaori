import path from "node:path";
import { fileURLToPath } from "node:url";
import { lanSources, serveLanHostsOfEnv } from "./loopback-host.ts";

/** v0.8.19.167: the screen's files and their headers, for this server and for its standby (standby.ts). */
export const MONITOR_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../monitor");
// v0.8.15.17: the screen is in English only, so it has no dictionaries.
export const STATIC_FILES = new Map<string, { file: string; contentType: string }>([
    ["/", { file: "index.html", contentType: "text/html; charset=utf-8" }],
    ["/app.js", { file: "app.js", contentType: "text/javascript; charset=utf-8" }],
    ["/ui-theme.css", { file: "ui-theme.css", contentType: "text/css; charset=utf-8" }],
    ["/come-back.js", { file: "come-back.js", contentType: "text/javascript; charset=utf-8" }], // T319: one ask for one return to the page
    ["/taste.js", { file: "taste.js", contentType: "text/javascript; charset=utf-8" }], // T135: the era taste (it replaced ui-theme.js: the light or dark mode of the other screens)
    ["/style.css", { file: "style.css", contentType: "text/css; charset=utf-8" }],
    ["/screen-beat.js", { file: "screen-beat.js", contentType: "text/javascript; charset=utf-8" }], // v0.8.19.158: the page is open
    ["/led-display.js", { file: "led-display.js", contentType: "text/javascript; charset=utf-8" }], // v0.8.19.160: the connection's display
    // T288: the files of the tastes since the 2010s (index.html loads them): what they share, and each one's drawing and look
    ["/era-kit.js", { file: "era-kit.js", contentType: "text/javascript; charset=utf-8" }],
    ["/taste-2010s.js", { file: "taste-2010s.js", contentType: "text/javascript; charset=utf-8" }],
    ["/taste-2010s.css", { file: "taste-2010s.css", contentType: "text/css; charset=utf-8" }],
    ["/taste-2020s.js", { file: "taste-2020s.js", contentType: "text/javascript; charset=utf-8" }],
    ["/taste-2020s.css", { file: "taste-2020s.css", contentType: "text/css; charset=utf-8" }],
    ["/taste-2030s.js", { file: "taste-2030s.js", contentType: "text/javascript; charset=utf-8" }], // T290
    ["/taste-2030s.css", { file: "taste-2030s.css", contentType: "text/css; charset=utf-8" }],
    // POWER's glyph of the tastes that draw it (their style sheets mask with it): a file of this server, as the page's policy (img-src 'self') allows
    ["/power-glyph.svg", { file: "power-glyph.svg", contentType: "image/svg+xml" }],
    // T290: the same glyph in the 2030s' hairline (a mask cannot thin the line of its picture): the shape of power-glyph.svg, its stroke 1.3
    ["/power-glyph-thin.svg", { file: "power-glyph-thin.svg", contentType: "image/svg+xml" }],
]);

// v0.8.13.17: Akane Chat shows this page inside its chat screen, so it may be framed by a page on this computer
// (loopback) only; no other site can frame it (frame-ancestors replaces X-Frame-Options).
// T192 ([Use from other devices on the LAN]): and this PC's LAN addresses Akane Chat gave when it started this screen (none: this PC
// only), for this server and its standby, which serve them too (loopback-host.ts).
serveLanHostsOfEnv();
export const SECURITY_HEADERS: Record<string, string> = {
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "cross-origin-resource-policy": "same-origin",
    // v0.8.15.117: without http://[::1]:* (an IPv6 address is not a host source in CSP; the browser dropped it).
    "content-security-policy": `default-src 'self'; base-uri 'none'; frame-ancestors http://127.0.0.1:* http://localhost:*${lanSources()}; form-action 'none'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self' http://127.0.0.1:* http://localhost:*${lanSources()}`, // v0.8.19.160: the POWER icon asks Akane Chat
};
