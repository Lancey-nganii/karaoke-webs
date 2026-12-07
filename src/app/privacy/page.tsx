import type { Metadata } from "next";
import { ClearLocalDataButton } from "@/components/ClearLocalDataButton";
import { LegalShell } from "@/components/LegalShell";

export const metadata: Metadata = {
  title: "Privacy — VideOK",
  description: "Local microphone analysis, private room queues, and YouTube API disclosures.",
};

export default function PrivacyPage() {
  return (
    <LegalShell>
      <h1>Privacy Policy</h1>
      <p>
        VideOK lets you sing and share a room queue without creating an account
        or uploading your voice.
      </p>

      <section className="doc-panel">
        <h2>Microphone audio stays on your device</h2>
        <ul>
          <li>
            Microphone access is requested only after you choose{" "}
            <strong>Sing with Mic</strong> or <strong>Mic Check</strong>.
          </li>
          <li>
            Audio is analyzed strictly in your browser memory to measure your
            0–100 score. Nothing is recorded, stored, or sent to any server.
          </li>
        </ul>
      </section>

      <section className="doc-panel">
        <h2>Private rooms &amp; browser storage</h2>
        <ul>
          <li>
            When you start a private room, the room name, display names, and
            shared queue are stored temporarily to sync between guests and
            expire automatically after 24 hours.
          </li>
          <li>
            Solo queues and recent songs stay in your browser&apos;s{" "}
            <code>localStorage</code>.
          </li>
        </ul>
        <ClearLocalDataButton />
      </section>

      <section className="doc-panel">
        <h2>YouTube API Services</h2>
        <p>
          VideOK uses YouTube API Services to search karaoke videos, check
          pasted links, and stream videos through the official YouTube Player
          under the{" "}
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
        </p>
      </section>
    </LegalShell>
  );
}
