/** Live opens first. An explicit ?mode=demo or ?mode=live wins for that visit, else a stored choice of Demo is kept. */
export function startingMode(stored, search = '') {
  const explicit = new URLSearchParams(search).get('mode');
  if (explicit === 'demo' || explicit === 'live') return explicit;
  return stored === 'demo' ? 'demo' : 'live';
}
