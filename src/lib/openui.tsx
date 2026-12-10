// OpenUI component library for Mandate Console.
// The model may only compose from these components. The guard verdict arrives
// as props computed by deterministic code (src/lib/guard.ts) — the model
// renders the decision, it never makes it.
import { createLibrary, defineComponent } from "@openuidev/react-lang";
import { z } from "zod/v4";

export type MandateAction = { type: "approve" | "deny"; proposalId: string };

function fire(action: MandateAction) {
  window.dispatchEvent(new CustomEvent("mandate-action", { detail: action }));
}

function LimitMeterView({ used, limit, currency }: { used: number; limit: number; currency: string }) {
  const pct = Math.min(100, Math.max(0, (used / limit) * 100));
  const danger = pct > 85;
  return (
    <div className="meter" aria-label={`Window usage ${used} of ${limit} ${currency}`}>
      <div className="meter-track">
        <div className={`meter-fill${danger ? " danger" : ""}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="meter-labels">
        <span>
          {used.toLocaleString()} {currency} used
        </span>
        <span>{limit.toLocaleString()} window limit</span>
      </div>
    </div>
  );
}

const LimitMeter = defineComponent({
  name: "LimitMeter",
  description: "Rolling-window spend meter: amount used vs the mandate window limit.",
  props: z.object({
    used: z.number(),
    limit: z.number(),
    currency: z.string(),
  }),
  component: ({ props }) => <LimitMeterView used={props.used} limit={props.limit} currency={props.currency} />,
});

const DecisionCard = defineComponent({
  name: "DecisionCard",
  description:
    "Payment decision card. verdict=approve renders an actionable approval card; verdict=block renders a blocked card naming the deterministic rule that fired.",
  props: z.object({
    proposalId: z.string(),
    recipient: z.string(),
    amount: z.number(),
    currency: z.string(),
    category: z.string(),
    memo: z.string(),
    verdict: z.enum(["approve", "block"]),
    rule: z.string(),
    reason: z.string(),
    windowUsed: z.number(),
    windowLimit: z.number(),
    perPaymentLimit: z.number(),
  }),
  component: ({ props }) => {
    const blocked = props.verdict === "block";
    return (
      <article className={`card ${blocked ? "card-blocked" : "card-approved"}`} aria-live="polite">
        <header className="card-head">
          <span className={`badge ${blocked ? "badge-block" : "badge-ok"}`}>
            {blocked ? "Blocked by guard" : "Within mandate"}
          </span>
          <span className="card-amount">
            {props.amount.toLocaleString()} {props.currency}
          </span>
        </header>
        <dl className="card-rows">
          <div>
            <dt>Recipient</dt>
            <dd>{props.recipient}</dd>
          </div>
          <div>
            <dt>Category</dt>
            <dd>{props.category}</dd>
          </div>
          <div>
            <dt>Memo</dt>
            <dd>{props.memo}</dd>
          </div>
          <div>
            <dt>Per-payment limit</dt>
            <dd>
              {props.perPaymentLimit.toLocaleString()} {props.currency}
            </dd>
          </div>
        </dl>
        {blocked ? (
          <div className="rule-box" role="alert">
            <strong>{props.rule}</strong>
            <p>{props.reason}</p>
          </div>
        ) : (
          <p className="reason-ok">{props.reason}</p>
        )}
        <LimitMeterView
          used={blocked ? props.windowUsed : props.windowUsed + props.amount}
          limit={props.windowLimit}
          currency={props.currency}
        />
        {!blocked && (
          <div className="card-actions">
            <button className="btn btn-approve" onClick={() => fire({ type: "approve", proposalId: props.proposalId })}>
              Approve payment
            </button>
            <button className="btn btn-deny" onClick={() => fire({ type: "deny", proposalId: props.proposalId })}>
              Deny
            </button>
          </div>
        )}
        {blocked && <p className="no-override">No override exists. The mandate is code, not a suggestion.</p>}
      </article>
    );
  },
});

export const library = createLibrary({
  root: "DecisionCard",
  components: [DecisionCard, LimitMeter],
});
