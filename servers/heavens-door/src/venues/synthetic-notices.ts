/**
 * v0.8.22.102 (T84, R13): the default line a Synthetic's posts carry: Japanese on a service for Japan, else English. A592-04 (the
 * 0.9.59.2 audit, T53): the same file in the Character (venues/venue-write-policy.ts gives it), Heaven's Door (its form shows it) and
 * Akane Chat (public-report.ts keeps the line of a post to Yaori's GitHub apart from its text, which is scrubbed and cut).
 */
export const SYNTHETIC_NOTICES = Object.freeze({ japan: "（この投稿は Synthetic〈AI〉によるものです）", other: "[Posted by a Synthetic (AI) character]" });
