import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { IS_PROGRAM_DEPLOYED } from "../config";
import { fmtSol, shortAddr } from "../lib/format";

export interface BurnerInfo {
  address: string;
  balanceSol: number | null;
  active: boolean;
}

interface Props {
  demoMode: boolean;
  onToggleDemo: (demo: boolean) => void;
  route: string;
  burner: BurnerInfo;
  onUseBurner: () => void;
  onAirdrop: () => void;
  airdropping: boolean;
}

export default function Header({
  demoMode,
  onToggleDemo,
  route,
  burner,
  onUseBurner,
  onAirdrop,
  airdropping,
}: Props) {
  return (
    <header className="header">
      <a className="brand" href="#/">
        <span className="brand-mark" aria-hidden>
          <svg viewBox="0 0 64 64" width="30" height="30">
            <path
              d="M10 46 L26 30 L36 38 L54 14"
              fill="none"
              stroke="url(#bg1)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <defs>
              <linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#14F195" />
                <stop offset="1" stopColor="#9945FF" />
              </linearGradient>
            </defs>
          </svg>
        </span>
        <span className="brand-name">
          Tail<span className="brand-accent">Call</span>
        </span>
        <span className="badge badge-devnet">DEVNET</span>
        {demoMode && <span className="badge badge-demo">Demo data</span>}
      </a>

      <nav className="nav">
        <a className={route === "list" ? "nav-link active" : "nav-link"} href="#/">
          Markets
        </a>
        <a
          className={route === "create" ? "nav-link active" : "nav-link"}
          href="#/create"
          data-testid="create-market-button"
        >
          Create market
        </a>
      </nav>

      <div className="header-actions">
        <div className="mode-toggle" role="group" aria-label="Data mode">
          <button
            className={demoMode ? "mode-btn active" : "mode-btn"}
            onClick={() => onToggleDemo(true)}
          >
            Demo
          </button>
          <button
            className={!demoMode ? "mode-btn active" : "mode-btn"}
            onClick={() => onToggleDemo(false)}
            title={
              IS_PROGRAM_DEPLOYED
                ? "Load markets from the deployed program"
                : "Program not deployed yet — Live will fall back to Demo data"
            }
          >
            Live
          </button>
        </div>

        <div className="burner-box" data-testid="burner-wallet">
          {burner.active ? (
            <>
              <span className="burner-addr" title={burner.address}>
                Burner {shortAddr(burner.address)}
              </span>
              <span className="burner-balance">
                {burner.balanceSol === null ? "…" : fmtSol(burner.balanceSol, 3)}
              </span>
              <button
                className="btn btn-ghost btn-small"
                data-testid="airdrop-button"
                onClick={onAirdrop}
                disabled={airdropping}
              >
                {airdropping ? "Airdropping…" : "Airdrop 1 SOL"}
              </button>
            </>
          ) : (
            <button className="btn btn-ghost btn-small" onClick={onUseBurner}>
              Use burner wallet
            </button>
          )}
        </div>

        <div data-testid="connect-wallet">
          <WalletMultiButton />
        </div>
      </div>
    </header>
  );
}
