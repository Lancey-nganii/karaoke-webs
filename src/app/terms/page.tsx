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
        VideOK is a free karaoke player and local vocal-scoring tool provided
        for personal, non-commercial use.
      </p>

      <section className="doc-panel">
        <h2>YouTube content &amp; Terms of Service</h2>
        <ul>
          <li>
            By using VideOK to search or play YouTube karaoke videos, you agree
            to be bound by the{" "}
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
            All streamed videos, audio, and embedded lyrics belong to their
            respective YouTube creators and rights holders. VideOK does not
            host, download, or redistribute YouTube media files.
          </li>
          <li>
            VideOK filters search results and pasted links so only embeddable
            karaoke videos appear. Individual tracks may become unavailable if a
            creator disables embedding or updates video availability.
          </li>
        </ul>
      </section>

      <section className="doc-panel">
        <h2>Local scoring disclaimer</h2>
        <p>
          Singing scores (0–100) are calculated locally for entertainment and
          vocal consistency practice only. They reflect note steadiness and tone
          clarity picked up by your device microphone.
        </p>
      </section>
    </LegalShell>
  );
}
