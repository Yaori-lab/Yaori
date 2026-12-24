/**
 * T256 (0.9.49): the ports a new Character gets, made (creation.ts) or forked (fork.ts). The product's own screens are 8010 to 8013
 * (Akane Chat, AI Model Activity, Heaven's Door, D4C: each its config/settings.json); a new Character gets the first port from
 * 8021 to 8079 that no Character has, none of the product reserves and nothing listens on. 8000, 8020 and 8080 are left alone:
 * other well-known software listens there. A Character made before keeps its own port (8050 and on), whatever this range.
 */
export const FIRST_CHARACTER_PORT = 8021;
export const LAST_CHARACTER_PORT = 8079;

/** The first port of the range that is not `taken` and on which nothing listens; null when every one of them is used. */
export async function firstFreeCharacterPort(taken: ReadonlySet<number>, isPortOpen: (port: number) => Promise<boolean>): Promise<number | null> {
    for (let port = FIRST_CHARACTER_PORT; port <= LAST_CHARACTER_PORT; port += 1) {
        if (!taken.has(port) && !(await isPortOpen(port))) return port;
    }
    return null;
}
