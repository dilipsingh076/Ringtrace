"use client";

/**
 * Client-side providers.
 *
 * Only TanStack Query needs one. It is used for the two things in this app that
 * are genuinely client-fetched — type-ahead search and the database health pill
 * — where its request deduplication, caching and background-refetch behaviour
 * do real work. Every other read happens in a Server Component, which needs no
 * provider at all.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }) {
  // Created in state, not at module scope: a module-level client would be
  // shared between requests on the server and leak one user's cached data into
  // another's render.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // The graph is static between seeds — there is nothing to gain from
            // refetching on every window focus.
            refetchOnWindowFocus: false,
            staleTime: 30_000,
            retry: 1,
          },
        },
      }),
  );

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
