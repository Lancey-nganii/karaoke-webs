import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "./NavRail";

interface LegalShellProps {
  children: React.ReactNode;
}

export function LegalShell({ children }: LegalShellProps) {
  return (
    <div className="doc-shell">
      <div className="doc-container">
        <header className="doc-topbar">
          <Link href="/" style={{ textDecoration: "none" }}>
            <BrandLogo />
          </Link>
          <nav className="legal-links" aria-label="Footer pages">
            <Link href="/">Songbook</Link>
            <Link href="/help">Help</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
          </nav>
        </header>

        <article className="doc-article">{children}</article>

        <footer style={{ paddingTop: 12 }}>
          <Link href="/" className="btn-secondary">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to VideOK</span>
          </Link>
        </footer>
      </div>
    </div>
  );
}
