import { PageSkeleton } from "@/components/ui";

/** Leaf segment with no dynamic child, so a loading boundary here is safe. */
export default function Loading() {
  return <PageSkeleton stats={3} rows={8} />;
}
