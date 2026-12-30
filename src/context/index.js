// Fills the background part of a live guide. Loaded on demand, because the histories are large.
import directory from '../countries/directory.json';
import { archiveProblem, archiveView, contextView } from './view.js';

let profiles = null;
async function loadProfiles() {
  if (!profiles) {
    const response = await fetch(`${import.meta.env.BASE_URL}data/country-profiles.json`, { signal: AbortSignal.timeout(20e3) });
    if (!response.ok) throw new Error(`Status ${response.status}`);
    profiles = (await response.json()).profiles;
  }
  return profiles;
}

/** Only the archived part is redrawn, so links the reader has already reached stay in place. */
export async function showArchive(box, story) {
  const part = box.querySelector('#context-archive');
  if (!part) return;
  try {
    part.innerHTML = archiveView(story, await loadProfiles(), directory);
  } catch {
    part.innerHTML = archiveProblem;
  }
}

export function showContext(box, story) {
  box.innerHTML = contextView(story, directory);
  return showArchive(box, story);
}
