/** Joins class names, skipping falsy values. Later classes do not override earlier ones: avoid passing conflicting utilities. */
export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}
