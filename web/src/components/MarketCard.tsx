import { feedBySymbol } from "../config";
import { fmtCountdown, fmtPct, fmtSol, fmtUsd } from "../lib/format";
import type { LivePrice, MarketView } from "../types";
import { impliedYes, targetPrice } from "../types";

interface Props {
  market: MarketView;
  price?: LivePrice;
  nowSec: number;
}

export default function MarketCard({ market, price, nowSec }: Props) {
  const feed = feedBySymbol(market.tokenSymbol);
  const yes = impliedYes(market);
  const total = market.poolYesSol + market.poolNoSol;
  const target = targetPrice(market);
  const ended = market.deadline <= nowSec;
  const progress =
    price && market.startPrice > 0 ? ((price.price - market.startPrice) / market.startPrice) * 100 : null;

  return (
    <a className="card" href={`#/market/${encodeURIComponent(market.address)}`} data-testid="market-card">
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
      </div>

      <h3 className="card-question">{market.question}</h3>

      <div className="card-stats">
        <div>
          <span className="stat-label">Now</span>
          <span className="stat-value">{price ? fmtUsd(price.price) : "…"}</span>
        </div>
        <div>
          <span className="stat-label">Target {fmtPct(market.thresholdBps)}</span>
          <span className="stat-value">{fmtUsd(target)}</span>
        </div>
        <div>
          <span className="stat-label">Move so far</span>
          <span className={`stat-value ${progress !== null && progress >= 0 ? "up" : "down"}`}>
            {progress === null ? "—" : `${progress >= 0 ? "+" : ""}${progress.toFixed(2)}%`}
          </span>
        </div>
        <div>
          <span className="stat-label">Pool</span>
          <span className="stat-value">{fmtSol(total, 2)}</span>
        </div>
      </div>

      <div className="odds-bar" aria-label={`Implied YES ${(yes * 100).toFixed(0)} percent`}>
        <div className="odds-yes" style={{ width: `${Math.max(2, yes * 100)}%` }} />
        <div className="odds-no" style={{ width: `${Math.max(2, (1 - yes) * 100)}%` }} />
      </div>
      <div className="odds-labels">
        <span className="yes-text">YES {(yes * 100).toFixed(0)}% · {fmtSol(market.poolYesSol, 2)}</span>
        <span className="no-text">NO {((1 - yes) * 100).toFixed(0)}% · {fmtSol(market.poolNoSol, 2)}</span>
      </div>

      <div className="card-foot">
        <span>{ended ? "Deadline passed" : fmtCountdown(market.deadline, nowSec)}</span>
        {market.isDemo && <span className="demo-tag">Demo data</span>}
      </div>
    </a>
  );
}
