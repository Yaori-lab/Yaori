/**
 * v0.8.19.6 (the reorganization of 0.8.19.x, its first step of moving Settings out of Akane Chat: Akane Chat stays
 * the owner of its settings, Heaven's Door shows the screen): the Settings page of Heaven's Door (/settings/) reaches these
 * APIs of Akane Chat through `/api/chat<Akane Chat's path>`, and no other. Each entry is a path (`prefix`: the path and
 * everything under it) and the methods it takes. Nothing is changed or stored here: the request and its answer pass as they
 * are (the body whatever its size: v0.8.23.3, T102; it was 2 MiB but for a card's texts and a picture; the time a test picture may take).
 */
export const CHAT_PROXY_PREFIX = "/api/chat";
type Route = { path: string; prefix?: boolean; suffix?: string; methods: string[] }; // suffix: only paths under `path` ending so (v0.8.19.9)
/** Whether a route takes the path: the path itself, or (`prefix`) one under it, and with `suffix` one segment under it ending so. */
function routeMatches(item: Omit<Route, "methods">, target: string): boolean {
    if (target === item.path) return item.suffix === undefined;
    if (item.prefix !== true || !target.startsWith(`${item.path}/`)) return false;
    if (item.suffix === undefined) return true;
    const middle = target.slice(item.path.length + 1, -item.suffix.length);
    return target.endsWith(item.suffix) && middle.length > 0 && !middle.includes("/");
}
export const CHAT_SETTINGS_ROUTES: readonly Route[] = [
    { path: "/api/info", methods: ["GET"] }, // the settings mode, migrationInSettings, the version
    { path: "/api/ui/settings-mode", methods: ["GET", "PUT"] },
    { path: "/api/ui/llm-activity-mode", methods: ["GET", "PUT"] }, // v0.8.19.125: where LLM Activity is shown, kept by Akane Chat
    { path: "/api/ui/llm-activity-taste", methods: ["GET", "PUT"] }, // T135: AI Model Activity's look, kept by Akane Chat
    { path: "/api/ui/languages", prefix: true, methods: ["GET", "POST"] }, // T165: the UI languages the user added, [Add language], [Translate the rest] (/translate)
    { path: "/api/admin/api-keys", methods: ["GET", "PUT"] },
    { path: "/api/admin/local-llms", methods: ["GET", "PUT"] },
    { path: "/api/admin/local-remote", methods: ["POST"] },
    { path: "/api/admin/local-file-pick", methods: ["POST"] },
    { path: "/api/admin/router", methods: ["GET", "PUT", "DELETE"] }, // v0.8.19.219: an OpenAI-compatible router (what is set; the models checked); v0.8.22.61: the routers, and [Remove]
    { path: "/api/admin/router/models", methods: ["POST"] }, // v0.8.19.219: its list
    { path: "/api/admin/first-start", prefix: true, methods: ["POST"] }, // T346: [Start with OpenRouter] of the first screen
    { path: "/api/admin/default-model", prefix: true, methods: ["GET", "PUT", "POST", "DELETE"] },
    { path: "/api/admin/card-budget", methods: ["POST"] },
    { path: "/api/admin/services", prefix: true, methods: ["GET", "POST"] }, // D4C (the migration) is started and found as Akane Chat does
    // v0.8.19.9 (the second step: users, Characters and groups move too; Akane Chat keeps the registry)
    { path: "/api/admin/config", methods: ["GET"] }, // the users, the groups and the Characters
    { path: "/api/admin/users", prefix: true, methods: ["POST", "PUT", "DELETE"] }, // a user, its picture
    { path: "/api/admin/groups", prefix: true, methods: ["POST", "PUT", "DELETE"] },
    { path: "/api/admin/characters", prefix: true, suffix: "/ban", methods: ["POST"] }, // [BAN] only (editing is Heaven's Door's own)
    { path: "/api/admin/characters", prefix: true, suffix: "/always-on", methods: ["GET", "PUT"] }, // v0.8.19.158: the editor's [Always on] (Akane Chat keeps it with the registration)
    { path: "/api/admin/local-installed", methods: ["GET"] }, // the list "On this PC" of the window (Akane Chat names who uses each item)
    { path: "/api/admin/local-installed/remove", methods: ["POST"] }, // its removal, the users switched first
    { path: "/api/admin/local-installed/updates", methods: ["GET"] }, // T311: [Check for updates]
    { path: "/api/admin/local-installed/rollback", methods: ["POST"] }, // T311: [Go back to the previous version]
    { path: "/api/admin/image-partners", prefix: true, methods: ["GET", "POST", "PUT", "DELETE"] }, // v0.8.19.19: the image partners (Akane Chat keeps them); v0.8.19.26: PUT /{id}, [Edit]
    // v0.8.19.64: the time-outs of the AI models, and what the local servers are set to now ([Key set] of "Local LLM")
    { path: "/api/admin/local-current", methods: ["GET"] },
    { path: "/api/admin/backup", methods: ["GET", "PUT"] }, // v0.8.19.112: the backup (Akane Chat keeps it, the Launcher does it)
    { path: "/api/admin/backup/folder", methods: ["POST"] }, // [Settings]: Akane Chat shows this PC's folder dialog
    { path: "/api/admin/backup/run", methods: ["POST"] },
    { path: "/api/admin/lan-access", methods: ["GET", "PUT"] }, // T192: [Use from other devices on the LAN] (Akane Chat keeps it; turned on, Windows' firewall)
    { path: "/api/admin/mermaid", methods: ["GET", "PUT"] }, // T322: [Show diagrams (Mermaid) in chats] (Akane Chat keeps it and gets Mermaid)
    // v0.8.19.225: [Update Yaori] of the first-run page (Akane Chat finds the folders, shows the folder dialog, starts the Launcher's update)
    { path: "/api/admin/update/candidates", methods: ["GET"] },
    { path: "/api/admin/update/folder", methods: ["POST"] },
    { path: "/api/admin/update/run", methods: ["POST"] },
    // v0.8.19.87 (the icons of the users' pull-down): a user's picture (Akane Chat's /users/<id>.png), read only
    { path: "/users", prefix: true, suffix: ".png", methods: ["GET"] },
    // v0.8.19.122 (the originals are Akane Chat's; Heaven's Door keeps no copy in public/icons): an image partner's icon, read only
    { path: "/icons", prefix: true, suffix: ".svg", methods: ["GET"] },
    { path: "/icons", prefix: true, suffix: ".png", methods: ["GET"] }, // v0.8.23.35.2 (T158): the burger menu's update and power icons
    // v0.8.19.123 (where the original is): the user's own pictures are kept once, by Akane Chat (beside IC-Source's
    // and its own originals); Heaven's Door's pages read and change them here (user-icons.js with its base /api/chat)
    { path: "/api/admin/user-icons", prefix: true, methods: ["GET", "PUT", "DELETE"] },
    { path: "/user-icons", prefix: true, suffix: ".png", methods: ["GET"] },
];

