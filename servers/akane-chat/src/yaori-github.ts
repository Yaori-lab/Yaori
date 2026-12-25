/**
 * T53 (Characters may write on Yaori's public GitHub, and only there): the one place that says which repository
 * that is and which of its pages a comment may go to. The Character (issue-report.ts) and Akane Chat (public-report.ts, update.ts)
 * read this same file (the two copies are kept byte for byte alike), so no setting and no other repository can be written on: a new
 * Issue always goes to PUBLIC_REPOSITORY, and a comment only to an Issue, a Discussion or a pull request of it.
 */
export const PUBLIC_REPOSITORY = "Yaori-lab/Yaori";

/** A line that names a page of GitHub (with or without https:// and www.): a post written to GitHub's page, not a title. */
export function namesGithubPage(line: string): boolean {
    return /^(?:https?:\/\/)?(?:www\.)?github\.com\//iu.test(line.trim());
}

/**
 * The page of Yaori's public repository a comment goes to, written the one way (https://github.com/Yaori-lab/Yaori/issues/12), or
 * null: a page of another repository, or a page of it that is not one Issue, Discussion or pull request.
 */
export function yaoriThreadUrl(line: string): string | null {
    const found = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+)\/(issues|discussions|pull)\/([1-9][0-9]*)(?:[/?#][^\s]*)?$/iu.exec(line.trim());
    if (!found || `${found[1]}/${found[2]}`.toLowerCase() !== PUBLIC_REPOSITORY.toLowerCase()) return null;
    return `https://github.com/${PUBLIC_REPOSITORY}/${found[3]!.toLowerCase()}/${found[4]}`;
}
