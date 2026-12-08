import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VideOK — Simple Low-Glare Karaoke",
  description:
    "Search OPM and international karaoke videos by song title or artist, queue tracks locally, and score your singing on your device.",
  referrer: "strict-origin-when-cross-origin",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
