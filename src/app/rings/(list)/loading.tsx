import { PageSkeleton } from "@/components/ui";

/** Scoped to the ring list; must not cover `rings/[id]`, which can 404. */
export default function Loading() {
  return <PageSkeleton stats={3} rows={8} />;
}
