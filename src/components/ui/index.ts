/**
 * Presentational primitives — the shared design system.
 *
 * All Server Components: none need state, effects or event handlers, so none ship
 * JavaScript to the browser. Keeping them free of `"use client"` is what holds the
 * client bundle down to the handful of components that genuinely need
 * interactivity (search, theme toggle, graph).
 *
 * This file is a re-export barrel and nothing else — implementations live in the
 * sibling modules so that each is findable by name. Pages import from
 * `@/components/ui`, which keeps the public surface one import deep regardless of
 * how the internals are grouped.
 */

export { Badge, CaseStatusBadge, Rank, RoleBadge, SeverityBadge, StatusBadge } from "./Badge";
export { FindingIntro, HowToRead, Term } from "./Explain";
export { EmptyState, PageSkeleton, SkeletonStats, SkeletonTable } from "./Feedback";
export { MeteredValue, SeverityBar } from "./Meter";
export { MoneyFlow } from "./MoneyFlow";
export { Breadcrumb, Callout, Card, DetailRow, GroupHead, PageHead, SectionHead } from "./Page";
export { ScoreBadge, ScoreBar, SignalBreakdown } from "./Score";
export { StatCard, StatGrid } from "./Stat";
export { AccountLink, CustomerLink, FilterPills, TableWrap } from "./Table";
