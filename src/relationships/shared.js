// Details that only the relationship map needs for entries of the shared histories in ../countries/deep.
// The entries themselves, with their text, evidence and sources, stay there. Keys are the ids that lib.js gives them.
// `also` and `transfer` are explained in records.js.
export const sharedDetails = {
  'cuba/iran/drone-claims': { also: 'arms', transfer: { from: 'iran', to: 'cuba', stage: 'Alleged' } },
  // Credit offered for buying Iranian goods. Only part of the first line was reported as used.
  'cuba/iran/credit-line': { transfer: { from: 'iran', to: 'cuba', stage: 'Credit agreed' } },
  'cuba/iran/credit-ceiling': { transfer: { from: 'iran', to: 'cuba', stage: 'Credit agreed' } },
  'india/pakistan/war-1965': { also: 'conflict' },
  'india/pakistan/kargil-1999': { also: 'conflict' },
  'china/russia/zhenbao': { also: 'conflict' },
  'japan/philippines/invasion': { also: 'conflict' },
  'japan/philippines/battle-of-manila': { also: 'conflict' },
  // Goods and services. The 1956 entry is the promise and the 1976 entry is Japan’s report that it was met.
  'japan/philippines/reparations': { transfer: { from: 'japan', to: 'philippines', stage: 'Committed' } },
  'japan/philippines/reparations-complete': { transfer: { from: 'japan', to: 'philippines', stage: 'Delivered' } },
  // Security equipment. The patrol ships went to the coast guard, a civilian service, so they are not listed as arms.
  'japan/philippines/trainer-aircraft': { also: 'arms', transfer: { from: 'japan', to: 'philippines', stage: 'Delivered' } },
  'japan/philippines/air-radar': { also: 'arms', transfer: { from: 'japan', to: 'philippines', stage: 'Delivered' } },
  'japan/philippines/osa-grant': { also: 'arms', transfer: { from: 'japan', to: 'philippines', stage: 'Grant agreed' } },
  'japan/philippines/osa-handover': { also: 'arms', transfer: { from: 'japan', to: 'philippines', stage: 'Delivered' } },
  'japan/philippines/destroyers': { also: 'arms', transfer: { from: 'japan', to: 'philippines', stage: 'Pledged' } },
  'japan/philippines/patrol-ships': { transfer: { from: 'japan', to: 'philippines', stage: 'Delivered' } },
  'japan/philippines/patrol-ship-loan': { transfer: { from: 'japan', to: 'philippines', stage: 'Credit agreed' } },
  // Development loans. Only the disaster loan was reported as paid out.
  'japan/philippines/subway-loan-2024': { transfer: { from: 'japan', to: 'philippines', stage: 'Credit agreed' } },
  'japan/philippines/loans-2025': { transfer: { from: 'japan', to: 'philippines', stage: 'Credit agreed' } },
  'japan/philippines/subway-loan-2026': { transfer: { from: 'japan', to: 'philippines', stage: 'Credit agreed' } },
  'japan/philippines/disaster-loan': { transfer: { from: 'japan', to: 'philippines', stage: 'Disbursed' } },
  'japan/philippines/emergency-loan': { transfer: { from: 'japan', to: 'philippines', stage: 'Credit agreed' } },
};
