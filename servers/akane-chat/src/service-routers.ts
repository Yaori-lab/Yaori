/**
 * T346: the AI services that are used as an OpenAI-compatible router (router-models.ts) and whose API key alone is enough: the
 * router's address and the model a key starts with are known, so a key given by the name of the service (PUT
 * /api/admin/api-keys with the slot of its name, a copy from another system) needs no router's window. T350: they are the rows with
 * `models` of the one definition of the companies (public/key-company.js), which the field for a key reads too.
 */
import { COMPANIES, type Company } from "../public/key-company.js";

export type ServiceRouter = { name: string; url: string; /** the request that costs nothing and that only a key the service knows gets an answer of */ keyUrl?: string; /** it is a POST */ keyPost?: boolean;
    /** asked for a small message, in order; the first that answers is saved with the key */ models: readonly string[] };
const routerOf = ({ name, base, keyUrl, keyPost, models }: Company): ServiceRouter => ({ name: name!, url: base, ...(keyUrl ? { keyUrl, keyPost: Boolean(keyPost) } : {}), models: models! });
export const SERVICE_ROUTERS: Readonly<Record<string, ServiceRouter>> = Object.fromEntries(
    Object.entries(COMPANIES).filter(([, company]) => company.models).map(([slot, company]) => [slot, routerOf(company)]));
/** The service a slot names, or null for every other slot (a name of the page is no property of the table: hasOwn). */
export function serviceRouterOf(slot: string): ServiceRouter | null {
    return Object.hasOwn(SERVICE_ROUTERS, slot) ? SERVICE_ROUTERS[slot]! : null;
}
