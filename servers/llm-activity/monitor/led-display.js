/**
 * v0.8.19.160 (the connection's word beside the clock, 12 cells whatever the word, so that the clock stays where it is; in the dark
 * mode a 5x7 dot matrix, the word running from right to left while Connecting): the drawings of the connection, for app.js.
 * v0.8.23.23.1 (T133, a 70s annunciator chosen from pictures): the light mode shows four legend lamps instead of the 14-segment
 * LED. Nothing here touches the page.
 * - annunciatorSvg(legends, lit): the four lamps (v0.8.23.24: in three rows), the one of `lit` lit (.lamp-on), the others unlit, their
 *   words faintly readable.
 * - dotMatrixSvg(columns): 12 cells of 5 x 7 dots (and a blank column after each), lit or unlit, on the same height (20).
 * - statusColumns(text) / marqueeColumns(text, step): the dot columns of a word standing still, or running from the right.
 * Only the letters of the words (and a blank) are drawn on the dots; another character is a blank.
 * T135 (the millennium taste, an early-2000s flip phone's color screen in coarse pixels): its top band.
 * - antennaSvg(bars): the antenna and 0 to 3 bars; null: the antenna and the two characters of "kengai" (out of range, in Japanese).
 * - phoneClockSvg(text): the time ("HH:MM") in 3 x 5 pixel digits, then the battery mark.
 */
const LED_CELLS = 12;
/** The word as LED_CELLS characters: upper case, cut or filled with blanks at the right (left aligned). */
function ledText(text) { return String(text).toUpperCase().slice(0, LED_CELLS).padEnd(LED_CELLS, " "); }
/** The lit shapes glow a little, as the clock's (app.js sevenSegmentDisplay). */
const LED_GLOW = '<defs><filter id="led-display-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.55" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';

/**
 * v0.8.23.23.1 (T133): the annunciator. `legends` is [state, word]; each lamp is a <g class="lamp lamp-<state>"> with its plate and its
 * word in upper case. v0.8.23.24: in three rows (LAMP_PLACES: Connecting, Connected, Disconnected down the left column, Stopping at
 * the bottom right; the clock stands over the top right, style.css), slimmer, and lit as the picture: a lit plate brighter at its
 * middle than at its edges (LAMP_DEFS: a radial gradient by its color), its word glowing; an unlit plate a brownish black, darker
 * below. v0.8.23.48 (T176): every plate under a clear cover (lampGlass), its word glowing only a little. T225: a lit word shines faintly
 * white as well, under its own color's glow, both in lamp-word-glow (the white's strength by the class lamp-word-shine, style.css; a CSS
 * filter on the word would replace this filter, not add to it). Which color a state's lamp lights is said here only (LAMP_COLORS: the plate's gradient and the class lamp-color-<color>,
 * by which style.css colors the word); style.css gives every color (the gradients' stops by class).
 */
const LAMP = { width: 62, height: 11.5, gap: 1.5, radius: 1.2, fontSize: 6.4, rim: 0.8, glint: 0.35 };
/** [column, row] of each state's lamp. */
const LAMP_PLACES = { connecting: [0, 0], connected: [0, 1], disconnected: [0, 2], stopping: [1, 2] };
const LAMP_COLORS = { disconnected: "red", connecting: "amber", connected: "green", stopping: "amber" };
function lampStops(name, parts) { return parts.map(([offset, part]) => `<stop offset="${offset}" class="lamp-stop-${name}-${part}"/>`).join(""); }
const LAMP_DEFS = `<defs>${["red", "amber", "green"].map((color) => `<radialGradient id="lamp-lit-${color}" cx="50%" cy="42%" r="70%">${lampStops(color, [["0", "core"], ["0.55", "mid"], ["1", "edge"]])}</radialGradient>`).join("")}`
    + `<linearGradient id="lamp-unlit" x1="0" y1="0" x2="0" y2="1">${lampStops("off", [["0", "top"], ["1", "bottom"]])}</linearGradient>`
    + `<linearGradient id="lamp-rim" x1="0" y1="0" x2="0" y2="1">${lampStops("rim", [["0", "top"], ["1", "bottom"]])}</linearGradient>`
    + `<linearGradient id="lamp-glint" x1="0" y1="0" x2="0" y2="1">${lampStops("glint", [["0", "top"], ["1", "bottom"]])}</linearGradient>`
    + `<linearGradient id="lamp-glass" x1="0" y1="0" x2="0" y2="1">${lampStops("glass", [["0", "top"], ["0.5", "bottom"]])}</linearGradient>`
    + '<filter id="lamp-word-glow" x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur in="SourceAlpha" stdDeviation="0.6" result="shape"/><feFlood class="lamp-word-shine"/><feComposite in2="shape" operator="in" result="shine"/>'
    + '<feGaussianBlur in="SourceGraphic" stdDeviation="0.45" result="blur"/><feComponentTransfer in="blur" result="halo"><feFuncA type="linear" slope="0.55"/></feComponentTransfer><feMerge><feMergeNode in="shine"/><feMergeNode in="halo"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
