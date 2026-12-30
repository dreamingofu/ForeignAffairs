/**
 * What each label promises. A label covers only the point named in the entry's `covers` text, never the
 * whole entry. Reporting that rests on one side has no label: `reportedBy` names whose word it is.
 */
export const EVIDENCE = {
  documented: {
    label: 'Documented',
    meaning: 'An official record or published research shows that this happened. It does not mean every claim made at the time was true.',
  },
  corroborated: {
    label: 'Corroborated',
    meaning: 'Evidence from at least two separate origins supports it, such as both governments or two independent newsrooms. Outlets repeating one source count once.',
  },
  alleged: {
    label: 'Alleged',
    meaning: 'A named party says so. We found no public evidence that confirms it. The answer from the other side is shown with it.',
  },
  disputed: {
    label: 'Disputed',
    meaning: 'The parties or the sources contradict each other, and the public record does not settle who is right.',
  },
  disproven: {
    label: 'Disproven',
    meaning: 'Strong evidence contradicts the claim. No entry currently carries this label.',
  },
};

const RECORDS = new Set(['Official record', 'Research']);

const agency = (publisher) => publisher.split(' via ')[0];
const distinct = (values) => new Set(values.map((v) => v.trim().toLowerCase())).size === values.length;

/** `origins` pairs whoever the information comes from with the cited page that carries it. */
function independent(origins = [], sources) {
  return origins.length > 1
    && origins.every(([, source]) => sources.includes(source))
    && distinct(origins.map(([who]) => who))
    && distinct(origins.map(([, source]) => agency(source.publisher)));
}

/** Lists what is missing before an entry may carry its label. An empty list means the label is earned. */
export function checkEvidence({ evidence, covers, origins, sources = [], claimant, response, reportedBy }) {
  const problems = [];
  if (!sources.length) problems.push('needs a source');
  if (sources.some((s) => !s?.title || !s.publisher || !s.kind || !s.url?.startsWith('https://'))) problems.push('has an incomplete source');
  if (!evidence) return problems;
  if (!EVIDENCE[evidence]) problems.push(`unknown label ${evidence}`);
  if (!covers) problems.push('must say what the label covers');
  if (reportedBy) problems.push('is either labelled or attributed, not both');
  if (evidence === 'documented' && !sources.some((s) => RECORDS.has(s.kind))) problems.push('needs an official record or research');
  if (['corroborated', 'disproven'].includes(evidence) && !independent(origins, sources)) problems.push('needs two independent origins');
  if (['alleged', 'disputed'].includes(evidence)) {
    if (!claimant) problems.push('needs a named claimant');
    if (!response) problems.push('needs the other side');
  }
  return problems;
}
