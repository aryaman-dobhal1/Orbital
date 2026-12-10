/** Wordmark glyph: a planet drawn as a hairline, one tilted orbit, one object on it. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" fill="none">
      <circle cx="16" cy="16" r="7" stroke="#EAF4FF" strokeWidth="1.4" />
      <ellipse cx="16" cy="16" rx="14" ry="5" stroke="#EAF4FF" strokeOpacity="0.45" strokeWidth="1" transform="rotate(-24 16 16)" />
      <circle cx="28.4" cy="10.5" r="1.8" fill="#38BDF8" />
    </svg>
  );
}
