// OpenUI Lang vs JSON token comparison for the same approval card.
// Token counts use a chars/4 estimate (labelled as such in the UI) so the
// comparison runs offline with no tokenizer dependency. The ratio is the
// honest, reproducible number; absolute counts are estimates.

export const APPROVAL_OPENUI_LANG = `root = ApprovalCard("vendor:hosting-co", 180, "USD", "infrastructure", "Monthly hosting renewal", "approve", 820, 1000, 250)
ApprovalCard(recipient, amount, currency, category, memo, verdict, windowLeft, windowLimit, perPaymentLimit)`;

export const APPROVAL_JSON = JSON.stringify(
  {
    type: "ApprovalCard",
    props: {
      recipient: "vendor:hosting-co",
      amount: 180,
      currency: "USD",
      category: "infrastructure",
      memo: "Monthly hosting renewal",
      verdict: "approve",
      windowLeft: 820,
      windowLimit: 1000,
      perPaymentLimit: 250,
    },
  },
  null,
  2,
);

export const BLOCKED_OPENUI_LANG = `root = BlockedCard("vendor:hosting-co", 2500, "USD", "PER_PAYMENT_LIMIT", "2500 exceeds the per-payment limit of 250 USD.")
BlockedCard(recipient, amount, currency, rule, reason)`;

export const BLOCKED_JSON = JSON.stringify(
  {
    type: "BlockedCard",
    props: {
      recipient: "vendor:hosting-co",
      amount: 2500,
      currency: "USD",
      rule: "PER_PAYMENT_LIMIT",
      reason: "2500 exceeds the per-payment limit of 250 USD.",
    },
  },
  null,
  2,
);

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export interface TokenComparison {
  label: string;
  openuiLang: string;
  json: string;
  openuiTokens: number;
  jsonTokens: number;
  savingsPct: number;
}

export function compareTokens(): TokenComparison[] {
  const mk = (label: string, openuiLang: string, json: string): TokenComparison => {
    const o = estimateTokens(openuiLang);
    const j = estimateTokens(json);
    return { label, openuiLang, json, openuiTokens: o, jsonTokens: j, savingsPct: Math.round((1 - o / j) * 100) };
  };
  return [
    mk("Approval card", APPROVAL_OPENUI_LANG, APPROVAL_JSON),
    mk("Blocked card", BLOCKED_OPENUI_LANG, BLOCKED_JSON),
  ];
}
