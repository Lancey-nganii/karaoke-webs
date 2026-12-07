import type { Metadata } from "next";
import { LegalShell } from "@/components/LegalShell";

export const metadata: Metadata = {
  title: "Terms — VideOK",
  description: "Terms of use and YouTube Terms of Service disclosures for VideOK.",
};

export default function TermsPage() {
  return (
    <LegalShell>
      <h1>Terms of Use</h1>
      <p>
        VideOK is a free karaoke player and local vocal-scoring website for
        personal, non-commercial use.
      </p>

      <section className="doc-panel">
        <h2>YouTube content</h2>
        <ul>
          <li>
            By using VideOK to search or play YouTube karaoke videos, you agree
            to the{" "}
            <a
              href="https://www.youtube.com/t/terms"
              target="_blank"
              rel="noopener noreferrer"
            >
              YouTube Terms of Service
            </a>
            .
          </li>
          <li>
            All streamed videos and lyrics belong to their respective creators
            and rights holders.
          </li>
        </ul>
      </section>

      <section className="doc-panel">
        <h2>Scoring</h2>
        <p>
          Scores (0–100) are calculated locally on your device for entertainment
          and vocal consistency practice.
        </p>
      </section>
    </LegalShell>
  );
}
