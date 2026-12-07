"use client";

import type { FormEvent, RefObject } from "react";
import { Link2, Search, X } from "lucide-react";
import { looksLikeUrl } from "@/lib/youtube-url";

interface SearchBarProps {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  isLoading: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
}

export function SearchBar({
  inputRef,
  value,
  isLoading,
  onChange,
  onSubmit,
  onClear,
}: SearchBarProps) {
  const isUrl = looksLikeUrl(value);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <div className="search-wrap">
      <form className="search-form" onSubmit={handleSubmit} role="search">
        {isUrl ? (
          <Link2 size={18} className="search-icon" aria-hidden="true" />
        ) : (
          <Search size={18} className="search-icon" aria-hidden="true" />
        )}

        <label htmlFor="videok-search" className="sr-only">
          Search song title, artist, or paste a YouTube karaoke link
        </label>
        <input
          id="videok-search"
          ref={inputRef}
          type="text"
          className="search-input"
          value={value}
          maxLength={160}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Search song, artist, or paste a YouTube karaoke link..."
          autoComplete="off"
        />

        {value.trim().length > 0 && (
          <button
            type="button"
            className="search-clear"
            aria-label="Clear search"
            onClick={onClear}
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}

        <button
          type="submit"
          className="search-submit"
          disabled={isLoading || value.trim().length === 0}
        >
          {isLoading
            ? isUrl
              ? "Checking..."
              : "Searching..."
            : isUrl
              ? "Check Link"
              : "Search YouTube"}
        </button>
      </form>

      <div className="search-meta-row">
        <span>
          {isUrl
            ? "Pasted links are checked before loading. Non-karaoke videos will not appear."
            : "Typing filters your local book instantly. Press Enter to search YouTube karaoke videos."}
        </span>
        <span className="search-shortcut-hint">
          Shortcut <span className="kbd-chip">/</span>
        </span>
      </div>
    </div>
  );
}
