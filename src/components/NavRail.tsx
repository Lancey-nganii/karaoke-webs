"use client";

import Link from "next/link";
import { ListMusic, Mic2, Search, Users } from "lucide-react";
import { BRAND } from "@/lib/brand";

export type AppView = "discover" | "queue" | "stage";

interface NavRailProps {
  activeView: AppView;
  queueCount: number;
  showStage?: boolean;
  roomCode?: string;
  onSelectView: (view: AppView) => void;
  onCreateRoom?: () => void;
}

export function BrandLogo() {
  return (
    <span className="brand-mark">
      <svg
        width="26"
        height="26"
        viewBox="0 0 26 26"
        fill="none"
        aria-hidden="true"
      >
        <rect
          x="1"
          y="1"
          width="24"
          height="24"
          rx="7"
          fill="#272320"
          stroke="#3B342E"
          strokeWidth="1.5"
        />
        <path
          d="M13 6.5a2.6 2.6 0 0 1 2.6 2.6v3.6a2.6 2.6 0 1 1-5.2 0V9.1A2.6 2.6 0 0 1 13 6.5Z"
          stroke="#D9944A"
          strokeWidth="1.8"
        />
        <path
          d="M8.5 12.6a4.5 4.5 0 0 0 9 0M13 17.2v2.4M10.4 19.6h5.2"
          stroke="#F0E9DE"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
      <span className="brand-word">
        {BRAND.lead}
        <span className="brand-word-accent">{BRAND.accent}</span>
      </span>
    </span>
  );
}

export function NavRail({
  activeView,
  queueCount,
  showStage = true,
  roomCode,
  onSelectView,
  onCreateRoom,
}: NavRailProps) {
  return (
    <>
      <aside className="nav-rail" aria-label="Primary navigation">
        <div>
          <Link href="/" style={{ textDecoration: "none" }}>
            <BrandLogo />
          </Link>
        </div>

        <nav className="nav-list" aria-label="Views">
          <button
            type="button"
            className={`nav-btn ${activeView === "discover" ? "nav-btn--active" : ""}`}
            aria-current={activeView === "discover" ? "page" : undefined}
            onClick={() => onSelectView("discover")}
          >
            <span className="nav-btn-label">
              <Search size={18} strokeWidth={2} aria-hidden="true" />
              <span>Search</span>
            </span>
          </button>

          <button
            type="button"
            className={`nav-btn ${activeView === "queue" ? "nav-btn--active" : ""}`}
            aria-current={activeView === "queue" ? "page" : undefined}
            onClick={() => onSelectView("queue")}
          >
            <span className="nav-btn-label">
              <ListMusic size={18} strokeWidth={2} aria-hidden="true" />
              <span>Up Next</span>
            </span>
            {queueCount > 0 && (
              <span
                className="nav-badge tabular"
                aria-label={`${queueCount} queued`}
              >
                {queueCount}
              </span>
            )}
          </button>

          {showStage && (
            <button
              type="button"
              className={`nav-btn ${activeView === "stage" ? "nav-btn--active" : ""}`}
              aria-current={activeView === "stage" ? "page" : undefined}
              onClick={() => onSelectView("stage")}
            >
              <span className="nav-btn-label">
                <Mic2 size={18} strokeWidth={2} aria-hidden="true" />
                <span>Stage</span>
              </span>
            </button>
          )}
        </nav>

        <div className="nav-room-box">
          {onCreateRoom && !roomCode ? (
            <button
              type="button"
              className="btn-secondary"
              style={{ width: "100%" }}
              onClick={onCreateRoom}
            >
              <Users size={16} aria-hidden="true" />
              <span>Private Room</span>
            </button>
          ) : roomCode ? (
            <div className="room-pill-nav">
              <span className="room-live-dot" aria-hidden="true" />
              <span>Room {roomCode}</span>
            </div>
          ) : null}
        </div>

        <div className="nav-footer">
          <div className="legal-links">
            <Link href="/help">Help</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
          </div>
        </div>
      </aside>

      <nav
        className={`mobile-bottom-nav ${
          showStage
            ? onCreateRoom && !roomCode
              ? "mobile-bottom-nav--4"
              : "mobile-bottom-nav--3"
            : "mobile-bottom-nav--2"
        }`}
        aria-label="Mobile navigation"
      >
        <button
          type="button"
          className={`mobile-tab-btn ${activeView === "discover" ? "mobile-tab-btn--active" : ""}`}
          onClick={() => onSelectView("discover")}
        >
          <Search size={18} strokeWidth={2} aria-hidden="true" />
          <span>Search</span>
        </button>

        <button
          type="button"
          className={`mobile-tab-btn ${activeView === "queue" ? "mobile-tab-btn--active" : ""}`}
          onClick={() => onSelectView("queue")}
        >
          <ListMusic size={18} strokeWidth={2} aria-hidden="true" />
          <span className="tabular">
            Up Next{queueCount > 0 ? ` (${queueCount})` : ""}
          </span>
        </button>

        {showStage && (
          <button
            type="button"
            className={`mobile-tab-btn ${activeView === "stage" ? "mobile-tab-btn--active" : ""}`}
            onClick={() => onSelectView("stage")}
          >
            <Mic2 size={18} strokeWidth={2} aria-hidden="true" />
            <span>Stage</span>
          </button>
        )}

        {onCreateRoom && !roomCode && (
          <button
            type="button"
            className="mobile-tab-btn"
            onClick={onCreateRoom}
          >
            <Users size={18} strokeWidth={2} aria-hidden="true" />
            <span>Room</span>
          </button>
        )}
      </nav>
    </>
  );
}
