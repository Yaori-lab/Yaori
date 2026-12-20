// Used by start.cmd to open the browser at the configured address. Prints nothing and exits 1 when
// config/settings.json is missing or invalid; the server then reports the same validation error.
import { monitorOrigin } from "./service-settings.ts";

try {
    console.log(`${monitorOrigin()}/`);
} catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
}
