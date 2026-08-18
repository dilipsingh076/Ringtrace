/**
 * Risk-score display.
 *
 * The score is the product's whole opinion, so it gets dedicated components
 * rather than being printed as a bare number. Band colours reuse the severity
 * ramp so "critical" means the same thing everywhere in the UI.
 */

import type { RiskBand, ScoreSignal } from "@/lib/domain";
import { percent } from "@/lib/format";

export function ScoreBadge({ score, band }: { score: number; band: RiskBand }) {
  return (
    <span className={`score score--${band}`}>
      <strong className="score__value">{score}</strong>
      <span className="score__band">{band}</span>
    </span>
  );
}

export function ScoreBar({ score, band }: { score: number; band: RiskBand }) {
  return (
    <div className="score-bar" role="img" aria-label={`Risk score ${score} of 100, ${band}`}>
      <div className={`score-bar__fill score-bar__fill--${band}`} style={{ width: `${score}%` }} />
    </div>
  );
}

/**
 * Why a thing scored what it scored.
 *
 * Showing the working matters more here than in most products: an analyst is
 * being asked to act on this, and "trust the number" is not good enough. Each
 * signal states its own measurement in plain language.
 */
export function SignalBreakdown({ signals }: { signals: ScoreSignal[] }) {
  return (
    <div className="signals">
      {signals.map((signal) => (
        <div className="signal" key={signal.label}>
          <div className="signal__head">
            <span className="signal__label">{signal.label}</span>
            <span className="signal__points">
              {signal.points}<span className="faint">/{signal.max}</span>
            </span>
          </div>
          <div className="meter">
            <div className="meter__fill" style={{ width: `${percent(signal.points, signal.max)}%` }} />
          </div>
          <p className="signal__detail">{signal.detail}</p>
        </div>
      ))}
    </div>
  );
}
