import { useEffect, useMemo, useState } from "react";
import { EXPLORER_ADDR, feedBySymbol } from "../config";
import { demoSeries } from "../lib/demo";
import { fmtCountdown, fmtDateTime, fmtPct, fmtSol, fmtUsd, shortAddr } from "../lib/format";
import { fetchPriceSeries } from "../lib/pyth";
import type { LivePrice, MarketView, PositionView, PricePoint, Side } from "../types";
import { estimatePayout, impliedYes, targetPrice } from "../types";
import Sparkline from "./Sparkline";
import { errMessage, useToast } from "./Toast";

interface Props {
  market: MarketView;
  price?: LivePrice;
  position: PositionView | null;
  nowSec: number;
  walletReady: boolean;
  busy: string | null;
  onBet: (side: Side, amountSol: number) => Promise<void>;
  onSettle: () => Promise<void>;
  onClaim: () => Promise<void>;
}

export default function MarketDetail({
  market,
  price,
  position,
  nowSec,
  walletReady,
  busy,
  onBet,
  onSettle,
  onClaim,
}: Props) {
  const toast = useToast();
  const [side, setSide] = useState<Side>("yes");
  const [amount, setAmount] = useState("0.5");
  const [series, setSeries] = useState<PricePoint[]>([]);
  const [seriesNote, setSeriesNote] = useState<string>("");

  const feed = feedBySymbol(market.tokenSymbol);
  const target = targetPrice(market);
  const yes = impliedYes(market);
  const ended = market.deadline <= nowSec;
  const amountNum = Number(amount);
  const payout = useMemo(
    () => estimatePayout(market, side, isFinite(amountNum) ? amountNum : 0),
    [market, side, amountNum],
  );
  const multiple = amountNum > 0 ? payout / amountNum : 0;

  const winningStake =
    position && market.status === "settled"
      ? market.outcome === "yes"
        ? position.yesSol
        : position.noSol
      : 0;
  const claimable =
    market.status === "settled" && position && !position.claimed && winningStake > 0;
  const claimEstimate = claimable
    ? estimatePayout(
        { poolYesSol: market.poolYesSol, poolNoSol: market.poolNoSol },
        market.outcome === "yes" ? "yes" : "no",
        winningStake,
      ) - 0 // estimatePayout adds the stake again; correct below
    : 0;
  // Exact parimutuel claim: stake × total / winningPool (stake already in pool).
  const exactClaim =
    claimable && winningStake > 0
      ? (winningStake * (market.poolYesSol + market.poolNoSol)) /
        (market.outcome === "yes" ? market.poolYesSol : market.poolNoSol)
      : 0;
  void claimEstimate;

  useEffect(() => {
    let cancelled = false;
    // Render the fallback series immediately; real Hermes history replaces it.
    setSeries(demoSeries(market, price?.price));
    setSeriesNote("Loading Pyth Hermes history… · dashed line = YES target");
    const windowSec = Math.max(3600, Math.min(7 * 24 * 3600, nowSec - (market.deadline - 24 * 3600)));
    fetchPriceSeries(market.feedId, Math.min(windowSec, 24 * 3600), 24)
      .then((s) => {
        if (cancelled) return;
        if (s.length >= 2) {
          setSeries(s);
          setSeriesNote("Pyth Hermes history (24h) · dashed line = YES target");
        } else {
          setSeries(demoSeries(market, price?.price));
          setSeriesNote("Illustrative series (Hermes history unavailable) · dashed line = YES target");
        }
      })
      .catch(() => {
        if (cancelled) return;
        setSeries(demoSeries(market, price?.price));
        setSeriesNote("Illustrative series (Hermes history unavailable) · dashed line = YES target");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [market.address, market.feedId]);

  async function handleBet() {
    if (!isFinite(amountNum) || amountNum <= 0) {
      toast.error("Invalid amount", "Enter an amount above 0 SOL.");
      return;
    }
    try {
      await onBet(side, amountNum);
    } catch (e) {
      toast.error("Bet failed", errMessage(e));
    }
  }

  return (
    <section className="detail">
      <a className="back-link" href="#/">
        ← All markets
      </a>

      <div className="detail-head">
        <div>
          <div className="card-top">
            <span className="token-chip" style={{ borderColor: feed?.color ?? "#666" }}>
              <span className="token-dot" style={{ background: feed?.color ?? "#666" }} />
              {market.tokenSymbol}/USD
            </span>
            <span className={`status-pill status-${market.status}`}>
              {market.status === "settled"
                ? `Settled · ${market.outcome.toUpperCase()} won`
                : ended
                  ? "Awaiting settlement"
                  : "Open"}
            </span>
            {market.isDemo && <span className="demo-tag">Demo data</span>}
          </div>
          <h2 className="detail-question">{market.question}</h2>
          <p className="muted small">
            Market{" "}
            {market.isDemo ? (
              market.address
            ) : (
              <a href={EXPLORER_ADDR(market.address)} target="_blank" rel="noreferrer">
                {shortAddr(market.address)} ↗
              </a>
            )}{" "}
            · Creator {shortAddr(market.creator)} · Deadline {fmtDateTime(market.deadline)} (
            {ended ? "passed" : fmtCountdown(market.deadline, nowSec)})
          </p>
        </div>
        <div className="detail-price">
          <span className="stat-label">Pyth price now</span>
          <span className="big-price">{price ? fmtUsd(price.price) : "…"}</span>
          <span className="muted small">
            Start {fmtUsd(market.startPrice)} → Target {fmtUsd(target)} ({fmtPct(market.thresholdBps)})
          </span>
        </div>
      </div>

      <div className="panel chart-panel">
        <Sparkline series={series} target={target} color={feed?.color ?? "#14F195"} />
        <p className="hint">{seriesNote}</p>
      </div>

      <div className="detail-grid">
        <div className="panel">
          <h3>Pools</h3>
          <div className="odds-bar big" aria-label={`Implied YES ${(yes * 100).toFixed(0)} percent`}>
            <div className="odds-yes" style={{ width: `${Math.max(2, yes * 100)}%` }} />
            <div className="odds-no" style={{ width: `${Math.max(2, (1 - yes) * 100)}%` }} />
          </div>
          <div className="pool-rows">
            <div>
              <span className="yes-text">YES {(yes * 100).toFixed(1)}%</span>
              <span>{fmtSol(market.poolYesSol)}</span>
            </div>
            <div>
              <span className="no-text">NO {((1 - yes) * 100).toFixed(1)}%</span>
              <span>{fmtSol(market.poolNoSol)}</span>
            </div>
            <div className="pool-total">
              <span>Total pool</span>
              <span>{fmtSol(market.poolYesSol + market.poolNoSol)}</span>
            </div>
            {market.status === "settled" && (
              <div>
                <span>Claimed so far</span>
                <span>{fmtSol(market.totalClaimedSol)}</span>
              </div>
            )}
          </div>

          <div data-testid="position-panel">
            <h3>Your position</h3>
            {position && (position.yesSol > 0 || position.noSol > 0) ? (
              <div className="pool-rows">
                <div>
                  <span className="yes-text">YES stake</span>
                  <span>{fmtSol(position.yesSol)}</span>
                </div>
                <div>
                  <span className="no-text">NO stake</span>
                  <span>{fmtSol(position.noSol)}</span>
                </div>
                <div>
                  <span>Status</span>
                  <span>
                    {position.claimed
                      ? "Claimed"
                      : market.status === "settled"
                        ? winningStake > 0
                          ? `Won — claim ${fmtSol(exactClaim)}`
                          : "Lost"
                        : "Open"}
                  </span>
                </div>
              </div>
            ) : (
              <p className="muted">No position yet. Place a bet to join this market.</p>
            )}
          </div>
        </div>

        <div className="panel">
          {market.status === "open" && !ended && (
            <>
              <h3>Place a bet</h3>
              <div className="side-toggle" role="group" aria-label="Choose side">
                <button
                  className={side === "yes" ? "side-btn yes active" : "side-btn yes"}
                  data-testid="bet-yes"
                  onClick={() => setSide("yes")}
                >
                  YES
                </button>
                <button
                  className={side === "no" ? "side-btn no active" : "side-btn no"}
                  data-testid="bet-no"
                  onClick={() => setSide("no")}
                >
                  NO
                </button>
              </div>
              <label className="field">
                <span>Amount (devnet SOL)</span>
                <input
                  data-testid="bet-amount"
                  type="number"
                  step="0.1"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <div className="quick-amounts">
                {[0.1, 0.5, 1, 2].map((v) => (
                  <button key={v} className="btn btn-ghost btn-small" onClick={() => setAmount(String(v))}>
                    {v} SOL
                  </button>
                ))}
              </div>
              <p className="payout-line">
                If {side.toUpperCase()} wins you receive ≈{" "}
                <strong>{fmtSol(payout)}</strong>
                {multiple > 0 && <span className="muted"> ({multiple.toFixed(2)}×)</span>}
              </p>
              <button
                className="btn btn-primary btn-large"
                data-testid="place-bet"
                disabled={busy !== null || (!walletReady && !market.isDemo)}
                onClick={handleBet}
              >
                {busy === "bet"
                  ? "Placing bet…"
                  : !walletReady && !market.isDemo
                    ? "Connect a wallet to bet"
                    : `Bet ${side.toUpperCase()}${market.isDemo ? " (demo)" : ""}`}
              </button>
              {market.isDemo && (
                <p className="hint">Demo mode: this bet is simulated locally — no transaction is sent.</p>
              )}
            </>
          )}

          {market.status === "open" && ended && (
            <>
              <h3>Settle this market</h3>
              <p className="muted">
                The deadline has passed. Settlement posts a Pyth price update from Hermes
                (publish time inside the deadline window) through the Pyth Solana Receiver
                and calls the program's <code>settle</code> instruction with the resulting
                PriceUpdateV2 account. Anyone can settle — the outcome is determined by the
                oracle price, not the settler.
              </p>
              <button
                className="btn btn-primary btn-large"
                data-testid="settle-button"
                disabled={busy !== null || (!walletReady && !market.isDemo)}
                onClick={() => onSettle().catch((e) => toast.error("Settle failed", errMessage(e)))}
              >
                {busy === "settle" ? "Settling with Pyth…" : `Settle with Pyth${market.isDemo ? " (demo)" : ""}`}
              </button>
              {!walletReady && !market.isDemo && (
                <p className="hint">Connect Phantom/Solflare or enable the burner wallet to settle.</p>
              )}
            </>
          )}

          {market.status === "settled" && (
            <>
              <h3>Market settled — {market.outcome.toUpperCase()} won</h3>
              {claimable ? (
                <>
                  <p className="payout-line">
                    Your claim: <strong>{fmtSol(exactClaim)}</strong>
                  </p>
                  <button
                    className="btn btn-primary btn-large"
                    data-testid="claim-button"
                    disabled={busy !== null || (!walletReady && !market.isDemo)}
                    onClick={() => onClaim().catch((e) => toast.error("Claim failed", errMessage(e)))}
                  >
                    {busy === "claim" ? "Claiming…" : `Claim ${fmtSol(exactClaim)}${market.isDemo ? " (demo)" : ""}`}
                  </button>
                </>
              ) : position?.claimed ? (
                <p className="muted">You already claimed your winnings. 🎉</p>
              ) : position && (position.yesSol > 0 || position.noSol > 0) ? (
                <p className="muted">Your side did not win this market. Better luck on the next tail call.</p>
              ) : (
                <p className="muted">You had no position in this market.</p>
              )}
              {/* Keep a disabled claim button in the DOM for stable automation selectors */}
              {!claimable && (
                <button className="btn btn-ghost btn-large" data-testid="claim-button" disabled>
                  Claim
                </button>
              )}
            </>
          )}

          {market.status === "open" && !ended && (
            <button className="btn btn-ghost btn-large" data-testid="settle-button" disabled>
              Settle (after deadline)
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
