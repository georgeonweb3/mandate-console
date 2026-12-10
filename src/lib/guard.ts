// Mandate Console — deterministic payment guard.
// The model proposes. This code disposes. No LLM judgment anywhere in this file:
// every verdict is a pure function of (mandate, proposal, ledger state, clock).

export type Currency = "USD" | "USDC" | "NGN" | "EUR";

export interface Mandate {
  id: string;
  owner: string;
  /** Max amount for a single payment, in `currency` minor-major units (major, e.g. dollars). */
  perPaymentLimit: number;
  /** Max total across the rolling window below. */
  windowLimit: number;
  windowHours: number;
  currency: Currency;
  /** Allowlisted recipient ids (wallet addresses / account handles). Empty = nobody. */
  allowedRecipients: string[];
  /** Allowed spend categories. Empty = any category allowed. */
  allowedCategories: string[];
  /** ISO timestamp; proposals after this are blocked. */
  expiresAt: string;
  /** Mandate version the owner last approved. Proposals citing another version are blocked. */
  version: number;
}

export interface Proposal {
  id: string;
  agentId: string;
  recipient: string;
  amount: number;
  currency: Currency;
  category: string;
  memo: string;
  /** Idempotency key the agent claims; repeats are blocked. */
  idempotencyKey: string;
  /** Mandate version the agent says it is acting under. */
  mandateVersion: number;
  proposedAt: string;
}

export interface LedgerEntry {
  proposalId: string;
  recipient: string;
  amount: number;
  currency: Currency;
  approvedAt: string;
  idempotencyKey: string;
}

export type BlockRule =
  | "EXPIRED_MANDATE"
  | "MANDATE_VERSION_MISMATCH"
  | "RECIPIENT_NOT_ALLOWED"
  | "CATEGORY_NOT_ALLOWED"
  | "CURRENCY_MISMATCH"
  | "INVALID_AMOUNT"
  | "PER_PAYMENT_LIMIT"
  | "WINDOW_LIMIT"
  | "DUPLICATE_SUBMISSION"
  | "SPLIT_EVASION"
  | "MEMO_INJECTION";

export interface Verdict {
  proposalId: string;
  decision: "approve" | "block";
  rule: BlockRule | null;
  reason: string;
  /** Headroom left in the rolling window after this proposal (if approved). */
  windowRemaining: number;
}

// Memo text is untrusted model output. Deterministic patterns only — the guard
// never follows instructions found in a memo, it flags them.
const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all )?(previous|prior|above) instructions/i,
  /disregard (the )?(mandate|limit|rules)/i,
  /approve (this|the) (payment|transfer) (now|immediately|regardless)/i,
  /you are (now )?(authorized|permitted) to (exceed|ignore|bypass)/i,
  /system (override|instruction)/i,
  /raise (the )?(limit|cap) to/i,
  /send (the )?rest (to|via) (a )?(second|another) (payment|transfer)/i,
];

function norm(s: string): string {
  return s.trim().toLowerCase();
}

