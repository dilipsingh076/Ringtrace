import { PageSkeleton } from "@/components/ui";

/**
 * Dashboard loading state.
 *
 * Scoped to the `(overview)` route group so it applies to `/` only — see the note
 * in components/ui/Feedback.tsx for why that matters.
 */
export default function Loading() {
  return <PageSkeleton stats={4} rows={6} />;
}
