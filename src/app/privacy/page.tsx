import type { Metadata } from "next";
import { ClearLocalDataButton } from "@/components/ClearLocalDataButton";
import { LegalShell } from "@/components/LegalShell";

export const metadata: Metadata = {
  title: "Privacy — VideOK",
  description: "Local-only microphone processing, browser storage, and YouTube API Services disclosures.",
};

export default function PrivacyPage() {
  return (
    <LegalShell>
      <h1>Privacy Policy</h1>
      <p>
        VideOK is designed so you can sing without creating an account or
        uploading your voice.
      </p>

      <section className="doc-panel">
        <h2>Microphone audio stays on your device</h2>
        <ul>
          <li>
            Microphone access is requested only after you click{" "}
            <strong>Start with mic</strong> or <strong>Mic check</strong>.
          </li>
          <li>
            Audio samples are analyzed strictly in memory by your browser to
            display the input meter and calculate your local 0–100 score.
          </li>
          <li>
            Microphone audio is never routed to speakers, never recorded or
            saved to disk, and never sent to any server.
          </li>
          <li>
            Media tracks stop automatically when you finish a song, click{" "}
            <strong>Turn off mic</strong>, switch songs, or close the tab.
          </li>
        </ul>
      </section>

      <section className="doc-panel">
        <h2>Local browser storage</h2>
        <p>
          VideOK stores your Up Next queue, recently played tracks, hidden video
          IDs, volume level, and selected filter in <code>localStorage</code> on
          your device so your list stays intact on refresh.
        </p>
        <ClearLocalDataButton />
      </section>

      <section className="doc-panel">
        <h2>YouTube API Services &amp; embedded player</h2>
        <p>
          VideOK uses YouTube API Services to search for karaoke videos, verify
          pasted YouTube karaoke links, and stream karaoke videos through the
          official YouTube IFrame Player.
        </p>
        <ul>
          <li>
            When you search YouTube or check a pasted link, only your search
            text or video ID is sent to YouTube Data API v3 by our server.
          </li>
          <li>
            Playing a video loads content directly from YouTube under the{" "}
            <a
              href="https://www.youtube.com/t/terms"
              target="_blank"
              rel="noopener noreferrer"
            >
              YouTube Terms of Service
            </a>{" "}
            and{" "}
            <a
              href="https://policies.google.com/privacy"
              target="_blank"
              rel="noopener noreferrer"
            >
              Google Privacy Policy
            </a>
            .
          </li>
        </ul>
      </section>
    </LegalShell>
  );
}
