import { PageSkeleton } from "@/components/ui";

/** Scoped to the account list; must not cover `accounts/[id]`. */
export default function Loading() {
  return <PageSkeleton stats={0} rows={12} titleWidth={200} />;
}
