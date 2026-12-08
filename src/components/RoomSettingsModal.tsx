"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Lock, RefreshCw, Trash2, Unlock, UserMinus, X } from "lucide-react";
import type { RoomMember, RoomMicMode } from "@/lib/types";

interface RoomSettingsModalProps {
  roomName: string;
  inviteUrl: string;
  isLocked: boolean;
  micMode: RoomMicMode;
  members: RoomMember[];
  activeMicMemberId?: number | null;
  busy: boolean;
  onToggleLock: () => void;
  onChangeMicMode: (mode: RoomMicMode) => void;
  onRotateLink: () => void;
  onUnlinkMic?: () => void;
  onRemoveMember: (memberId: number) => void;
  onEndRoom: () => void;
  onClose: () => void;
}

export function RoomSettingsModal({
  roomName,
  inviteUrl,
  isLocked,
  micMode,
  members,
  activeMicMemberId = null,
  busy,
  onToggleLock,
  onChangeMicMode,
  onRotateLink,
  onUnlinkMic,
  onRemoveMember,
  onEndRoom,
  onClose,
}: RoomSettingsModalProps) {
  const [copied, setCopied] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="dialog-card dialog-card--wide">
        <button
          type="button"
          className="modal-close-btn"
          aria-label="Close"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>

        <h2 id="room-settings-title" className="dialog-title">
          {roomName}
        </h2>

        <div className="dialog-section">
          <div className="dialog-section-head">
            <span>Invite link</span>
            <button
              type="button"
              className="btn-ghost"
              disabled={busy}
              onClick={onRotateLink}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>New Link</span>
            </button>
          </div>

          <div className="invite-copy-row">
            <input
              type="text"
              readOnly
              value={inviteUrl}
              aria-label="Room invite link"
              className="field-input"
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              type="button"
              className={copied ? "btn-secondary" : "btn-primary"}
              onClick={handleCopy}
            >
              {copied ? (
                <>
                  <Check size={15} aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy size={15} aria-hidden="true" />
                  <span>Copy Link</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="dialog-section">
          <div className="dialog-section-head">
            <span>Mic config</span>
          </div>
          <div
            className="mic-mode-grid"
            role="radiogroup"
            aria-label="Mic config"
          >
            <button
              type="button"
              role="radio"
              aria-checked={micMode === "automatic"}
              disabled={busy}
              className={`mic-mode-option ${micMode === "automatic" ? "mic-mode-option--active" : ""}`}
              onClick={() => onChangeMicMode("automatic")}
            >
              Automatic
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={micMode === "manual"}
              disabled={busy}
              className={`mic-mode-option ${micMode === "manual" ? "mic-mode-option--active" : ""}`}
              onClick={() => onChangeMicMode("manual")}
            >
              Manual
            </button>
          </div>
          <p className="dialog-subcopy">
            {micMode === "automatic"
              ? "Automatically passes the mic to whoever queued the next song."
              : "Host or guests manually tap Use as Mic whenever they want."}
          </p>
        </div>

        <div className="dialog-section">
          <div className="dialog-row-between">
            <div>
              <strong>Room access</strong>
              <p className="dialog-subcopy">
                {isLocked
                  ? "Locked — new guests cannot join."
                  : "Anyone with the invite link can join."}
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={onToggleLock}
            >
              {isLocked ? (
                <>
                  <Unlock size={15} aria-hidden="true" />
                  <span>Unlock Room</span>
                </>
              ) : (
                <>
                  <Lock size={15} aria-hidden="true" />
                  <span>Lock Room</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="dialog-section">
          <div className="dialog-section-head">
            <span>In this room ({members.length})</span>
          </div>
          <ul className="member-list">
            {members.map((m) => (
              <li key={m.id} className="member-row">
                <span>
                  <strong>{m.displayName}</strong>
                  <span className="member-role">
                    {m.role === "host" ? "Host" : "Guest"}
                  </span>
                  {m.id === activeMicMemberId && (
                    <span
                      className="status-pill status-pill--mic"
                      style={{ marginLeft: 8 }}
                    >
                      Mic
                    </span>
                  )}
                </span>
                {m.role === "guest" && (
                  <div className="btn-row">
                    {m.id === activeMicMemberId && onUnlinkMic && (
                      <button
                        type="button"
                        className="btn-ghost"
                        disabled={busy}
                        onClick={onUnlinkMic}
                      >
                        <span>Unlink Mic</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-ghost"
                      disabled={busy}
                      onClick={() => onRemoveMember(m.id)}
                    >
                      <UserMinus size={14} aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="dialog-footer">
          {!confirmEnd ? (
            <button
              type="button"
              className="btn-danger"
              disabled={busy}
              onClick={() => setConfirmEnd(true)}
            >
              <Trash2 size={15} aria-hidden="true" />
              <span>End Room</span>
            </button>
          ) : (
            <div className="btn-row">
              <button
                type="button"
                className="btn-danger"
                disabled={busy}
                onClick={onEndRoom}
              >
                <span>Confirm End Room</span>
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setConfirmEnd(false)}
              >
                <span>Cancel</span>
              </button>
            </div>
          )}

          <button type="button" className="btn-primary" onClick={onClose}>
            <span>Done</span>
          </button>
        </div>
      </div>
    </div>
  );
}
