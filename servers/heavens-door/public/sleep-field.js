// T339 (R13: one place for a form's sleep hours): the bedtime and wake-up time fields of a Character's form, [Detailed settings] of
// the editor (app.js) and of the screen that adds a Character (create/app.js). The rules are sleep-hours.js's (who sleeps, the age's default, what is saved);
// this file is the form's part: the two time fields, the line that tells the age's default, and the date of birth they follow.
import { CLOCK, ageOn, defaultSleepHours, sleepHoursPayload } from "./sleep-hours.js";

/**
 * The form's sleep hours. `t`: the screen's words; `today()`: today as { year, month, day } in the zone the screen shows dates in.
 * - fill(cognition): the card's times, else the default of the age (the date of birth in the form).
 * - payload(): the cognition fields to save (none when the times are the age's default); a time that is not HH:MM is an error.
 * - followDefault(): after a new date of birth, times that were the old age's default move to the new one (changed times stay).
 * - redraw(): the line of the default again (the screen's language changed).
 * - state(): the two times as shown.
 */
export function installSleepField(doc, { t, today }) {
    const bed = doc.getElementById("character-sleep-bed-time"), wake = doc.getElementById("character-sleep-wake-time");
    const birthDate = doc.getElementById("character-birth-date"), note = doc.getElementById("character-sleep-default-note");
    let shown = null;
    const defaults = () => defaultSleepHours(ageOn(birthDate.value, today()));
    const show = (hours) => { note.textContent = t("character.sleepDefault", { bed: hours.bedTime, wake: hours.wakeTime }); };
    function fill(cognition) {
        const hours = defaults();
        bed.value = cognition?.sleepBedTime ?? hours.bedTime; wake.value = cognition?.sleepWakeTime ?? hours.wakeTime;
        shown = hours; show(hours);
    }
    function payload() {
        if (!CLOCK.test(bed.value) || !CLOCK.test(wake.value)) throw new Error(t("error.sleepHours"));
        return sleepHoursPayload(bed.value, wake.value, defaults());
    }
    function followDefault() {
        const before = shown, after = defaults(); shown = after;
        if (before && bed.value === before.bedTime && wake.value === before.wakeTime) { bed.value = after.bedTime; wake.value = after.wakeTime; }
        show(after);
    }
    return { fill, payload, followDefault, redraw: () => show(defaults()), state: () => [bed.value, wake.value] };
}
