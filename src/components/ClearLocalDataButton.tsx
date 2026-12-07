"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { clearAllLocalData } from "@/lib/storage";

export function ClearLocalDataButton() {
  const [cleared, setCleared] = useState(false);

  const handleClear = () => {
    clearAllLocalData();
    setCleared(true);
  };

  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
      <button type="button" className="btn-secondary" onClick={handleClear}>
        <Trash2 size={15} aria-hidden="true" />
        <span>Clear saved queue &amp; preferences</span>
      </button>
      {cleared && (
        <span style={{ fontSize: 13, color: "var(--color-ready-text)" }}>
          Local queue, recent songs, and filter preferences cleared.
        </span>
      )}
    </div>
  );
}
