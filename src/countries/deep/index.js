import china from './china.js';
import chinaRussia from './china-russia.js';
import cuba from './cuba.js';
import india from './india.js';
import indiaPakistan from './india-pakistan.js';
import iran from './iran.js';
import cubaIran from './cuba-iran.js';
import japan from './japan.js';
import japanPhilippines from './japan-philippines.js';
import pakistan from './pakistan.js';
import philippines from './philippines.js';
import russia from './russia.js';
import ukraine from './ukraine.js';
import unitedStates from './united-states.js';

/** Countries with a researched profile on top of the archived Factbook text. */
export const deepProfiles = { china, cuba, india, iran, japan, pakistan, philippines, russia, ukraine, 'united-states': unitedStates };
/** Shared histories, keyed by both slugs in alphabetical order. */
export const pairs = { [chinaRussia.key]: chinaRussia, [cubaIran.key]: cubaIran, [indiaPakistan.key]: indiaPakistan, [japanPhilippines.key]: japanPhilippines };
export const pairKey = (a, b) => [a, b].sort().join('/');
export const pairFor = (slug) => Object.values(pairs).filter((p) => p.slugs.includes(slug));
