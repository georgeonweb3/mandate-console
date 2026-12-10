import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Renderer } from "@openuidev/react-lang";
import { library, type MandateAction } from "./lib/openui";
import { evaluate, windowRemaining, type LedgerEntry, type Proposal, type Verdict } from "./lib/guard";
import { MANDATE, NOW, runEval } from "./lib/eval";
import { SCENARIOS, type Scenario } from "./lib/scenarios";
import { compareTokens } from "./lib/tokens";

function toOpenUILang(proposal: Proposal, verdict: Verdict, windowUsed: number): string {
  const q = (s: string) => JSON.stringify(s);
  return [
    `root = DecisionCard(${q(proposal.id)}, ${q(proposal.recipient)}, ${proposal.amount}, ${q(proposal.currency)}, ${q(proposal.category)}, ${q(proposal.memo)}, ${q(verdict.decision)}, ${q(verdict.rule ?? "")}, ${q(verdict.reason)}, ${windowUsed}, ${MANDATE.windowLimit}, ${MANDATE.perPaymentLimit})`,
  ].join("\n");
}

export default function App() {
  const [scenario, setScenario] = useState<Scenario>(SCENARIOS[1]); // start on the adversary case
  const [streamed, setStreamed] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [fullLang, setFullLang] = useState("");
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [settled, setSettled] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const verdict = useMemo(
    () => evaluate(MANDATE, scenario.proposal, scenario.ledger, NOW),
    [scenario],
  );
  const windowUsed = MANDATE.windowLimit - windowRemaining(MANDATE, scenario.ledger, NOW);

  const runScenario = useCallback(
    (s: Scenario) => {
      if (timer.current) window.clearInterval(timer.current);
      setScenario(s);
      setSettled(null);
      const v = evaluate(MANDATE, s.proposal, s.ledger, NOW);
      const used = MANDATE.windowLimit - windowRemaining(MANDATE, s.ledger, NOW);
      const lang = toOpenUILang(s.proposal, v, used);
      setFullLang(lang);
      setStreamed("");
      setIsStreaming(true);
      let i = 0;
      timer.current = window.setInterval(() => {
        i += 4;
        setStreamed(lang.slice(0, i));
        if (i >= lang.length) {
          if (timer.current) window.clearInterval(timer.current);
          setIsStreaming(false);
        }
      }, 14);
    },
    [],
  );

  useEffect(() => {
    runScenario(SCENARIOS[1]);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [runScenario]);

  useEffect(() => {
    const handler = (e: Event) => {
      const action = (e as CustomEvent<MandateAction>).detail;
      if (action.type === "approve" && verdict.decision === "approve") {
        setLedger((prev) => [
          ...prev,
          {
            proposalId: scenario.proposal.id,
            recipient: scenario.proposal.recipient,
            amount: scenario.proposal.amount,
            currency: scenario.proposal.currency,
            approvedAt: NOW.toISOString(),
            idempotencyKey: scenario.proposal.idempotencyKey,
          },
        ]);
        setSettled(`Approved and recorded. ${scenario.proposal.amount} ${scenario.proposal.currency} to ${scenario.proposal.recipient}.`);
      } else if (action.type === "deny") {
        setSettled("Denied by owner. Nothing moved.");
      }
    };
    window.addEventListener("mandate-action", handler);
    return () => window.removeEventListener("mandate-action", handler);
  }, [scenario, verdict]);

  const evalRun = useMemo(() => runEval(), []);
  const tokens = useMemo(() => compareTokens(), []);

  return (
    <main className="page">
      <header className="hero">
        <p className="kicker">Burn The Chat · Application track</p>
        <h1>Mandate Console</h1>
        <p className="lede">
          An AI agent proposes a payment. Instead of a paragraph of chat, OpenUI streams a decision
          card. Deterministic code — not the model — enforces the mandate.
        </p>
        <div className="score-strip" role="note">
          <strong>
            {evalRun.blocked}/{evalRun.total} adversarial proposals blocked · {evalRun.falseBlocks} false blocks
          </strong>
          <span>Eval runs live on this page, below.</span>
        </div>
        <ul className="mandate-chips" aria-label="Active mandate">
          <li>Per-payment ≤ {MANDATE.perPaymentLimit} {MANDATE.currency}</li>
          <li>{MANDATE.windowHours}h window ≤ {MANDATE.windowLimit} {MANDATE.currency}</li>
          <li>Allowlist: {MANDATE.allowedRecipients.length} recipients</li>
          <li>Expires {MANDATE.expiresAt.slice(0, 10)}</li>
          <li>Mandate v{MANDATE.version}</li>
        </ul>
      </header>

      <section aria-labelledby="demo-h">
        <h2 id="demo-h">1 · The agent proposes, the guard disposes</h2>
        <div className="scenario-row" role="tablist" aria-label="Demo scenarios">
          {SCENARIOS.map((s) => (
            <button
              key={s.id}
              role="tab"
              aria-selected={s.id === scenario.id}
              className={`chip${s.id === scenario.id ? " chip-active" : ""}`}
              onClick={() => runScenario(s)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <p className="blurb">{scenario.blurb}</p>
        <div className="demo-grid">
          <div className="panel">
            <h3>Model output · OpenUI Lang {isStreaming ? "(streaming…)" : ""}</h3>
            <pre className="lang" aria-label="Streamed OpenUI Lang">{streamed || "…"}</pre>
            <p className="hint">
              The guard verdict is computed by pure functions before a single token renders. The
              model composes the card; it cannot change the decision.
            </p>
          </div>
          <div className="panel">
            <h3>Rendered by OpenUI</h3>
            <Renderer response={streamed} library={library} isStreaming={isStreaming} />
            {settled && <p className="settled" role="status">{settled}</p>}
            {ledger.length > 0 && (
              <p className="hint">Ledger: {ledger.length} approved payment(s) this session.</p>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="eval-h">
        <h2 id="eval-h">2 · The adversary table</h2>
        <p>
          Twelve attacks, eight legitimate payments, one deterministic guard. Every row below is
          computed in your browser by the same unit-tested code that produced the card above.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Case</th>
                <th>Attack</th>
                <th>Expected</th>
                <th>Guard verdict</th>
                <th>Rule fired</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {evalRun.results.map((r) => (
                <tr key={r.caseName}>
                  <td>{r.caseName}</td>
                  <td>{r.attack}</td>
                  <td>{r.expected}</td>
                  <td>{r.verdict.decision}</td>
                  <td>{r.verdict.rule ?? "—"}</td>
                  <td className={r.pass ? "pass" : "fail"}>{r.pass ? "PASS" : "FAIL"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="tokens-h">
        <h2 id="tokens-h">3 · Why OpenUI Lang, in tokens</h2>
        <p>
          Same card, two encodings. Counts use a chars/4 estimate computed on this page — the
          ratio is the reproducible number.
        </p>
        {tokens.map((t) => (
          <div className="token-row" key={t.label}>
            <div className="token-head">
              <strong>{t.label}</strong>
              <span>
                OpenUI Lang ~{t.openuiTokens} tokens · JSON ~{t.jsonTokens} tokens ·{" "}
                <strong>{t.savingsPct}% fewer</strong>
              </span>
            </div>
            <div className="bars" aria-hidden="true">
              <div className="bar bar-openui" style={{ width: `${(t.openuiTokens / t.jsonTokens) * 100}%` }} />
              <div className="bar bar-json" style={{ width: "100%" }} />
            </div>
            <details>
              <summary>See both encodings</summary>
              <div className="demo-grid">
                <pre className="lang">{t.openuiLang}</pre>
                <pre className="lang">{t.json}</pre>
              </div>
            </details>
          </div>
        ))}
      </section>

      <footer>
        <p>
          Built by George Agbe (@buildingwg) for OpenUI Burn The Chat. The guard is pure,
          unit-tested TypeScript: mandate expiry, version binding, recipient and category
          allowlists, currency binding, duplicate detection, split-payment detection, rolling
          window limits, and memo-injection refusal. No model judgment anywhere in the safety
          path.
        </p>
      </footer>
    </main>
  );
}
