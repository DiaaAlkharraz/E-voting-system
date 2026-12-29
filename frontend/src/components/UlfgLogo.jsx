import React, { useState } from "react";

/**
 * Renders the official ULFG Faculty of Engineering logo (/images/ulfg-logo.png)
 * with a crisp SVG fallback if the image ever fails to load.
 */
export default function UlfgLogo({ size = 84, round = false, className = "" }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-label="Faculty of Engineering Logo"
      >
        {round ? (
          <circle cx="50" cy="50" r="50" fill="#2e63a6" />
        ) : (
          <rect x="0" y="0" width="100" height="100" fill="#2e63a6" />
        )}
        <path
          d="M22 18 L22 54 C22 71 34 83 50 83 C66 83 78 71 78 54 L78 24"
          stroke="#ebb11d"
          strokeWidth="9"
          strokeLinecap="round"
          fill="none"
        />
        <ellipse cx="50" cy="40" rx="11" ry="8" stroke="#ffffff" strokeWidth="3.5" fill="#2e63a6" />
        <circle cx="50" cy="40" r="3.5" fill="#ebb11d" />
      </svg>
    );
  }

  return (
    <img
      src="/images/ulfg-logo.png"
      alt="ULFG — Faculty of Engineering, Lebanese University"
      width={size}
      height={size}
      onError={() => setFailed(true)}
      className={`object-contain select-none ${round ? "rounded-full" : ""} ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
