"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import type { SearchResult } from "@/lib/domain";
import { accountHref, customerHref } from "@/lib/format";

type SearchResponse = { query: string; count: number; results: SearchResult[] };

function hrefFor(result: SearchResult): string {
  if (result.kind === "account") return accountHref(result.id);
  if (result.kind === "customer") return customerHref(result.id);
  return "/cases";
}

/**
 * Type-ahead search across accounts, customers and cases.
 *
 * The form is a real `GET /search` submission, so search works with JavaScript
 * disabled and the Enter key always does something sensible. The dropdown is
 * progressive enhancement on top of that.
 *
 * TanStack Query earns its place here: it dedupes in-flight requests, caches by
 * term so retyping a previous query is instant, and — critically — guarantees
 * that a slow response for an old term can never overwrite the results of a
 * newer one, which a hand-rolled fetch needs a request counter to achieve.
 */
export function SearchBox() {
  const router = useRouter();
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Debounce: one request per pause in typing, not one per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(term.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [term]);

  const { data, isFetching } = useQuery({
    queryKey: ["search", debounced],
    queryFn: async (): Promise<SearchResponse> => {
      const response = await fetch(`/api/search?q=${encodeURIComponent(debounced)}`);
      if (!response.ok) throw new Error("Search failed");
      return (await response.json()) as SearchResponse;
    },
    enabled: debounced.length >= 2,
  });

  const results = data?.results ?? [];

  // Close on outside click.
  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  // "/" focuses search, the way most developer tools behave.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      if (event.key === "/" && tag !== "input" && tag !== "select" && tag !== "textarea") {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!results.length) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % results.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => (current <= 0 ? results.length - 1 : current - 1));
    } else if (event.key === "Enter" && activeIndex >= 0) {
      const selected = results[activeIndex];
      if (selected) {
        event.preventDefault();
        setOpen(false);
        router.push(hrefFor(selected));
      }
    }
  }

  const showDropdown = open && debounced.length >= 2;

  return (
    <form className="search" role="search" action="/search" method="get" ref={containerRef}>
      <svg
        className="search__icon"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden="true"
      >
        <circle cx="7.2" cy="7.2" r="4.6" />
        <path d="m10.6 10.6 2.9 2.9" strokeLinecap="round" />
      </svg>

      <label className="visually-hidden" htmlFor="global-search">
        Search accounts, customers and cases
      </label>
      <input
        ref={inputRef}
        className="search__input"
        id="global-search"
        name="q"
        type="search"
        placeholder="Search accounts, customers, cases…"
        autoComplete="off"
        spellCheck={false}
        value={term}
        onChange={(event) => {
          setTerm(event.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onInputKeyDown}
        // The full combobox pattern. `aria-expanded` is only valid on an input
        // that declares role="combobox" — without the role it is an invalid ARIA
        // attribute for a searchbox, which is what Lighthouse flags.
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls="search-results"
        aria-autocomplete="list"
        aria-activedescendant={activeIndex >= 0 ? `search-result-${activeIndex}` : undefined}
      />

      {showDropdown && (
        <div className="search__results" id="search-results" role="listbox" aria-label="Search results">
          {results.length === 0 ? (
            <div className="search__empty">{isFetching ? "Searching…" : "No matches"}</div>
          ) : (
            results.map((result, index) => (
              <Link
                key={`${result.kind}-${result.id}`}
                id={`search-result-${index}`}
                className="search__result"
                href={hrefFor(result)}
                role="option"
                aria-selected={index === activeIndex}
                data-active={index === activeIndex}
                onClick={() => setOpen(false)}
              >
                <span
                  className={`search__result-label${result.kind === "account" ? " mono" : ""}`}
                >
                  {result.label}
                </span>
                <span className="search__result-detail">{result.detail || result.kind}</span>
              </Link>
            ))
          )}
        </div>
      )}
    </form>
  );
}