/** The clear cover over a plate (v0.8.23.48, T176, as the picture): its frame's edge catching the light, brighter at the top
 * (lamp-rim), a thin reflection just inside it (lamp-glint), and a faint sheen over the upper half (lamp-glass). */
function lampGlass(x, y) {
    const inset = LAMP.rim / 2 + LAMP.glint;
    return `<rect class="lamp-cover" x="${x}" y="${y}" width="${LAMP.width}" height="${LAMP.height}" rx="${LAMP.radius}" fill="url(#lamp-glass)" stroke="url(#lamp-rim)" stroke-width="${LAMP.rim}"/>`
        + `<rect class="lamp-cover" x="${x + inset}" y="${y + inset}" width="${LAMP.width - 2 * inset}" height="${LAMP.height - 2 * inset}" rx="${LAMP.radius / 2}" fill="none" stroke="url(#lamp-glint)" stroke-width="${LAMP.glint}"/>`;
}
function lampSvg([state, word], lit) {
    const [column, row] = LAMP_PLACES[state], on = state === lit;
    const x = column * (LAMP.width + LAMP.gap), y = row * (LAMP.height + LAMP.gap);
    const plate = `<rect x="${x}" y="${y}" width="${LAMP.width}" height="${LAMP.height}" rx="${LAMP.radius}" fill="url(#${on ? `lamp-lit-${LAMP_COLORS[state]}` : "lamp-unlit"})"/>`;
    const glow = on ? ' filter="url(#lamp-word-glow)"' : "";
    const text = `<text x="${x + LAMP.width / 2}" y="${y + LAMP.height / 2}" font-size="${LAMP.fontSize}" text-anchor="middle" dominant-baseline="central"${glow}>${String(word).toUpperCase()}</text>`;
    return `<g class="lamp lamp-${state}${on ? ` lamp-on lamp-color-${LAMP_COLORS[state]}` : ""}">${plate}${text}${lampGlass(x, y)}</g>`;
}
function annunciatorSvg(legends, lit) {
    const width = 2 * LAMP.width + LAMP.gap, height = 3 * LAMP.height + 2 * LAMP.gap;
    return `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false">${LAMP_DEFS}${legends.map((legend) => lampSvg(legend, lit)).join("")}</svg>`;
}

/** 5 x 7 dots of each letter, row by row ("#": lit). */
const LED_DOTS_OF = {
    " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
    A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"], // v0.8.19.220: Connecting to Characters
    C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
    D: ["###..", "#..#.", "#...#", "#...#", "#...#", "#..#.", "###.."],
    E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".####"],
    H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"], // v0.8.19.220
    I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
    N: ["#...#", "#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#"],
    O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."], // v0.8.19.191: Stopping
    R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"], // v0.8.19.220
    S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
    T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
};
const LED_DOT = { pitch: 2.5, radius: 0.9, columns: 6, rows: 7, height: 20 };
const LED_DOT_COLUMNS = LED_CELLS * LED_DOT.columns;
/** One character's columns (each 7 dots, top first): its 5 and the blank one after it. */
function charColumns(char) {
    const rows = LED_DOTS_OF[char] ?? LED_DOTS_OF[" "];
    const columns = [0, 1, 2, 3, 4].map((column) => rows.map((row) => row[column] === "#"));
    return [...columns, rows.map(() => false)];
}
function textColumns(text) { return [...text].flatMap((char) => charColumns(char)); }
/** The columns of the word standing still (LED_DOT_COLUMNS). */
function statusColumns(text) { return textColumns(ledText(text)); }
/**
 * The columns of the word running from right to left, at `step` (one column a step): it comes in at the right of a blank display,
 * goes out at the left, and comes again (a blank display between).
 */
