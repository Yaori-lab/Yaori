import { keyTakenOut } from "./service-said.ts";

/**
 * T338 (R13: from image-call.ts, the one place for an image model's failure and an AI model's): the API key a call was made with
 * taken out of its failure's words and stack. What else the failure carries (the service's answer) is its caller's to clean. Words
 * without the key are not touched; and the words are defined, not assigned: an aborted call's failure (DOMException) has only a getter.
 */
export function takeKeyOutOfError(error: Error, key: string): void {
    const said = error.message, clean = keyTakenOut(said, key);
    if (clean === said) return;
    Object.defineProperty(error, "message", { value: clean, writable: true, configurable: true, enumerable: false });
    if (error.stack) error.stack = error.stack.replace(said, () => clean); // the stack begins with the words
}
