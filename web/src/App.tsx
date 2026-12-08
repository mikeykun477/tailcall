import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import {
  EXPLORER_TX,
  FORCE_DEMO,
  IS_PROGRAM_DEPLOYED,
  TOKEN_FEEDS,
  feedBySymbol,
} from "./config";
import {
  claimWinnings,
  createMarket,
  fetchMarkets,
  fetchPosition,
  placeBet,
  settleMarket,
  type WalletLike,
} from "./lib/anchorClient";
import {
  AirdropRateLimitError,
  BurnerWallet,
  fetchBalanceSol,
  loadOrCreateBurner,
  requestDevnetAirdrop,
} from "./lib/burner";
import {
  demoClaim,
  demoCreateMarket,
  demoPlaceBet,
  demoSettle,
  initialDemoState,
  type DemoState,
} from "./lib/demo";
import { fetchLatestPrices } from "./lib/pyth";
import type { LivePrice, MarketView, PositionView, Side } from "./types";
import CreateMarket, { type CreateSubmit } from "./components/CreateMarket";
import Header from "./components/Header";
import MarketCard from "./components/MarketCard";
import MarketDetail from "./components/MarketDetail";
import { errMessage, useToast } from "./components/Toast";

type Route = { name: "list" } | { name: "create" } | { name: "market"; address: string };