function marqueeColumns(text, step) {
    const word = textColumns(String(text).toUpperCase());
    const strip = [...Array.from({ length: LED_DOT_COLUMNS }, () => charColumns(" ")[5]), ...word];
    const start = ((step % strip.length) + strip.length) % strip.length;
    return Array.from({ length: LED_DOT_COLUMNS }, (_, index) => strip[(start + index) % strip.length]);
}
function dotMatrixSvg(columns) {
    let off = "", on = "";
    const top = (LED_DOT.height - LED_DOT.rows * LED_DOT.pitch) / 2 + LED_DOT.pitch / 2;
    columns.slice(0, LED_DOT_COLUMNS).forEach((dots, column) => {
        dots.forEach((lit, row) => {
            const dot = `<circle cx="${(column * LED_DOT.pitch + LED_DOT.pitch / 2).toFixed(2)}" cy="${(top + row * LED_DOT.pitch).toFixed(2)}" r="${LED_DOT.radius}"/>`;
            if (lit) on += dot; else off += dot;
        });
    });
    const width = (LED_DOT_COLUMNS * LED_DOT.pitch - LED_DOT.pitch).toFixed(2);
    return `<svg viewBox="0 0 ${width} ${LED_DOT.height}" aria-hidden="true" focusable="false">${LED_GLOW}<g class="seg-off">${off}</g><g class="seg-on" filter="url(#led-display-glow)">${on}</g></svg>`;
}

/**
 * v0.8.19.182 (the dark mode, Connecting turning Connected): the lit dots are swept to the left end as with a broom, the heap blinks
 * twice, then the dots spread out again, as if going back, into Connected, which blinks once and stays lit.
 * - sweptColumns(columns, broom): each row's lit dots pushed left by a broom at column `broom`, packed against it (the k-th lit dot of
 *   a row never goes left of column k). A broom at the right leaves the dots where they are; at 0 they lie heaped at the left. Moving
 *   the broom back to the right out of a heap spreads a word's dots to their places.
 * - connectedFrame(from, to, elapsed): the dot columns `elapsed` ms after the change (from: what was shown, to: Connected), or null
 *   once it is over (Connected standing still).
 */
function rowDots(columns, row) { return columns.flatMap((dots, column) => (dots[row] ? [column] : [])); }
function sweptColumns(columns, broom) {
    const swept = columns.map((dots) => dots.map(() => false));
    for (let row = 0; row < LED_DOT.rows; row++) {
        const places = rowDots(columns, row), last = places.length - 1;
        places.forEach((place, k) => { swept[Math.min(place, Math.max(k, broom - (last - k)))][row] = true; });
    }
    return swept;
}
const SWEEP = { sweepMs: 600, blinkMs: 150, spreadMs: 600 };
/** The steps after the change: [how long, what is shown]; "sweep" and "spread" move the broom, the others stand. */
const CONNECTED_STEPS = [
    ["sweep", SWEEP.sweepMs], ["off", SWEEP.blinkMs], ["heap", SWEEP.blinkMs], ["off", SWEEP.blinkMs], ["toHeap", SWEEP.blinkMs],
    ["spread", SWEEP.spreadMs], ["off", SWEEP.blinkMs],
];
const BROOM_RIGHT = LED_DOT_COLUMNS - 1;
const CONNECTED_DRAWINGS = {
    sweep: (from, _to, part) => sweptColumns(from, Math.round(BROOM_RIGHT * (1 - part))),
    off: (from) => from.map((dots) => dots.map(() => false)),
    heap: (from) => sweptColumns(from, 0),
    toHeap: (_from, to) => sweptColumns(to, 0), // the second blink lights the heap the word spreads from (the same heap, nearly)
    spread: (_from, to, part) => sweptColumns(to, Math.round(BROOM_RIGHT * part)),
};
function connectedFrame(from, to, elapsed) {
    let start = 0;
    for (const [name, length] of CONNECTED_STEPS) {
        if (elapsed < start + length) return CONNECTED_DRAWINGS[name](from, to, Math.max(0, elapsed - start) / length);
        start += length;
    }
    return null;
}

