/** Top bar. Server Component — the search box and toggles hydrate individually. */

import { MobileNavToggle } from "@/components/layout/MobileNav";
import { SearchBox } from "@/components/layout/SearchBox";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

export function Header() {
  return (
    <header className="header">
      <MobileNavToggle />
      <SearchBox />
      <div className="header__spacer" />
      <ThemeToggle />
    </header>
  );
}
