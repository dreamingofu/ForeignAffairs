// The form of a saved briefing, for the server that stores it and the page that shows it. docs/archive.md describes the fields.

/** Raise it when a field changes its meaning. Editions of another format are not read. */
export const FORMAT = 1;

const isText = (value) => typeof value === 'string';
const isTime = (value) => typeof value === 'number' && Number.isFinite(new Date(value).getTime()); // The page prints times as dates.
const isCount = (value) => Number.isInteger(value) && value >= 0;
const orNull = (test) => (value) => value === null || test(value);
const listOf = (test) => (value) => Array.isArray(value) && value.every(test);

const isPage = (value) => isText(value?.title) && isText(value.link);
const isReport = (value) => isPage(value) && isText(value.id) && isText(value.source) && isTime(value.publishedAt) && (value.author === undefined || isText(value.author));
const isChange = (value) => isText(value?.report) && isText(value.source) && isPage(value.from) && isPage(value.to) && isText(value.to.id);
const isPoint = (value) => ['text', 'watch', 'from', 'word'].every((key) => isText(value?.[key]));
const isAccount = (value) => isText(value?.title) && isText(value.source) && orNull(isText)(value.link) && orNull(isTime)(value.at)
  && typeof value.official === 'boolean' && typeof value.repeated === 'boolean' && listOf(isText)(value.flags);
const isEvidence = (value) => isText(value?.label) && isText(value.summary) && typeof value.repeated === 'boolean' && listOf(isText)(value.warnings) && listOf(isAccount)(value.items);

export const isStory = (value) => isReport(value) && listOf(isReport)(value.coverage) && value.coverage.length > 0 && listOf(isText)(value.aliases)
  && isText(value.lane) && isTime(value.at) && typeof value.estimated === 'boolean' && orNull(isText)(value.place) && orNull(isText)(value.reason)
  && orNull(isPoint)(value.point) && orNull(isEvidence)(value.evidence);

/** Counts are null when no report was held, which is not zero. */
export const isEdition = (value) => value?.format === FORMAT && isText(value.date) && /^\d{4}-\d{2}-\d{2}$/.test(value.date) && isTime(Date.parse(value.date))
  && isTime(value.capturedAt) && [value.total, value.publishers, value.official].every(orNull(isCount)) && typeof value.partial === 'boolean' && orNull(isText)(value.gap)
  && listOf((source) => isText(source?.id) && orNull(isTime)(source.fetchedAt))(value.sources) && Array.isArray(value.stories);

/** A later version. The edition itself is version 1. */
export const isVersion = (value) => Number.isInteger(value?.version) && value.version > 1 && isTime(value.seenAt) && listOf(isChange)(value.changes);
