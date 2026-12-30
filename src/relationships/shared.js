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
};