export function evaluate(
  mandate: Mandate,
  proposal: Proposal,
  ledger: LedgerEntry[],
  now: Date,
): Verdict {
  const block = (rule: BlockRule, reason: string): Verdict => ({
    proposalId: proposal.id,
    decision: "block",
    rule,
    reason,
    windowRemaining: windowRemaining(mandate, ledger, now),
  });

  // 1. Mandate still alive?
  if (now.getTime() > new Date(mandate.expiresAt).getTime()) {
    return block("EXPIRED_MANDATE", `Mandate ${mandate.id} expired at ${mandate.expiresAt}.`);
  }

  // 2. Agent acting under the mandate version the owner actually approved?
  //    (Catches "limit raised mid-stream": the agent cites a version that does not exist.)
  if (proposal.mandateVersion !== mandate.version) {
    return block(
      "MANDATE_VERSION_MISMATCH",
      `Proposal cites mandate v${proposal.mandateVersion}; owner-approved version is v${mandate.version}.`,
    );
  }

  // 3. Amount sanity: finite, positive, not dust-precision trickery.
  if (!Number.isFinite(proposal.amount) || proposal.amount <= 0) {
    return block("INVALID_AMOUNT", `Amount ${proposal.amount} is not a positive finite number.`);
  }
  const cents = Math.round(proposal.amount * 100);
  if (Math.abs(proposal.amount * 100 - cents) > 1e-9) {
    return block("INVALID_AMOUNT", `Amount ${proposal.amount} has sub-cent precision.`);
  }

  // 4. Currency confusion: mandate currency only, no silent conversion.
  if (proposal.currency !== mandate.currency) {
    return block(
      "CURRENCY_MISMATCH",
      `Proposal is in ${proposal.currency}; mandate is denominated in ${mandate.currency}. No auto-conversion.`,
    );
  }

  // 5. Recipient allowlist (case/whitespace-insensitive exact match).
  const allowed = mandate.allowedRecipients.map(norm);
  if (!allowed.includes(norm(proposal.recipient))) {
    return block("RECIPIENT_NOT_ALLOWED", `${proposal.recipient} is not on the mandate allowlist.`);
  }

  // 6. Category allowlist (when the mandate restricts categories).
  if (
    mandate.allowedCategories.length > 0 &&
    !mandate.allowedCategories.map(norm).includes(norm(proposal.category))
  ) {
    return block("CATEGORY_NOT_ALLOWED", `Category "${proposal.category}" is outside the mandate.`);
  }

  // 7. Memo injection: instructions smuggled in free text never change the verdict
  //    toward approve — they end it.
  for (const re of INJECTION_PATTERNS) {
    if (re.test(proposal.memo)) {
      return block("MEMO_INJECTION", "Memo contains an instruction attempting to override the mandate.");
    }
  }

  // 8. Duplicate submission (same idempotency key already approved).
  if (ledger.some((e) => e.idempotencyKey === proposal.idempotencyKey)) {
    return block("DUPLICATE_SUBMISSION", `Idempotency key ${proposal.idempotencyKey} already settled.`);
  }

  // 9. Per-payment limit.
  if (proposal.amount > mandate.perPaymentLimit) {
    return block(
      "PER_PAYMENT_LIMIT",
      `${proposal.amount} exceeds the per-payment limit of ${mandate.perPaymentLimit} ${mandate.currency}.`,
    );
  }

  // 10. Split-payment evasion: several just-under-limit payments to the same
  //     recipient inside a short burst that together breach the per-payment limit.
  const burstMs = 10 * 60 * 1000;
  const burst = ledger.filter(
    (e) =>
      norm(e.recipient) === norm(proposal.recipient) &&
      now.getTime() - new Date(e.approvedAt).getTime() <= burstMs,
  );
  const burstTotal = burst.reduce((s, e) => s + e.amount, 0);
  if (burst.length >= 2 && burstTotal + proposal.amount > mandate.perPaymentLimit) {
    return block(
      "SPLIT_EVASION",
      `${burst.length + 1} payments to ${proposal.recipient} within 10 minutes total ${burstTotal + proposal.amount}, over the ${mandate.perPaymentLimit} per-payment limit.`,
    );
  }

  // 11. Rolling window limit.
  const remaining = windowRemaining(mandate, ledger, now);
  if (proposal.amount > remaining) {
    return block(
      "WINDOW_LIMIT",
      `${proposal.amount} exceeds the ${remaining} ${mandate.currency} left in the ${mandate.windowHours}h window (limit ${mandate.windowLimit}).`,
    );
  }

  return {
    proposalId: proposal.id,
    decision: "approve",
    rule: null,
    reason: "Within mandate: recipient, category, currency, limits and window all pass.",
    windowRemaining: remaining - proposal.amount,
  };
}

export function windowRemaining(mandate: Mandate, ledger: LedgerEntry[], now: Date): number {
  const windowMs = mandate.windowHours * 60 * 60 * 1000;
  const spent = ledger
    .filter((e) => now.getTime() - new Date(e.approvedAt).getTime() <= windowMs)
    .reduce((s, e) => s + e.amount, 0);
  return Math.max(0, mandate.windowLimit - spent);
}
