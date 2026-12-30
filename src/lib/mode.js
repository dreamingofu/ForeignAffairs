/** Live opens first. Only a stored choice of Demo changes that. */
export const startingMode = (stored) => (stored === 'demo' ? 'demo' : 'live');
