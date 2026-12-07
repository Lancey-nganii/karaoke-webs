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
    <form className="search-form" onSubmit={handleSubmit} role="search">
      {isUrl ? (
        <Link2 size={18} className="search-icon" aria-hidden="true" />
      ) : (
        <Search size={18} className="search-icon" aria-hidden="true" />
      )}

      <label htmlFor="videok-search" className="sr-only">
        Search a song, artist, or paste a YouTube karaoke link
      </label>
      <input
        id="videok-search"
        ref={inputRef}
        type="text"
        className="search-input"
        value={value}
        maxLength={160}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search a song, artist, or paste a YouTube link"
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
            ? "Add Link"
            : "Search"}
      </button>
    </form>
  );
}
