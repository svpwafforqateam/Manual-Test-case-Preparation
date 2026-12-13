import { TestCase } from "../schemas/testcase.schema.js";

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "to",
  "of",
  "in",
  "on",
  "for",
  "with",
  "and",
  "or",
  "is",
  "be",
  "by",
  "at",
  "as",
  "from",
  "that",
  "this",
  "verify",
  "check",
  "user",
  "should",
  "when",
  "into",
]);

function tokenize(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
  const tokens = new Set<string>(words);
  for (let i = 0; i < words.length - 1; i++) {
    tokens.add(`${words[i]}_${words[i + 1]}`);
  }
  return tokens;
}

export function jaccardSimilarity(a: string, b: string): number {
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface DuplicatePair {
  caseIdA: string;
  caseIdB: string;
  scenarioId: string;
  similarity: number;
  titleA: string;
  titleB: string;
}

export function detectNearDuplicateCases(
  testCases: TestCase[],
  threshold = 0.85,
): DuplicatePair[] {
  const pairs: DuplicatePair[] = [];

  const sig = (tc: TestCase) =>
    `${tc.caseTitle} ${tc.subCase} ${tc.testData} ${tc.expectedResult}`;

  for (let i = 0; i < testCases.length; i++) {
    for (let j = i + 1; j < testCases.length; j++) {
      const a = testCases[i];
      const b = testCases[j];
      // Compare cases in same scenario (or exact caseTitle match anywhere)
      const sameScenario = a.scenarioId === b.scenarioId;
      if (!sameScenario && a.caseTitle.toLowerCase() !== b.caseTitle.toLowerCase()) {
        continue;
      }
      const score = jaccardSimilarity(sig(a), sig(b));
      if (score >= threshold) {
        pairs.push({
          caseIdA: a.caseId,
          caseIdB: b.caseId,
          scenarioId: a.scenarioId,
          similarity: Number(score.toFixed(3)),
          titleA: a.caseTitle,
          titleB: b.caseTitle,
        });
      }
    }
  }

  return pairs;
}
