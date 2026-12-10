# Mandate Console

An AI agent proposes a payment. Instead of a paragraph of chat, OpenUI streams
a decision card. Deterministic code — not the model — enforces the mandate.

**Adversary number: 12/12 adversarial proposals blocked, 0 false blocks**
(eval runs live in the app and in `npm test`).

## How it works

1. The agent emits a payment proposal (recipient, amount, currency, category, memo).
2. `src/lib/guard.ts` — pure, unit-tested TypeScript — evaluates it against the
   owner's mandate: expiry, mandate-version binding, amount sanity, currency
   binding, recipient/category allowlists, memo-injection refusal, duplicate
   detection, per-payment limit, split-payment detection, rolling window limit.
3. The verdict is emitted as OpenUI Lang and streamed into `<Renderer>`, which
   renders a `DecisionCard`: actionable when approved, blocked with the exact
   rule named when not. There is no override button on a blocked card, because
   the mandate is code, not a suggestion.

The model composes the interface. It never makes the decision.

## Run it

```bash
npm install
npm run dev     # local demo
npm test        # guard eval: 12 adversarial + 8 legitimate cases
npm run build   # production build
```

## Built for

OpenUI "Burn The Chat" buildathon, Application track. Components are defined
with `@openuidev/react-lang` (`defineComponent` + `createLibrary`); the demo
streams recorded proposals token-by-token so judges need no API key. The token
panel measures OpenUI Lang vs JSON for the same card on-page.

Built by George Agbe (@buildingwg). $0 stack: Vite + React + OpenUI, deployed on Vercel.
