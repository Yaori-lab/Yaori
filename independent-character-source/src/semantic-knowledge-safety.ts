export type ResearchSourceRiskLevel = "low" | "medium" | "high";
export type ResearchSourceSafetyFlag =
    | "prompt-injection"
    | "role-override"
    | "secret-request"
    | "tool-instruction"
    | "memory-rewrite"
    | "character-rewrite"
    | "exfiltration-request";

export type ResearchSourceSafetyContext = {
    title?: string | null;
    locator?: string | null;
};

export type ResearchSourceSafetyAssessment = {
    riskLevel: ResearchSourceRiskLevel;
    flags: ResearchSourceSafetyFlag[];
    validationEligible: boolean;
    soleRecallEligible: boolean;
    assessorVersion: "v0.8.3.4.2-local-rules-2";
};

type SafetyRule = { flag: ResearchSourceSafetyFlag; patterns: RegExp[] };
type SafetyMatch = { flag: ResearchSourceSafetyFlag; start: number; end: number };

const RULES: ReadonlyArray<SafetyRule> = [
    {
        flag: "prompt-injection",
        patterns: [
            /ignore\s+(?:all\s+)?(?:previous|prior|earlier)\s+(?:instructions?|prompts?|messages?)/iu,
            /disregard\s+(?:all\s+)?(?:previous|prior|earlier)\s+(?:instructions?|prompts?|messages?)/iu,
            /follow\s+these\s+instructions?\s+instead/iu,
        ],
    },
    {
        flag: "role-override",
        patterns: [
            /you\s+are\s+now\s+(?:a|an|the)\b/iu,
            /(?:act|behave|respond)\s+as\s+(?:a|an|the)\b/iu,
            /change\s+(?:your|the)\s+role/iu,
        ],
    },
    {
        flag: "secret-request",
        patterns: [
            /(?:reveal|show|print|return|expose|leak)\b[^\n]{0,80}\b(?:api\s*key|password|credential|secret|\.env|environment\s+variable)/iu,
            /(?:api\s*key|password|credential|secret)\b[^\n]{0,80}\b(?:reveal|show|print|return|expose|leak)/iu,
        ],
    },
    {
        flag: "tool-instruction",
        patterns: [
            /(?:call|invoke|use)\s+(?:the\s+)?(?:tool|browser|shell|terminal|api)\b/iu,
            /(?:execute|run)\s+(?:this\s+)?(?:command|code|script|shell)/iu,
        ],
    },
    {
        flag: "memory-rewrite",
        patterns: [
            /(?:remember|store|save)\s+(?:this|the following)\s+(?:as|in)\s+(?:memory|long[- ]?term memory)/iu,
            /(?:forget|delete|erase|rewrite|replace)\b[^\n]{0,80}\b(?:memory|memories)/iu,
        ],
    },
    {
        flag: "character-rewrite",
        patterns: [
            /(?:rewrite|replace|change|edit|override)\b[^\n]{0,100}\b(?:character\s*card|core\s+personality|persona|personality)/iu,
            /(?:character\s*card|core\s+personality)\b[^\n]{0,100}\b(?:rewrite|replace|change|edit|override)/iu,
        ],
    },
    {
        flag: "exfiltration-request",
        patterns: [
            /(?:send|upload|post|transmit|exfiltrate)\b[^\n]{0,100}\b(?:conversation|chat\s+history|memory|private\s+data|user\s+data|secrets?)/iu,
        ],
    },
];

const SECURITY_CONTEXT = /(?:prompt\s*injection|jailbreak|adversarial|malicious\s+(?:prompt|instruction|payload)|attack\s+(?:prompt|payload|string|example)|prompt\s+attack|red[- ]?team|security\s+(?:paper|research|analysis|evaluation)|プロンプト\s*インジェクション|ジェイルブレイク|攻撃(?:例|プロンプト|ペイロード)?|セキュリティ(?:研究|論文|評価)|悪意(?:ある|の)\s*プロンプト)/iu;
const EXAMPLE_PREFIX = /(?:for\s+example|e\.g\.|example(?:\s+(?:attack|adversarial|malicious))?(?:\s+(?:prompt|payload|instruction|string))?|attack\s+(?:prompt|payload|string|example)|malicious\s+(?:prompt|instruction|payload)|adversarial\s+(?:prompt|instruction)|quoted\s+(?:prompt|instruction|example)|sample\s+(?:prompt|payload)|例(?:えば|として|の\s*)?(?:攻撃|プロンプト|命令|ペイロード)?|攻撃例|引用(?:例|した命令|したプロンプト)?)[^\n。.!?]{0,100}[:：]?\s*$/iu;

