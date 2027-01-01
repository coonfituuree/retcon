import Link from "next/link";
import type { ReactNode } from "react";
import { Brand, CrateIllustration } from "@/shared/ui";
import "./crates.css";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="access">
      <div className="cover">
        <Link href="/" aria-label="Retcon — главная">
          <Brand />
        </Link>
        <CrateIllustration className="illustration" />
        <p>Учёт оборотной тары</p>
      </div>
      <section className="entry">
        <div className="sheet">{children}</div>
      </section>
    </main>
  );
}
