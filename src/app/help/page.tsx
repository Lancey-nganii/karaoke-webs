import type { Metadata } from "next";
import { LegalShell } from "@/components/LegalShell";

export const metadata: Metadata = {
  title: "Help — VideOK",
  description: "How to search karaoke songs, use private invite-link rooms, and get your score.",
};

export default function HelpPage() {
  return (
    <LegalShell>
      <h1>Help</h1>
      <p>
        Search any song or artist, play the karaoke video, and get a score out
        of 100 at the end.
      </p>

      <section className="doc-panel">
        <h2>Searching &amp; YouTube links</h2>
        <ul>
          <li>
            Type a song title or artist name and press <strong>Search</strong>.
            Only karaoke videos are shown.
          </li>
          <li>
            You can also paste a YouTube link and tap <strong>Add Link</strong>.
            Regular music videos, lyric videos with vocals, and Shorts are
            filtered out automatically.
          </li>
        </ul>
      </section>

      <section className="doc-panel">
        <h2>Private Rooms</h2>
        <ul>
          <li>
            Click <strong>Private Room</strong> to create a room, then copy the
            invite link and send it to friends.
          </li>
          <li>
            Only people with your invite link can enter. Friends can search and
            add songs to Up Next from their phones while the karaoke video plays
            on your screen.
          </li>
          <li>
            Use <strong>Manage</strong> anytime to lock the room, refresh the
            invite link, or remove a guest.
          </li>
        </ul>
      </section>

      <section className="doc-panel">
        <h2>How scoring works</h2>
        <ul>
          <li>
            Choose <strong>Sing with Mic</strong> to score your singing locally
            out of 100 based on steady notes and clear vocal input.
          </li>
          <li>
            Use headphones if speaker music bleeds into your microphone.
          </li>
          <li>
            Choose <strong>Just Play</strong> anytime if you prefer to sing
            without scoring.
          </li>
        </ul>
      </section>
    </LegalShell>
  );
}
