"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import QRCode from "qrcode";

interface InviteQrModalProps {
  inviteUrl: string;
  onClose: () => void;
}

export function InviteQrModal({ inviteUrl, onClose }: InviteQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(inviteUrl, {
      width: 480,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#1d1a18",
        light: "#f0e9de",
      },
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [inviteUrl]);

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

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Room invite QR code"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="qr-modal-box">
        <button
          type="button"
          className="modal-close-btn"
          aria-label="Close QR code"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>

        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="Room invite QR code"
            width={240}
            height={240}
            className="qr-modal-img"
          />
        ) : (
          <div className="qr-modal-img" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
