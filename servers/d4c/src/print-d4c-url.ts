// Used by start.cmd to open the browser at the configured port. Prints nothing and exits 1 when
// config/settings.json is missing or invalid; the server then reports the same validation error.
import { serviceSettings } from "./service-settings.ts";

try {
    console.log(`http://127.0.0.1:${serviceSettings().ports.d4c}/`);
} catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
}
