import { useEffect, useMemo, useState, type FormEvent } from "react";
import { TOKEN_FEEDS, feedBySymbol } from "../config";
import { fmtUsd } from "../lib/format";
import { fetchLatestPrice } from "../lib/pyth";
import type { LivePrice } from "../types";
import { errMessage, useToast } from "./Toast";

export interface CreateSubmit {
  question: string;
  tokenSymbol: string;
  thresholdPct: number;
  durationSec: number;
  startPrice: LivePrice;
}

interface Props {
  onSubmit: (input: CreateSubmit) => Promise<void>;
  submitting: boolean;
  demoMode: boolean;
}

const DURATIONS = [
  { label: "1 hour", sec: 3600 },
  { label: "6 hours", sec: 6 * 3600 },
  { label: "24 hours", sec: 24 * 3600 },
  { label: "7 days", sec: 7 * 24 * 3600 },
];

export default function CreateMarket({ onSubmit, submitting, demoMode }: Props) {
  const toast = useToast();
  const [symbol, setSymbol] = useState("SOL");
  const [question, setQuestion] = useState("");
  const [thresholdPct, setThresholdPct] = useState("20");
  const [durationSec, setDurationSec] = useState(24 * 3600);
  const [price, setPrice] = useState<LivePrice | null>(null);
  const [priceLoading, setPriceLoading] = useState(false);

  const feed = feedBySymbol(symbol)!;

  useEffect(() => {
    let cancelled = false;
    setPriceLoading(true);
    fetchLatestPrice(feed.feedId)
      .then((p) => {
        if (!cancelled) setPrice(p);
      })
      .catch(() => {
        if (!cancelled)
          setPrice({
            price: feed.fallbackPrice,
            conf: 0,
            publishTime: 0,
            rawPrice: String(Math.round(feed.fallbackPrice * 1e8)),
            exponent: -8,
          });
      })
      .finally(() => {
        if (!cancelled) setPriceLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [feed.feedId]);

  const autoQuestion = useMemo(() => {
    const pct = Number(thresholdPct);
    const dur = DURATIONS.find((d) => d.sec === durationSec)?.label ?? "";
    if (!isFinite(pct) || pct === 0) return "";
    const dir = pct > 0 ? "rise at least" : "fall at least";
    return `Will ${symbol} ${dir} ${Math.abs(pct)}% in the next ${dur}?`;
  }, [symbol, thresholdPct, durationSec]);

  const target = price ? price.price * (1 + Number(thresholdPct || 0) / 100) : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const pct = Number(thresholdPct);
    if (!isFinite(pct) || pct === 0 || pct <= -100) {
      toast.error("Invalid threshold", "Enter a non-zero percentage above -100, e.g. 20 or -10.");
      return;
    }
    const q = question.trim() || autoQuestion;
    if (!q) {
      toast.error("Missing question", "Write a question or set a threshold to auto-generate one.");
      return;
    }
    try {
      // Fresh start price at submit time — this is what goes on-chain.
      // In demo mode a Hermes outage falls back to the displayed reference
      // price so the simulated flow never dead-ends; Live mode requires a
      // genuine Hermes price and surfaces the error instead.
      let fresh: LivePrice;
      if (demoMode) {
        // Demo: use the displayed price (Hermes if reachable, else the
        // config reference price) — never block the simulated flow on a
        // network round-trip.
        fresh =
          price ??
          ({
            price: feed.fallbackPrice,
            conf: 0,
            publishTime: 0,
            rawPrice: String(Math.round(feed.fallbackPrice * 1e8)),
            exponent: -8,
          } satisfies LivePrice);
      } else {
        // Live: the on-chain start price must be a genuine fresh Hermes
        // price; fail clearly if Hermes cannot be reached.
        fresh = await Promise.race([
          fetchLatestPrice(feed.feedId),
          new Promise<never>((_, reject) =>
            window.setTimeout(() => reject(new Error("Hermes price fetch timed out (15s)")), 15_000),
          ),
        ]);
      }
      await onSubmit({ question: q, tokenSymbol: symbol, thresholdPct: pct, durationSec, startPrice: fresh });
    } catch (err) {
      toast.error("Could not create market", errMessage(err));
    }
  }

  return (
    <section className="panel create-panel">
      <h2>Create a prediction market</h2>
      <p className="muted">
        Pick a long-tail token, set the move that counts as YES, and let Pyth settle it
        automatically at the deadline. Bets are in devnet SOL, paid out proportionally
        (parimutuel) to the winning side.
      </p>

      <form className="form" data-testid="create-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Token (Pyth feed)</span>
          <select data-testid="feed-select" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
            {TOKEN_FEEDS.map((f) => (
              <option key={f.symbol} value={f.symbol}>
                {f.pair} — {f.name}
              </option>
            ))}
          </select>
        </label>

        <div className="price-line">
          <span>
            Current {feed.pair} price:{" "}
            <strong>{priceLoading ? "loading…" : price ? fmtUsd(price.price) : "unavailable"}</strong>
          </span>
          {target !== null && (
            <span>
              YES target: <strong className="accent">{fmtUsd(target)}</strong>
            </span>
          )}
        </div>

        <label className="field">
          <span>Threshold (% move for YES; negative = drop)</span>
          <input
            data-testid="threshold-input"
            type="number"
            step="0.5"
            value={thresholdPct}
            onChange={(e) => setThresholdPct(e.target.value)}
            placeholder="20"
          />
        </label>

        <label className="field">
          <span>Duration</span>
          <select
            data-testid="duration-select"
            value={durationSec}
            onChange={(e) => setDurationSec(Number(e.target.value))}
          >
            {DURATIONS.map((d) => (
              <option key={d.sec} value={d.sec}>
                {d.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Question (leave blank to auto-generate)</span>
          <input
            data-testid="question-input"
            type="text"
            maxLength={200}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={autoQuestion || "Will SOL rise at least 20% in the next 24 hours?"}
          />
        </label>

        <button
          type="submit"
          className="btn btn-primary btn-large"
          data-testid="submit-create"
          disabled={submitting}
        >
          {submitting ? "Creating…" : "Create market"}
        </button>
        <p className="hint">
          Start price is fetched from Pyth Hermes at submit and stored on-chain. Settlement
          compares the Pyth price at the deadline against start × (1 + threshold).
        </p>
      </form>
    </section>
  );
}
