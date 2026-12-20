/**
 * v0.8.22.50: the Character's call of an image model. It is image-generation.ts's generateImage (the same file in Akane
 * Chat and Heaven's Door, whose test pictures are asked also with a key that is not saved yet, and say nothing in the log);
 * here, a service that answers 4xx to a call made with the Character's API key is an error in the log, as for every AI
 * service (service-said.ts clientErrorLine: the provider, the image model, the HTTP status, what the service answered,
 * never the key). A call without a key (a local image server) says nothing. The failure goes on as it was (the next image
 * model of the chain is tried by the caller); v0.8.22.54: without the key in its words.
 */
import { ImageGenerationError, generateImage as askForPicture } from "./image-generation.ts";
import { clientErrorLine, keyTakenOut } from "./service-said.ts";
import { isPolicyError } from "./policy-refusal.ts"; // v0.8.23.20.1 (T130): the one judgment of a refusal

/**
 * v0.8.22.54: the failure, with the key the call was made with taken out of what it says (a service's answer that repeats the
 * key is in the failure's words, its first characters: also the head of a key the cut went through). The words go into the
 * log's line of a picture that could not be made, into the chat's process log, and to the speaking model that rewrites its
 * utterance: none of them is to hold the key, and neither is anything else the failure carries (the answer's body, the stack). A failure of a call without a key, or one that says nothing of the key, is as it was.
 */
function withoutKey(error: unknown, key: string | undefined): unknown {
    if (!(error instanceof ImageGenerationError) || !key) return error;
    const said = error.message;
    error.message = keyTakenOut(said, key);
    error.body = keyTakenOut(error.body, key); // what the service answered, whole: read for the line of a refused call, before this
    if (error.stack) error.stack = error.stack.replace(said, () => error.message); // the stack begins with the words
    return error;
}

export async function generateImage(...[entry, prompt, deps, override]: Parameters<typeof askForPicture>): ReturnType<typeof askForPicture> {
    let used: string | undefined; // the key the call was made with (asked once, by the call itself)
    try { return await askForPicture(entry, prompt, { ...deps, apiKey: (envName) => (used = deps.apiKey(envName)) }, override); }
    catch (error) {
        const line = error instanceof ImageGenerationError && used && !isPolicyError(error) ? clientErrorLine(entry.provider, entry.label, error.status, error.body, () => used) : null;
        if (line) console.error(line);
        throw withoutKey(error, used);
    }
}
