import type { Metadata } from "next";
import { LegalShell } from "@/components/LegalShell";

export const metadata: Metadata = {
  title: "Help — VideOK",
  description: "How VideOK karaoke search, YouTube link checks, and local mic scoring work.",
};

export default function HelpPage() {
  return (
    <LegalShell>
      <h1>Help &amp; Quick Guide</h1>
      <p>
        VideOK is a simple, low-glare karaoke web app. Search by song title or
        artist name, paste a YouTube karaoke link, and sing with optional
        local microphone scoring.
      </p>

      <section className="doc-panel">
        <h2>Finding karaoke songs</h2>
        <ul>
          <li>
            <strong>Instant local book:</strong> Typing in the search bar filters
            your loaded karaoke book immediately without using any API quota.
          </li>
          <li>
            <strong>YouTube karaoke search:</strong> Press <strong>Enter</strong>{" "}
            or click <strong>Search YouTube</strong> to look up OPM and
            international karaoke videos. Only videos that pass the karaoke-only
            filter (embeddable, 1:15–10:00, not music videos or plain lyric
            videos) will appear.
          </li>
          <li>
            <strong>Pasting a YouTube link:</strong> Paste any standard YouTube
            watch or <code>youtu.be</code> link and click{" "}
            <strong>Check Link</strong>. If the video is not detected as an
            embeddable karaoke video, nothing is added or loaded.
          </li>
        </ul>
      </section>

      <section className="doc-panel">
        <h2>How the 0–100 score works</h2>
        <p>
          Every scored take shows <strong>&ldquo;Based on steady notes and clear vocal input.&rdquo;</strong>{" "}
          Your score is calculated 100% locally in your browser from two parts:
        </p>
        <ul>
          <li>
            <strong>Note steadiness (60%):</strong> Measures how steadily you
            hold notes within each sung phrase while allowing natural vibrato and
            note changes.
          </li>
          <li>
            <strong>Tone clarity (40%):</strong> Measures how cleanly the pitch
            detector tracks your voice across several phrases. Singing louder or
            picking a longer song does not award extra points.
          </li>
          <li>
            <strong>What it does not measure:</strong> VideOK does not compare
            your voice to the song&apos;s reference melody, lyrics, or timing.
          </li>
        </ul>
      </section>

      <section className="doc-panel">
        <h2>Microphone tips</h2>
        <ul>
          <li>
            <strong>Use headphones when possible:</strong> Speaker music picked
            up by your mic can affect pitch clarity.
          </li>
          <li>
            <strong>If mic permission is blocked:</strong> Choose{" "}
            <strong>Play without scoring</strong> anytime — videos play normally
            without microphone access.
          </li>
          <li>
            <strong>Keyboard shortcuts:</strong> Press <code>/</code> to jump to
            search, <code>Space</code> to play/pause, <code>F</code> to expand
            Full Stage, and <code>Esc</code> to return.
          </li>
        </ul>
      </section>
    </LegalShell>
  );
}
