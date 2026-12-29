import React from "react";
import { getCandidateProfile } from "../lib/candidateIcons";

/**
 * Clean flat cartoon student avatar (boy or girl) — no real people photos.
 */
export default function CandidateAvatar({ candidateId, size = 56, className = "" }) {
  const p = getCandidateProfile(candidateId);
  const isGirl = p.gender === "girl";
  const bgTint = isGirl ? "#eef4fb" : "#f0f3f7";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 border border-black/15 rounded-sm ${className}`}
      aria-label={isGirl ? "Female candidate cartoon icon" : "Male candidate cartoon icon"}
    >
      {/* Subtle academic backdrop */}
      <rect width="80" height="80" fill={bgTint} />
      <circle cx="40" cy="40" r="34" fill="#ffffff" fillOpacity="0.6" />

      {/* Back hair for girl styles */}
      {isGirl && p.style === "long" && (
        <path
          d="M21 34 C20 20 30 14 40 14 C50 14 60 20 59 34 L62 56 C55 58 25 58 18 56 Z"
          fill={p.hair}
        />
      )}
      {isGirl && p.style === "bob" && (
        <path
          d="M21 34 C21 20 30 14 40 14 C50 14 59 20 59 34 L60 47 C54 49 26 49 20 47 Z"
          fill={p.hair}
        />
      )}
      {isGirl && p.style === "ponytail" && (
        <g>
          <path d="M52 24 C63 24 68 33 65 44 C61 42 57 38 54 33 Z" fill={p.hair} />
          <circle cx="53" cy="24" r="3.2" fill="#ebb11d" />
        </g>
      )}

      {/* Shoulders / Shirt */}
      <path
        d="M16 80 C16 64 26 57 40 57 C54 57 64 64 64 80 Z"
        fill={p.shirt}
      />
      {/* Shirt collar accent */}
      <path d="M32 57 L40 66 L48 57 Z" fill="#ffffff" />

      {/* Neck */}
      <rect x="35" y="48" width="10" height="11" rx="4" fill={p.skin} />

      {/* Ears */}
      <circle cx="24" cy="36" r="3.8" fill={p.skin} />
      <circle cx="56" cy="36" r="3.8" fill={p.skin} />

      {/* Head */}
      <ellipse cx="40" cy="35" rx="15.5" ry="17" fill={p.skin} />

      {/* Rosy cartoon cheeks */}
      <ellipse cx="31" cy="39.5" rx="2.6" ry="1.4" fill="#e58c8a" fillOpacity="0.45" />
      <ellipse cx="49" cy="39.5" rx="2.6" ry="1.4" fill="#e58c8a" fillOpacity="0.45" />

      {/* Front hair */}
      {isGirl ? (
        <path
          d="M24 31 C24 19 31 14 40 14 C49 14 56 19 56 31 C52 25 46 23 40 25 C34 23 28 25 24 31 Z"
          fill={p.hair}
        />
      ) : p.style === "curly" ? (
        <g fill={p.hair}>
          <circle cx="30" cy="21" r="6.5" />
          <circle cx="37" cy="18" r="6.5" />
          <circle cx="44" cy="18" r="6.5" />
          <circle cx="50" cy="22" r="6" />
          <circle cx="26" cy="27" r="4.5" />
          <circle cx="54" cy="27" r="4.5" />
        </g>
      ) : p.style === "parted" ? (
        <path
          d="M24 33 C23 19 30 14 41 14 C51 14 57 20 56 33 C53 26 48 22 39 22 C33 22 28 26 24 33 Z"
          fill={p.hair}
        />
      ) : (
        <path
          d="M24 32 C24 20 31 14 40 14 C49 14 56 20 56 32 C53 26 47 23 40 23 C33 23 27 26 24 32 Z"
          fill={p.hair}
        />
      )}

      {/* Eyes */}
      <circle cx="34" cy="35" r="2.2" fill="#222222" />
      <circle cx="46" cy="35" r="2.2" fill="#222222" />
      <circle cx="34.8" cy="34.2" r="0.7" fill="#ffffff" />
      <circle cx="46.8" cy="34.2" r="0.7" fill="#ffffff" />

      {/* Optional cartoon glasses */}
      {p.glasses && (
        <g stroke="#2c3e50" strokeWidth="1.6" fill="none">
          <rect x="29.5" y="31.5" width="9" height="7" rx="2.5" />
          <rect x="41.5" y="31.5" width="9" height="7" rx="2.5" />
          <line x1="38.5" y1="35" x2="41.5" y2="35" />
        </g>
      )}

      {/* Friendly smile */}
      <path
        d="M35 42.5 Q40 46.8 45 42.5"
        stroke="#7a4435"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />

      {/* Subtle gold pin at corner to show year election badge vibe */}
      <circle cx="67" cy="13" r="4.5" fill={isGirl ? "#ebb11d" : "#2e63a6"} stroke="#ffffff" strokeWidth="1.5" />
    </svg>
  );
}
