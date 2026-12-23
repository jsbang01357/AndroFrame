import type { PropsWithChildren } from "react";

import { Header } from "./Header";
import { Sidebar } from "./Sidebar";

export function AppShell({ children }: PropsWithChildren) {
  return (
    <div className="app-shell">
      <a className="j-skip" href="#main">
        본문으로 건너뛰기 / Skip to content
      </a>
      <Sidebar />
      <div className="app-shell__content">
        <Header />
        <main className="page-container" id="main" tabIndex={-1}>{children}</main>
      </div>
    </div>
  );
}
