/**
 * v0.8.19.205 (the image models behind the load balancer, as the speech AI is): where a PC's image models are asked. A PC of
 * servers/local with the load balancer answers them at the balancer's image entrance (llm-balancer.js: /yaori-images on the
 * speech AI's port), where the balancer gives out the GPUs between the speech AI and the pictures; a PC without it answers at
 * the image server's own port. [Check connection] (and a setup on this PC) takes the entrance when it answers as an image server,
 * and the image models already saved for the PC's other address follow: they are the same PC's image models.
 */
import { checkImageServer, type ImageServerCheck } from "./image-server-choice.ts";

export const IMAGE_ENTRANCE_PATH = "/yaori-images/v1";
/** How long the entrance is waited for before the image server's own port is asked. */
const ENTRANCE_WAIT_MS = 4000;

export type ImageAddress = { baseUrl: string; other: string; check: ImageServerCheck };
type Ask = (baseUrl: string, options?: { timeoutMs?: number }) => Promise<ImageServerCheck>;

/** A PC's two addresses for its image models: the balancer's entrance, and the image server's own. */
export function imageAddresses(host: string, ports: { llm: number; image: number }): { entrance: string; own: string } {
    return { entrance: `http://${host}:${ports.llm}${IMAGE_ENTRANCE_PATH}`, own: `http://${host}:${ports.image}/v1` };
}

/**
 * Whether what answered at the entrance is servers/local's image server: its health names the model and the model's defaults.
 * (The speech AI's port may hold a server that answers any path with its own list of models; that is no image entrance.)
 */
function answersAsImageServer(check: ImageServerCheck): boolean {
    return check.ok && Boolean(check.model) && Boolean(check.defaults);
}

/** The address that answers (`baseUrl`, with what it said) and the PC's other one (`other`); the image server's own when neither does. */
export async function servedImageAddress(host: string, ports: { llm: number; image: number }, ask: Ask = checkImageServer): Promise<ImageAddress> {
    const { entrance, own } = imageAddresses(host, ports);
    const through = await ask(entrance, { timeoutMs: ENTRANCE_WAIT_MS });
    if (answersAsImageServer(through)) return { baseUrl: entrance, other: own, check: through };
    return { baseUrl: own, other: entrance, check: await ask(own) };
}

const plain = (url: string): string => url.trim().replace(/\/+$/u, "");
/** The image servers with those at `from` moved to `to`; the same list when none is there. */
export function imageServersMoved<T extends { baseUrl: string }>(local: T[], from: string, to: string): T[] {
    if (!local.some((item) => plain(item.baseUrl) === plain(from))) return local;
    return local.map((item) => (plain(item.baseUrl) === plain(from) ? { ...item, baseUrl: to } : item));
}
