// T350: the types of key-company.js, for the programs that read the one definition of the companies.
export type Company = { base: string; starts?: string[]; mark?: RegExp; like?: RegExp; mixed?: boolean; unusable?: string[]; name?: string; keysUrl?: string; keyUrl?: string; keyPost?: boolean; models?: string[] };
type Direct = "anthropic" | "deepseek" | "google" | "meta" | "mistral" | "moonshot" | "openai" | "sakana" | "xai";
export const COMPANIES: Readonly<Record<string, Company>> & Readonly<Record<Direct, Company>>;
