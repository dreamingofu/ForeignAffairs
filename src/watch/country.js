export function isFollowing(prefs, slug) {
  return prefs.countries.includes(slug);
}

export function toggleFollow(slug, { readPrefs, writePrefs }) {
  const prefs = readPrefs();
  const countries = prefs.countries;
  const following = countries.includes(slug);
  const expected = !following;
  try {
    writePrefs({
      ...prefs,
      countries: following ? countries.filter((country) => country !== slug) : [...countries, slug],
    });
  } catch {
    // The write may have completed before storage reported an error; verify the saved value below.
  }
  const updated = readPrefs();
  const actual = isFollowing(updated, slug);
  return { prefs: updated, following: actual, saved: actual === expected };
}

const controls = new Set();

function syncControls() {
  for (const control of controls) {
    if (!control.button.isConnected) {
      controls.delete(control);
      continue;
    }
    control.update(control.readPrefs());
  }
}

let listening = false;

export function mountCountryFollow(root, place, settings) {
  const heading = root.querySelector('.masthead > div > h1');
  if (!heading) return;

  const control = document.createElement('span');
  control.className = 'country-follow';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'country-follow__button';
  button.setAttribute('aria-pressed', 'false');
  button.setAttribute('aria-label', `Follow ${place.name}`);

  const link = document.createElement('a');
  link.className = 'country-follow__manage';
  link.href = './?mode=live#/watchlist';
  link.textContent = 'Live map alerts';
  link.setAttribute('aria-label', 'Manage alerts on the Live world map');

  const feedback = document.createElement('span');
  feedback.className = 'sr-only';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');

  control.append(button, link, feedback);
  const mounted = {
    button,
    readPrefs: settings.readPrefs,
    update(prefs) {
      const following = isFollowing(prefs, place.slug);
      button.textContent = following ? 'Following' : 'Follow';
      button.setAttribute('aria-pressed', String(following));
      button.setAttribute('aria-label', `${following ? 'Following' : 'Follow'} ${place.name}`);
    },
  };
  mounted.update(settings.readPrefs());
  button.addEventListener('click', () => {
    const result = toggleFollow(place.slug, settings);
    mounted.update(result.prefs);
    feedback.className = result.saved ? 'sr-only' : 'country-follow__error';
    feedback.textContent = result.saved
      ? `${place.name} ${result.following ? 'added to' : 'removed from'} followed countries.`
      : 'Could not save. Check browser storage settings.';
  });
  heading.insertAdjacentElement('afterend', control);
  for (const existing of controls) {
    if (!existing.button.isConnected) controls.delete(existing);
  }
  controls.add(mounted);

  if (!listening) {
    window.addEventListener('storage', (event) => {
      if (event.key === null || event.key === 'meridian.watch.v1') syncControls();
    });
    listening = true;
  }
}
