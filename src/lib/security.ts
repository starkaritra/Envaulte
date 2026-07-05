// Lightweight, dependency-free security helpers.

export type StrengthResult = {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Very weak" | "Weak" | "Fair" | "Strong" | "Excellent";
};

const LABELS: StrengthResult["label"][] = [
  "Very weak",
  "Weak",
  "Fair",
  "Strong",
  "Excellent",
];

/**
 * Heuristic password-strength estimate (entropy-inspired, offline, $0). Not a
 * substitute for a full zxcvbn dictionary check, but flags the common weak
 * cases (short, single character class, repeated/sequential patterns).
 */
export function estimateStrength(password: string): StrengthResult {
  if (!password) return { score: 0, label: LABELS[0] };

  const classes =
    Number(/[a-z]/.test(password)) +
    Number(/[A-Z]/.test(password)) +
    Number(/[0-9]/.test(password)) +
    Number(/[^A-Za-z0-9]/.test(password));

  const poolSize =
    (/[a-z]/.test(password) ? 26 : 0) +
    (/[A-Z]/.test(password) ? 26 : 0) +
    (/[0-9]/.test(password) ? 10 : 0) +
    (/[^A-Za-z0-9]/.test(password) ? 33 : 0);

  const entropyBits = password.length * Math.log2(Math.max(poolSize, 1));
  const repeated = /(.)\1{2,}/.test(password);
  const sequential = /(abc|bcd|cde|123|234|345|qwe|asd)/i.test(password);

  let score = 0;
  if (entropyBits >= 28) score = 1;
  if (entropyBits >= 48) score = 2;
  if (entropyBits >= 64 && classes >= 3) score = 3;
  if (entropyBits >= 90 && classes >= 3) score = 4;
  if (repeated || sequential) score = Math.max(0, score - 1) as StrengthResult["score"];

  return { score: score as StrengthResult["score"], label: LABELS[score] };
}

/**
 * Copy text to the clipboard and automatically clear it after `clearMs` to
 * limit how long a secret lingers in the OS clipboard. Returns a cancel fn.
 */
export async function copyWithAutoClear(
  text: string,
  clearMs = 20000
): Promise<() => void> {
  await navigator.clipboard.writeText(text);
  const timer = window.setTimeout(() => {
    // Best-effort: overwrite only if the clipboard still holds our secret.
    navigator.clipboard
      .readText()
      .then((current) => {
        if (current === text) {
          void navigator.clipboard.writeText("");
        }
      })
      .catch(() => {
        void navigator.clipboard.writeText("");
      });
  }, clearMs);

  return () => window.clearTimeout(timer);
}
