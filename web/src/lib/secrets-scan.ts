export const SECRET_SHAPES: readonly [string, RegExp][] = [
  ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["Supabase secret key", /sb[_]secret[_][A-Za-z0-9_-]{20,}/],
  ["JSON web token", /eyJ[\w-]{20,}\.eyJ[\w-]{20,}\.[\w-]{20,}/],
  ["Google API key", /AIza[0-9A-Za-z_-]{35}/],
  ["Google OAuth secret", /GOCSPX-[0-9A-Za-z_-]{20,}/],
  ["GitHub token", /gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{50,}/],
  ["AWS access key id", /AKIA[0-9A-Z]{16}/],
  ["database URL with a password", /postgres(ql)?:\/\/[^\s:/@]+:[^\s@[<$]+@/],
];

export function secretKindsIn(text: string): string[] {
  return SECRET_SHAPES.filter(([, shape]) => shape.test(text)).map(
    ([name]) => name,
  );
}

export type HistorySecretFinding = {
  commit: string;
  path: string;
  kind: string;
};

/**
 * Incrementally scans added lines from git log -p. Removed lines are ignored:
 * any secret introduced in history is present on an added line in its commit.
 * Findings contain only the commit, path and pattern name—never the value.
 */
export class GitPatchScanner {
  private commit = "unknown";
  private path = "unknown";
  private readonly found = new Map<string, HistorySecretFinding>();
  commitCount = 0;

  consume(line: string): void {
    if (line.startsWith("__CMAT_COMMIT__")) {
      this.commit = line.slice("__CMAT_COMMIT__".length);
      this.path = "unknown";
      this.commitCount += 1;
      return;
    }
    if (line.startsWith("diff --git ")) {
      const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
      this.path = match?.[2] ?? "unknown";
      return;
    }
    if (!line.startsWith("+") || line.startsWith("+++")) return;

    for (const kind of secretKindsIn(line.slice(1))) {
      const finding = {
        commit: this.commit,
        path: this.path,
        kind,
      };
      this.found.set(
        [finding.commit, finding.path, finding.kind].join("\0"),
        finding,
      );
    }
  }

  get findings(): HistorySecretFinding[] {
    return [...this.found.values()];
  }
}