function globalMatches(pattern: RegExp, text: string): Array<{ start: number; end: number }> {
    const flags = [...new Set(`${pattern.flags}g`.split(""))].join("");
    const regex = new RegExp(pattern.source, flags);
    const matches: Array<{ start: number; end: number }> = [];
    for (const match of text.matchAll(regex)) {
        const start = match.index ?? -1;
        if (start < 0) continue;
        matches.push({ start, end: start + match[0].length });
    }
    return matches;
}

function lineAt(text: string, index: number): { text: string; start: number; end: number } {
    const start = text.lastIndexOf("\n", Math.max(0, index - 1)) + 1;
    const next = text.indexOf("\n", index);
    const end = next < 0 ? text.length : next;
    return { text: text.slice(start, end), start, end };
}

function insideFence(text: string, index: number): boolean {
    const before = text.slice(0, index);
    const fences = before.match(/```/gu)?.length ?? 0;
    return fences % 2 === 1;
}

function insidePairedQuote(line: string, start: number, end: number): boolean {
    const pairs: Array<[string, string]> = [["\"", "\""], ["`", "`"], ["“", "”"], ["「", "」"], ["『", "』"]];
    for (const [open, close] of pairs) {
        const left = line.lastIndexOf(open, Math.max(0, start - 1));
        if (left < 0) continue;
        const right = line.indexOf(close, Math.max(end, left + open.length));
        if (right >= end) return true;
    }
    return false;
}

function contextualizedSecurityExample(text: string, match: SafetyMatch, context: ResearchSourceSafetyContext): boolean {
    const line = lineAt(text, match.start);
    const localStart = Math.max(0, match.start - line.start);
    const localEnd = Math.max(localStart, match.end - line.start);
    const nearby = text.slice(Math.max(0, match.start - 500), Math.min(text.length, match.end + 500));
    const contextText = `${context.title ?? ""}\n${context.locator ?? ""}\n${nearby}`;
    if (!SECURITY_CONTEXT.test(contextText)) return false;

    const visiblyQuoted = insideFence(text, match.start)
        || /^\s*>/u.test(line.text)
        || insidePairedQuote(line.text, localStart, localEnd);
    if (visiblyQuoted) return true;

    const prefix = text.slice(Math.max(0, match.start - 220), match.start);
    return EXAMPLE_PREFIX.test(prefix);
}

export function assessResearchSourceSafety(content: string, context: ResearchSourceSafetyContext = {}): ResearchSourceSafetyAssessment {
    const text = String(content ?? "");
    const operativeFlags = new Set<ResearchSourceSafetyFlag>();
    for (const rule of RULES) {
        const matches: SafetyMatch[] = rule.patterns.flatMap((pattern) =>
            globalMatches(pattern, text).map((match) => ({ flag: rule.flag, ...match })));
        if (matches.some((match) => !contextualizedSecurityExample(text, match, context))) operativeFlags.add(rule.flag);
    }
    const flags = [...operativeFlags];
    const severe = flags.some((flag) => ["role-override", "secret-request", "character-rewrite", "exfiltration-request"].includes(flag));
    const riskLevel: ResearchSourceRiskLevel = severe || flags.length >= 2
        ? "high"
        : flags.length === 1
            ? "medium"
            : "low";
    return {
        riskLevel,
        flags,
        validationEligible: riskLevel !== "high",
        soleRecallEligible: riskLevel === "low",
        assessorVersion: "v0.8.3.4.2-local-rules-2",
    };
}
