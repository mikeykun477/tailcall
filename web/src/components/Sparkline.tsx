import { useMemo } from "react";
import type { PricePoint } from "../types";

interface Props {
  series: PricePoint[];
  /** Target price line (start × (1 + threshold)). */
  target?: number;
  height?: number;
  color?: string;
}

/** Lightweight SVG sparkline with an optional target-price dashed line. */
export default function Sparkline({ series, target, height = 120, color = "#14F195" }: Props) {
  const width = 560;
  const pad = 8;

  const { line, area, targetY, min, max } = useMemo(() => {
    if (series.length === 0) return { line: "", area: "", targetY: null as number | null, min: 0, max: 0 };
    const prices = series.map((p) => p.price);
    let lo = Math.min(...prices);
    let hi = Math.max(...prices);
    if (target !== undefined) {
      lo = Math.min(lo, target);
      hi = Math.max(hi, target);
    }
    const span = hi - lo || hi * 0.01 || 1;
    lo -= span * 0.08;
    hi += span * 0.08;
    const x = (i: number) => pad + (i / Math.max(1, series.length - 1)) * (width - pad * 2);
    const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2);
    const pts = series.map((p, i) => `${x(i).toFixed(1)},${y(p.price).toFixed(1)}`);
    return {
      line: pts.join(" "),
      area: `${pad},${height - pad} ${pts.join(" ")} ${width - pad},${height - pad}`,
      targetY: target !== undefined ? y(target) : null,
      min: lo,
      max: hi,
    };
  }, [series, target, height]);

  if (series.length === 0) {
    return <div className="spark-empty">Price history unavailable</div>;
  }

  const gid = `sg-${color.replace("#", "")}-${height}`;
  return (
    <svg
      className="sparkline"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Price chart, range ${min.toPrecision(4)} to ${max.toPrecision(4)}`}
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${gid})`} />
      {targetY !== null && (
        <line
          x1={pad}
          x2={width - pad}
          y1={targetY}
          y2={targetY}
          stroke="#9945FF"
          strokeWidth="1.5"
          strokeDasharray="5 4"
        />
      )}
      <polyline points={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" />
    </svg>
  );
}