function parseRoute(): Route {
  const hash = window.location.hash.replace(/^#/, "");
  if (hash.startsWith("/market/")) {
    return { name: "market", address: decodeURIComponent(hash.slice("/market/".length)) };
  }
  if (hash === "/create") return { name: "create" };
  return { name: "list" };
}

export default function App() {
  const toast = useToast();
  const { connection } = useConnection();
  const adapterWallet = useWallet();

  const [route, setRoute] = useState<Route>(() => parseRoute());
  const [demoMode, setDemoMode] = useState<boolean>(FORCE_DEMO || !IS_PROGRAM_DEPLOYED);
  const [demo, setDemo] = useState<DemoState>(() => initialDemoState());
  const [liveMarkets, setLiveMarkets] = useState<MarketView[]>([]);
  const [livePositions, setLivePositions] = useState<Record<string, PositionView | null>>({});
  const [liveError, setLiveError] = useState<string | null>(null);
  const [loadingLive, setLoadingLive] = useState(false);
  const [prices, setPrices] = useState<Map<string, LivePrice>>(new Map());
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "open" | "ended" | "settled">("all");

  // Burner wallet (devnet demo) — keypair lives only in localStorage.
  const burnerKpRef = useRef(loadOrCreateBurner());
  const burnerWalletRef = useRef(new BurnerWallet(burnerKpRef.current));
  const [burnerActive, setBurnerActive] = useState(false);
  const [burnerBalance, setBurnerBalance] = useState<number | null>(null);
  const [airdropping, setAirdropping] = useState(false);

  const markets = demoMode ? demo.markets : liveMarkets;

  const effectiveWallet: WalletLike | null = useMemo(() => {
    if (burnerActive) return burnerWalletRef.current;
    if (adapterWallet.connected && adapterWallet.publicKey) {
      return {
        publicKey: adapterWallet.publicKey,
        signTransaction: adapterWallet.signTransaction as WalletLike["signTransaction"],
        signAllTransactions: adapterWallet.signAllTransactions as WalletLike["signAllTransactions"],
      };
    }
    return null;
  }, [burnerActive, adapterWallet.connected, adapterWallet.publicKey, adapterWallet.signTransaction, adapterWallet.signAllTransactions]);

  const walletReady = effectiveWallet !== null;

  useEffect(() => {
    const onHash = () => {
      setRoute(parseRoute());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const t = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(t);
  }, []);

  // Live Hermes prices for every configured feed, refreshed every 15s.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const map = await fetchLatestPrices(TOKEN_FEEDS.map((f) => f.feedId));
        if (!cancelled && map.size > 0) setPrices(map);
        else if (!cancelled) throw new Error("empty");
      } catch {
        // Hermes unreachable (offline / blocked egress): fall back to the
        // reference prices in config so cards still render meaningful
        // numbers. Live prices replace them as soon as Hermes responds.
        if (!cancelled) {
          setPrices((prev) => {
            if (prev.size > 0) return prev;
            const fallback = new Map<string, LivePrice>();
            for (const f of TOKEN_FEEDS) {
              fallback.set(f.feedId, {
                price: f.fallbackPrice,
                conf: 0,
                publishTime: 0,
                rawPrice: String(Math.round(f.fallbackPrice * 1e8)),
                exponent: -8,
              });
            }
            return fallback;
          });
        }
      }
    };
    void load();
    const t = window.setInterval(load, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, []);

  const refreshBurnerBalance = useCallback(async () => {
    try {
      setBurnerBalance(await fetchBalanceSol(connection, burnerKpRef.current));
    } catch {
      setBurnerBalance(null);
    }
  }, [connection]);

  useEffect(() => {
    if (burnerActive) void refreshBurnerBalance();
  }, [burnerActive, refreshBurnerBalance]);

  const refreshLive = useCallback(async () => {
    setLoadingLive(true);
    try {
      const walletForRead: WalletLike = effectiveWallet ?? { publicKey: null };
      // Retry transient RPC failures before falling back to Demo data —
      // a single flaky getProgramAccounts should not hide live markets.
      let fetched: MarketView[] | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 3 && fetched === null; attempt++) {
        try {
          fetched = await fetchMarkets(connection, walletForRead);
        } catch (e) {
          lastErr = e;
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        }
      }
      if (fetched === null) throw lastErr instanceof Error ? lastErr : new Error("Live fetch failed");
      setLiveMarkets(fetched);
      setLiveError(null);
      if (effectiveWallet?.publicKey) {
        const entries = await Promise.all(
          fetched.map(async (m) => {
            const pos = await fetchPosition(
              connection,
              effectiveWallet,
              new PublicKey(m.address),
              effectiveWallet.publicKey!,
            );
            return [m.address, pos] as const;
          }),
        );
        setLivePositions(Object.fromEntries(entries));
      }
    } catch (e) {
      const msg = errMessage(e);
      setLiveError(msg);
      toast.error(
        "Live markets unavailable — showing Demo data",
        IS_PROGRAM_DEPLOYED
          ? msg
          : "The TailCall program is not deployed yet (placeholder Program ID). Demo mode keeps the full flow explorable.",
      );
      setDemoMode(true);
    } finally {
      setLoadingLive(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, effectiveWallet?.publicKey?.toBase58()]);

  useEffect(() => {
    if (!demoMode) void refreshLive();
  }, [demoMode, refreshLive]);

  function handleToggleDemo(demoNext: boolean) {
    setDemoMode(demoNext);
    if (!demoNext) {
      toast.info(
        "Switching to Live mode",
        IS_PROGRAM_DEPLOYED
          ? "Loading markets from the devnet program…"
          : "Program ID is still a placeholder — Live will fall back to Demo data until deploy.",
      );
    }
  }

  async function handleAirdrop() {
    setAirdropping(true);
    try {
      const sig = await requestDevnetAirdrop(connection, burnerKpRef.current);
      toast.success("Airdrop received", "1 devnet SOL added to your burner wallet.", {
        label: "View transaction",
        href: EXPLORER_TX(sig),
      });
      await refreshBurnerBalance();
    } catch (e) {
      if (e instanceof AirdropRateLimitError) {
        toast.error("Airdrop rate-limited", e.message);
      } else {
        toast.error("Airdrop failed", errMessage(e));
      }
    } finally {
      setAirdropping(false);
    }
  }

  async function handleCreate(input: CreateSubmit) {
    setBusy("create");
    try {
      const thresholdBps = Math.round(input.thresholdPct * 100);
      if (demoMode) {
        const { state, market } = demoCreateMarket(demo, {
          question: input.question,
          tokenSymbol: input.tokenSymbol,
          thresholdBps,
          startPrice: input.startPrice.price,
          durationSec: input.durationSec,
        });
        setDemo(state);
        toast.success("Market created (demo)", "Simulated locally — no transaction sent.");
        window.location.hash = `#/market/${encodeURIComponent(market.address)}`;
        return;
      }
      if (!effectiveWallet?.publicKey) throw new Error("Connect a wallet or enable the burner wallet first.");
      const feed = feedBySymbol(input.tokenSymbol)!;
      const { signature, market } = await createMarket(connection, effectiveWallet, {
        question: input.question,
        tokenMint: feed.mint,
        thresholdBps,
        startPriceRaw: input.startPrice.rawPrice,
        startExponent: input.startPrice.exponent,
        deadline: Math.floor(Date.now() / 1000) + input.durationSec,
        feedId: feed.feedId,
      });
      toast.success("Market created on devnet", input.question, {
        label: "View transaction",
        href: EXPLORER_TX(signature),
      });
      await refreshLive();
      void refreshBurnerBalance();
      window.location.hash = `#/market/${encodeURIComponent(market.toBase58())}`;
    } finally {
      setBusy(null);
    }
  }

  function positionFor(market: MarketView): PositionView | null {
    if (market.isDemo) return demo.positions[market.address] ?? null;
    return livePositions[market.address] ?? null;
  }

  async function handleBet(market: MarketView, side: Side, amountSol: number) {
    setBusy("bet");
    try {
      if (market.isDemo) {
        setDemo((s) => demoPlaceBet(s, market.address, side, amountSol));
        toast.success(
          `Demo bet placed: ${amountSol} SOL on ${side.toUpperCase()}`,
          "Simulated locally — switch to Live mode for on-chain betting.",
        );
        return;
      }
      if (!effectiveWallet?.publicKey) throw new Error("Connect a wallet or enable the burner wallet first.");
      const sig = await placeBet(connection, effectiveWallet, market.address, side, amountSol);
      toast.success(`Bet placed: ${amountSol} SOL on ${side.toUpperCase()}`, undefined, {
        label: "View transaction",
        href: EXPLORER_TX(sig),
      });
      await refreshLive();
      void refreshBurnerBalance();
    } finally {
      setBusy(null);
    }
  }

  async function handleSettle(market: MarketView) {
    setBusy("settle");
    try {
      if (market.isDemo) {
        const live = prices.get(market.feedId);
        const current = live?.price ?? feedBySymbol(market.tokenSymbol)?.fallbackPrice ?? market.startPrice;
        setDemo((s) => demoSettle(s, market.address, current));
        toast.success(
          "Market settled (demo)",
          `Simulated with the current Pyth price. In Live mode this posts a Hermes update via PythSolanaReceiver and calls settle on-chain.`,
        );
        return;
      }
      if (!effectiveWallet?.publicKey) throw new Error("Connect a wallet or enable the burner wallet first.");
      const { signature, publishTime, historical } = await settleMarket(connection, effectiveWallet, market);
      toast.success(
        "Market settled with Pyth",
        `Price update publish_time ${new Date(publishTime * 1000).toLocaleTimeString()}${historical ? " (historical, at deadline)" : ""}.`,
        { label: "View transaction", href: EXPLORER_TX(signature) },
      );
      await refreshLive();
      void refreshBurnerBalance();
    } finally {
      setBusy(null);
    }
  }

  async function handleClaim(market: MarketView) {
    setBusy("claim");
    try {
      if (market.isDemo) {
        const { state, payout } = demoClaim(demo, market.address);
        setDemo(state);
        toast.success(`Claimed ${payout.toFixed(3)} SOL (demo)`, "Simulated locally — no transaction sent.");
        return;
      }
      if (!effectiveWallet?.publicKey) throw new Error("Connect a wallet or enable the burner wallet first.");
      const sig = await claimWinnings(connection, effectiveWallet, market.address);
      toast.success("Winnings claimed", undefined, {
        label: "View transaction",
        href: EXPLORER_TX(sig),
      });
      await refreshLive();
      void refreshBurnerBalance();
    } finally {
      setBusy(null);
    }
  }

  const filtered = markets.filter((m) => {
    if (filter === "open") return m.status === "open" && m.deadline > nowSec;
    if (filter === "ended") return m.status === "open" && m.deadline <= nowSec;
    if (filter === "settled") return m.status === "settled";
    return true;
  });

  const totalPool = markets.reduce((a, m) => a + m.poolYesSol + m.poolNoSol, 0);
  const openCount = markets.filter((m) => m.status === "open" && m.deadline > nowSec).length;

  const detailMarket =
    route.name === "market" ? markets.find((m) => m.address === route.address) : undefined;

  return (
    <div className="app">
      <Header
        demoMode={demoMode}
        onToggleDemo={handleToggleDemo}
        route={route.name}
        burner={{
          address: burnerKpRef.current.publicKey.toBase58(),
          balanceSol: burnerBalance,
          active: burnerActive,
        }}
        onUseBurner={() => {
          setBurnerActive(true);
          toast.info(
            "Burner wallet enabled",
            "Demo burner wallet — devnet only, no real funds. Key stays in your browser's localStorage.",
          );
        }}
        onAirdrop={handleAirdrop}
        airdropping={airdropping}
      />

      <main className="main">
        {demoMode && (
          <div className="banner banner-demo" role="note">
            <strong>Demo data</strong> — markets below are simulated so the full flow works
            before/without a program deploy. Prices are live from Pyth Hermes; bets, settles
            and claims are local simulations. Switch to <em>Live</em> for on-chain markets.
          </div>
        )}
        {!demoMode && liveError && <div className="banner banner-error">{liveError}</div>}
        {burnerActive && (
          <div className="banner banner-burner" role="note">
            <strong>Demo burner wallet — devnet only, no real funds.</strong> Its key never
            leaves this browser (localStorage). Use “Airdrop 1 SOL” for test funds; if the
            faucet is rate-limited, try{" "}
            <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">
              faucet.solana.com
            </a>
            .
          </div>
        )}

        {route.name === "list" && (
          <>
            <section className="hero">
              <h1>
                Call the tail. <span className="hero-accent">Settle with Pyth.</span>
              </h1>
              <p>
                Prediction markets for long-tail Solana tokens: bet devnet SOL on binary price
                questions — “Will BONK pump 50% in 7 days?” — and winners split the pool
                proportionally when Pyth settles the market at the deadline.
              </p>
              <div className="hero-stats">
                <div>
                  <span className="hero-stat-num">{markets.length}</span>
                  <span className="hero-stat-label">markets</span>
                </div>
                <div>
                  <span className="hero-stat-num">{openCount}</span>
                  <span className="hero-stat-label">open now</span>
                </div>
                <div>
                  <span className="hero-stat-num">{totalPool.toFixed(2)} SOL</span>
                  <span className="hero-stat-label">total pool</span>
                </div>
                <div>
                  <span className="hero-stat-num">6</span>
                  <span className="hero-stat-label">Pyth feeds</span>
                </div>
              </div>
              <a className="btn btn-primary btn-large" href="#/create">
                Create a market
              </a>
            </section>

            <section>
              <div className="list-head">
                <h2>{demoMode ? "Demo markets" : "Live markets"}</h2>
                <div className="filters" role="group" aria-label="Filter markets">
                  {(
                    [
                      ["all", "All"],
                      ["open", "Open"],
                      ["ended", "Awaiting settlement"],
                      ["settled", "Settled"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      className={filter === key ? "filter-btn active" : "filter-btn"}
                      onClick={() => setFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                  {!demoMode && (
                    <button className="filter-btn" onClick={() => void refreshLive()} disabled={loadingLive}>
                      {loadingLive ? "Refreshing…" : "↻ Refresh"}
                    </button>
                  )}
                </div>
              </div>

              {loadingLive && !demoMode ? (
                <div className="empty">Loading markets from the devnet program…</div>
              ) : filtered.length === 0 ? (
                <div className="empty">
                  No markets in this view yet.{" "}
                  <a href="#/create">Create the first one →</a>
                </div>
              ) : (
                <div className="grid">
                  {filtered.map((m) => (
                    <MarketCard key={m.address} market={m} price={prices.get(m.feedId)} nowSec={nowSec} />
                  ))}
                </div>
              )}
            </section>

            <section className="how">
              <h2>How TailCall works</h2>
              <div className="how-grid">
                <div className="how-card">
                  <span className="how-step">1</span>
                  <h3>Create</h3>
                  <p>
                    Anyone opens a market on a Pyth feed (SOL, BONK, JUP, WIF…) with a
                    threshold and deadline. The start price is pinned from Hermes.
                  </p>
                </div>
                <div className="how-card">
                  <span className="how-step">2</span>
                  <h3>Bet</h3>
                  <p>
                    Bettors stake devnet SOL on YES or NO into the market vault. Odds are
                    parimutuel — they move with the pools, no order book needed.
                  </p>
                </div>
                <div className="how-card">
                  <span className="how-step">3</span>
                  <h3>Settle</h3>
                  <p>
                    After the deadline anyone posts the Pyth price update for that moment
                    via the Pyth Solana Receiver; the program settles trustlessly.
                  </p>
                </div>
                <div className="how-card">
                  <span className="how-step">4</span>
                  <h3>Claim</h3>
                  <p>
                    Winners claim their proportional share of the whole pool directly from
                    the vault. No house, no fees in this MVP.
                  </p>
                </div>
              </div>
            </section>
          </>
        )}

        {route.name === "create" && (
          <CreateMarket onSubmit={handleCreate} submitting={busy === "create"} demoMode={demoMode} />
        )}

        {route.name === "market" &&
          (detailMarket ? (
            <MarketDetail
              market={detailMarket}
              price={prices.get(detailMarket.feedId)}
              position={positionFor(detailMarket)}
              nowSec={nowSec}
              walletReady={walletReady}
              busy={busy}
              onBet={(side, amt) => handleBet(detailMarket, side, amt)}
              onSettle={() => handleSettle(detailMarket)}
              onClaim={() => handleClaim(detailMarket)}
            />
          ) : (
            <div className="empty">
              Market not found in {demoMode ? "demo" : "live"} data.{" "}
              <a href="#/">Back to markets →</a>
            </div>
          ))}
      </main>

      <footer className="footer">
        <span>TailCall — Solana devnet MVP for the Perps &amp; Prediction Markets hackathon.</span>
        <span>
          Prices by{" "}
          <a href="https://pyth.network" target="_blank" rel="noreferrer">
            Pyth Network
          </a>{" "}
          · Devnet only — test funds, no real value.
        </span>
      </footer>
    </div>
  );
}
