/** Authored console symbols shared by machine schematics and stock piles. */
export function materialIcon(id: string): string {
  const paths: Readonly<Record<string, string>> = {
    ore: '<path d="m5 13 7-9 12 3 4 14-10 7-12-5Z M12 4l5 12 11 5 M5 13l12 3 1 12"/>',
    alloy: '<path d="m4 12 7-6h14l3 10H4Z M4 21h24 M8 12h17 M11 6l-3 6"/>',
    part: '<path d="m12 4 8 0 2 5 5 3v8l-5 3-2 5h-8l-2-5-5-3v-8l5-3Z"/><circle cx="16" cy="16" r="5"/>',
    ingredients:
      '<path d="M16 28V13 M16 20C4 20 4 8 4 8s12 0 12 12Z M16 15C16 3 28 3 28 3s0 12-12 12Z M10 27h12"/>',
    meal: '<path d="M4 15h24c0 9-5 12-12 12S4 24 4 15Z M7 29h18 M10 4c-4 4 4 4 0 8 M17 3c-4 4 4 4 0 8 M24 4c-4 4 4 4 0 8"/>',
    'medical-supplies':
      '<path d="M5 8h22v20H5Z M10 8V4h12v4 M13 12h6v4h4v6h-4v4h-6v-4H9v-6h4Z"/>',
    'health-pack': '<path d="M8 7h16l4 9-4 12H8L4 16Z M16 11v11 M11 16h10"/>',
    science:
      '<circle cx="16" cy="16" r="2"/><ellipse cx="16" cy="16" rx="14" ry="5"/><ellipse cx="16" cy="16" rx="14" ry="5" transform="rotate(60 16 16)"/><ellipse cx="16" cy="16" rx="14" ry="5" transform="rotate(120 16 16)"/>',
  };
  const path = paths[id];
  if (!path) throw new Error(`Missing material symbol: ${id}`);
  return `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">${path}</svg>`;
}
