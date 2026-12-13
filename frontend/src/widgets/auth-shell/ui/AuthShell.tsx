import type { ReactNode } from "react";
import { Brand } from "@/shared/ui";
import "./crates.css";

function Crate({ top = false }: { top?: boolean }) {
  return (
    <div className={top ? "crate top" : "crate"}>
      <div className="lid" />
      <div className="side front">
        <span className="barcode" />
      </div>
      <div className="side end" />
    </div>
  );
}

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="access">
      <div className="cover">
        <Brand />
        <div className="illustration" aria-hidden="true">
          <Crate />
          <Crate top />
        </div>
        <p>Учёт оборотной тары</p>
      </div>
      <section className="entry">
        <div className="sheet">{children}</div>
      </section>
    </main>
  );
}