/** The path of Akane Chat a request of the Settings page names (`/api/chat/api/admin/api-keys` → `/api/admin/api-keys`), or null. */
export function chatSettingsTarget(method: string, pathname: string): string | null {
    if (!pathname.startsWith(`${CHAT_PROXY_PREFIX}/`)) return null;
    const target = pathname.slice(CHAT_PROXY_PREFIX.length);
    if (/(^|\/)\.\.?(\/|$)|\/\//u.test(target)) return null;
    const route = CHAT_SETTINGS_ROUTES.find((item) => routeMatches(item, target));
    return route && route.methods.includes(method) ? target : null;
}

/**
 * T311: the requests that change what is on this PC (a removal, [Go back to the previous version]). Akane Chat refuses them while its
 * own setup runs; a setup this window runs is Heaven's Door's own (local-setup.ts), so Heaven's Door refuses them while it runs.
 */
export const LOCAL_CHANGE_TARGETS: readonly string[] = ["/api/admin/local-installed/remove", "/api/admin/local-installed/rollback"];
/** The refusal of `target` while `runner`'s setup runs (local-setup.ts notWhileRunning: 409), or null when it may go to Akane Chat. */
export function localChangeRefused(target: string, runner: { notWhileRunning: () => void }): { status: number; error: string } | null {
    if (!LOCAL_CHANGE_TARGETS.includes(target)) return null;
    try { runner.notWhileRunning(); return null; }
    catch (error) { return { status: (error as { status?: number }).status ?? 409, error: error instanceof Error ? error.message : String(error) }; }
}

/** How long Akane Chat may take for the request (a test picture of an image model as long as Akane Chat waits for it). */
const LONG_TARGETS = ["/api/admin/default-model/apply-all", "/api/admin/local-installed", "/api/admin/local-installed/remove", "/api/admin/local-installed/updates", "/api/admin/local-installed/rollback", "/api/admin/router", "/api/admin/local-llms", "/api/admin/local-remote", "/api/admin/local-file-pick", "/api/admin/backup/folder", "/api/admin/update/folder", "/api/admin/lan-access"];
export function chatTimeoutMs(target: string): number {
    if (target.endsWith("/image-model/test")) return 2_147_483_000; // v0.8.19.64: as long as Akane Chat waits (IMAGE_TEST_TIMEOUT_MS; no 30-minute limit since 0.8.19.63)
    return LONG_TARGETS.includes(target) ? 600_000 : 130_000;
}