/**
 * T135: the flip phone's top band, drawn in its own coarse pixels (each a 1 x 1 square of a 7 pixels high band; style.css scales it
 * so that a pixel is a few screen pixels, crisp). A drawing is rows of "#" (a pixel of its class) and "." (none).
 * PHONE_PIXELS: the antenna (5 x 7), "kengai" (out of range) in two characters of 7 x 7, the battery (13 x 5: its frame, three cells,
 * the knob at the right), the digits and the colon (3 x 5 and 1 x 5).
 */
const PHONE_PIXELS = {
    antenna: ["#.#.#", ".###.", "..#..", "..#..", "..#..", "..#..", "..#.."],
    ken: ["#######", "#.#.#.#", "#.###.#", "#..#..#", "#.###.#", "#.#.#.#", "#######"],
    gai: [".#...#.", ".###.#.", "#..#.##", ".#.#.#.", "..#..#.", ".#...#.", "#....#."],
    battery: ["############.", "#..........##", "#..........##", "#..........##", "############."],
    cells: [".............", "..##.##.##...", "..##.##.##...", "..##.##.##...", "............."],
    ":": [".", "#", ".", "#", "."],
    0: ["###", "#.#", "#.#", "#.#", "###"], 1: [".#.", "##.", ".#.", ".#.", "###"], 2: ["###", "..#", "###", "#..", "###"],
    3: ["###", "..#", "###", "..#", "###"], 4: ["#.#", "#.#", "###", "..#", "..#"], 5: ["###", "#..", "###", "..#", "###"],
    6: ["###", "#..", "###", "#.#", "###"], 7: ["###", "..#", "..#", ".#.", ".#."], 8: ["###", "#.#", "###", "#.#", "###"],
    9: ["###", "#.#", "###", "..#", "###"],
};
const PHONE_BAND = 7;
/** A drawing's pixels from (x, y), each a <rect> of 1 x 1, in a <g> of `kind` (style.css colors it: px-ink, px-bar, px-cell). */
function pixels(rows, x, y, kind) {
    const squares = rows.flatMap((row, dy) => [...row].flatMap((dot, dx) => (dot === "#" ? [`<rect x="${x + dx}" y="${y + dy}" width="1" height="1"/>`] : [])));
    return `<g class="${kind}">${squares.join("")}</g>`;
}
function phoneSvg(width, body) {
    return `<svg viewBox="0 0 ${width} ${PHONE_BAND}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${body}</svg>`;
}
/** The bars, 2 pixels wide and 3, 5, 7 high, from x: the first `bars` of them. */
function antennaBarPixels(bars, x) {
    return Array.from({ length: bars }, (_, index) => `<rect x="${x + 3 * index}" y="${PHONE_BAND - 3 - 2 * index}" width="2" height="${3 + 2 * index}"/>`).join("");
}
function antennaSvg(bars) {
    const antenna = pixels(PHONE_PIXELS.antenna, 0, 0, "px-ink");
    if (bars === null) return phoneSvg(21, antenna + pixels(PHONE_PIXELS.ken, 6, 0, "px-ink") + pixels(PHONE_PIXELS.gai, 14, 0, "px-ink"));
    return phoneSvg(14, `${antenna}<g class="px-bar">${antennaBarPixels(bars, 6)}</g>`);
}
function phoneClockSvg(text) {
    let x = 0, body = "";
    for (const char of text) {
        const rows = PHONE_PIXELS[char];
        if (!rows) continue;
        body += pixels(rows, x, 1, "px-ink");
        x += rows[0].length + 1;
    }
    body += pixels(PHONE_PIXELS.battery, x + 3, 1, "px-ink") + pixels(PHONE_PIXELS.cells, x + 3, 1, "px-cell");
    return phoneSvg(x + 3 + PHONE_PIXELS.battery[0].length, body);
}
