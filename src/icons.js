import { raw } from './lib/html.js';

const line = (body, size = 24, box = 24) =>
  raw(`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`);

export const icons = {
  globe: raw('<svg class="globe" aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2"><circle cx="24" cy="24" r="22"/><ellipse cx="24" cy="24" rx="10.5" ry="22"/><path d="M24 2v44M2 24h44M5.5 12.5h37M5.5 35.5h37"/></svg>'),
  search: line('<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5.5 5.5"/>'),
  bookmark: line('<path d="M5 2.5h14v19l-7-6-7 6z"/>', 28),
  bookmarked: line('<path fill="currentColor" d="M5 2.5h14v19l-7-6-7 6z"/>', 28),
  book: line('<path d="M12 6C10 4 6 3.5 2 4v15c4-.5 8 0 10 2 2-2 6-2.500 10-2V4c-4-.5-8 0-10 2zm0 0v15"/>', 34),
  play: raw('<svg aria-hidden="true" width="18" height="20" viewBox="0 0 18 20"><path fill="currentColor" d="M1 1v18l16-9z"/></svg>'),
  pause: raw('<svg aria-hidden="true" width="18" height="20" viewBox="0 0 18 20"><path fill="currentColor" d="M2 1h5v18H2zm9 0h5v18h-5z"/></svg>'),
  left: line('<path d="M23 12H1m7-7-7 7 7 7"/>'),
  right: line('<path d="M1 12h22m-7-7 7 7-7 7"/>'),
  down: line('<path d="m3 6 6 6 6-6"/>', 14, 18),
  close: line('<path d="M5 5l14 14M19 5 5 19"/>', 20),
  compass: raw(`<svg aria-hidden="true" viewBox="0 0 110 110"><g fill="#f7f3ea"><path d="M55 27l4.500 23.500L83 55l-23.500 4.500L55 83l-4.500-23.500L27 55l23.500-4.500z"/><path d="M39 39l13 11-2 2zM71 39 60 52l-2-2zM71 71 58 60l2-2zM39 71l11-13 2 2z"/></g><path fill="#14301f" d="M55 27v28l4.500-4.500zM83 55H55l4.500 4.500zM55 83V55l-4.500 4.500zM27 55h28l-4.500-4.500z" opacity=".55"/><g fill="#f7f3ea" font-family="Source Serif 4 Variable, serif" font-style="italic" font-size="19" text-anchor="middle"><text x="55" y="22">N</text><text x="55" y="100">S</text><text x="15" y="61">W</text><text x="95" y="61">E</text></g></svg>`),
};

export const shipSvg = '<svg aria-hidden="true" width="36" height="16" viewBox="0 0 36 16"><path fill="currentColor" d="M0 9h4V4h2V1h2v3h2v4h7V6h2v2h6V6h1v2h10l-3 7H3z"/></svg>';
