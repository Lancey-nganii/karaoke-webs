"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Users, X } from "lucide-react";
import type { RoomMicMode } from "@/lib/types";

interface CreateRoomModalProps {
  onClose: () => void;
  onCreated: (code: string) => void;
}

export function CreateRoomModal({ onClose, onCreated }: CreateRoomModalProps) {
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [roomName, setRoomName] = useState("");
  const [hostName, setHostName] = useState("");
  const [micMode, setMicMode] = useState<RoomMicMode>("automatic");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    nameInputRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomName: roomName.trim() || "Karaoke Room",
          hostName: hostName.trim() || "Host",
          micMode,
        }),
      });
      const data = (await res.json()) as {
        status?: string;
        room?: { code?: string };
        message?: string;
      };
      if (!res.ok || data.status !== "ok" || !data.room?.code) {
        setError(data.message || "Could not create room right now.");
        setSubmitting(false);
        return;
      }
      onCreated(data.room.code);
    } catch {
      setError("Could not create room right now. Please try again.");
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-room-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="dialog-card">
        <button
          type="button"
          className="modal-close-btn"
          aria-label="Close"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>

        <div className="dialog-head">
          <Users size={22} color="#D9944A" aria-hidden="true" />
          <h2 id="create-room-title">Start a Private Room</h2>
        </div>

        <p className="dialog-copy">
          Share your invite link so friends can search and add songs to Up Next
          while the karaoke video plays on this screen.
        </p>

        <form onSubmit={handleSubmit} className="dialog-form">
          <label className="field-label">
            <span>Room name</span>
            <input
              ref={nameInputRef}
              type="text"
              className="field-input"
              maxLength={60}
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              placeholder="Living Room"
            />
          </label>

          <label className="field-label">
            <span>Your name</span>
            <input
              type="text"
              className="field-input"
              maxLength={32}
              value={hostName}
              onChange={(e) => setHostName(e.target.value)}
              placeholder="Host"
            />
          </label>

          <div className="field-label">
            <span>Mic config</span>
            <div
              className="mic-mode-grid"
              role="radiogroup"
              aria-label="Mic config"
            >
              <button
                type="button"
                role="radio"
                aria-checked={micMode === "automatic"}
                className={`mic-mode-option ${micMode === "automatic" ? "mic-mode-option--active" : ""}`}
                onClick={() => setMicMode("automatic")}
              >
                Automatic
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={micMode === "manual"}
                className={`mic-mode-option ${micMode === "manual" ? "mic-mode-option--active" : ""}`}
                onClick={() => setMicMode("manual")}
              >
                Manual
              </button>
            </div>
            <span className="dialog-subcopy">
              {micMode === "automatic"
                ? "Automatically passes the mic to whoever queued the next song."
                : "Host or guests manually tap Use as Mic whenever they want."}
            </span>
          </div>

          {error && (
            <div className="notice-bar notice-bar--error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <div className="modal-actions" style={{ justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn-secondary"
              disabled={submitting}
              onClick={onClose}
            >
              <span>Cancel</span>
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={submitting}
            >
              <span>{submitting ? "Creating..." : "Create Room"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
