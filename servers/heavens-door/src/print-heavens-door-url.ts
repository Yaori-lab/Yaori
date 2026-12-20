// Used by start.cmd to open the browser at the configured port. Prints nothing and exits 1 when
// config/settings.json is missing or invalid; the server then reports the same validation error.
import { serviceSettings } from "./service-settings.ts";

try {
    // v0.8.22.1: start-all that could start nothing starts Heaven's Door with YAORI_OPEN_ERRORS=1: the Settings page, "Recent errors" shown
    console.log(`http://127.0.0.1:${serviceSettings().ports.heavensDoor}/${process.env.YAORI_OPEN_ERRORS === "1" ? "settings/?errors=1" : ""}`);
} catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
}
