import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const paperDirectory = fileURLToPath(new URL('../../data/papers/', import.meta.url));

export function readPaperSources(directory = paperDirectory) {
  const paths = [];
  function visit(path) {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) visit(child);
      else if (entry.isFile() && entry.name.endsWith('.json')) paths.push(child);
    }
  }
  visit(directory);
  if (!paths.length) throw new Error('No paper JSON files found in data/papers');

  const identifiers = { paper: new Map(), section: new Map(), question: new Map() };
  return paths.sort().map(path => {
    const file = relative(directory, path);
    const paper = JSON.parse(readFileSync(path, 'utf8'));
    const records = [
      ['paper', paper.id],
      ...(paper.sections ?? []).flatMap(section => [
        ['section', section.id],
        ...(section.questions ?? []).map(question => ['question', question.id]),
      ]),
    ];
    for (const [kind, id] of records) {
      const previous = identifiers[kind].get(id);
      if (previous) throw new Error(`Duplicate ${kind} ID ${id} in ${previous} and ${file}`);
      identifiers[kind].set(id, file);
    }
    return { file, paper };
  });
}

export function splitStudyParagraph(paragraph) {
  const text = paragraph.trim();
  const protectedPeriods = [];
  const boundary = /([.!?](?:["”])?)(\s+)(?=[A-Z\[]|["“]+[A-Za-z])/gu;

  // Titles and initials contain periods that look exactly like sentence endings
  // when the following name starts with a capital letter. Protect those periods
  // while applying the normal sentence boundary rule.
  for (const match of text.matchAll(boundary)) {
    const punctuation = match[1];
    const periodIndex = match.index + punctuation.lastIndexOf('.');
    if (punctuation.includes('.') && isNameAbbreviation(text, periodIndex)) {
      protectedPeriods.push(periodIndex);
    }
  }

  if (!protectedPeriods.length) {
    return text.split(/(?<=[.!?])\s+(?=[A-Z\[]|["“]+[A-Za-z])|(?<=[.!?]["”])\s+(?=[A-Z\[]|["“]+[A-Za-z])/u);
  }

  let protectedText = '';
  let cursor = 0;
  for (const periodIndex of protectedPeriods) {
    protectedText += text.slice(cursor, periodIndex) + '\uE000';
    cursor = periodIndex + 1;
  }
  protectedText += text.slice(cursor);
  return protectedText
    .split(/(?<=[.!?])\s+(?=[A-Z\[]|["“]+[A-Za-z])|(?<=[.!?]["”])\s+(?=[A-Z\[]|["“]+[A-Za-z])/u)
    .map(sentence => sentence.replaceAll('\uE000', '.'));
}

// The original sentence IDs used the pre-abbreviation split positions. Keep
// those positions for merged sentences so existing sentence IDs remain valid.
export function studySentenceRecords(paragraph) {
  const sentences = splitStudyParagraph(paragraph);
  const legacySentences = splitStudyParagraphLegacy(paragraph);
  const records = [];
  let legacyIndex = 0;

  for (const [sentenceIndex, source] of sentences.entries()) {
    const expected = normalizeSentenceText(source);
    let matchedIndex = -1;
    let combined = '';
    for (let candidate = legacyIndex; candidate < legacySentences.length; candidate += 1) {
      combined = combined ? `${combined} ${legacySentences[candidate]}` : legacySentences[candidate];
      if (normalizeSentenceText(combined) === expected) {
        matchedIndex = candidate;
        break;
      }
    }

    const idSentenceIndex = matchedIndex >= legacyIndex ? legacyIndex : sentenceIndex;
    records.push({ source, sentenceIndex, idSentenceIndex });
    if (matchedIndex >= legacyIndex) legacyIndex = matchedIndex + 1;
  }

  return records;
}

function splitStudyParagraphLegacy(paragraph) {
  return paragraph.trim().split(/(?<=[.!?])\s+(?=[A-Z\[]|["“]+[A-Za-z])|(?<=[.!?]["”])\s+(?=[A-Z\[]|["“]+[A-Za-z])/u);
}

function normalizeSentenceText(text) {
  return text.replace(/\s+/gu, ' ').trim();
}

const nameTitles = new Set(['Dr', 'Mr', 'Mrs', 'Ms', 'Prof', 'Rev', 'Gen', 'Lt', 'Col', 'Capt', 'Sgt', 'St']);
const sentenceStarters = new Set(['A', 'An', 'And', 'As', 'At', 'But', 'By', 'For', 'From', 'He', 'Her', 'Here', 'His', 'How', 'I', 'If', 'In', 'It', 'Its', 'Meanwhile', 'More', 'Most', 'My', 'No', 'Not', 'Now', 'Of', 'On', 'One', 'Or', 'Our', 'She', 'So', 'Some', 'Such', 'That', 'The', 'Their', 'Then', 'There', 'These', 'They', 'This', 'Those', 'Though', 'To', 'Under', 'We', 'What', 'When', 'Where', 'Which', 'While', 'Who', 'Why', 'With', 'You']);

function isNameAbbreviation(text, periodIndex) {
  const beforePeriod = text.slice(0, periodIndex);
  const match = beforePeriod.match(/(?:^|\s)([A-Za-z]+(?:\.[A-Za-z]+)*)$/u);
  if (!match) return false;

  const token = match[1];
  if (nameTitles.has(token)) return true;
  if (!/^[A-Za-z](?:\.[A-Za-z])+$/u.test(token) && !/^[A-Z]$/u.test(token)) return false;
  const nextWord = text.slice(periodIndex + 1).match(/^\s+([A-Za-z]+)/u)?.[1];
  return Boolean(nextWord && !sentenceStarters.has(nextWord));
}

export function studyHeadline(section, sectionIndex) {
  if (section.kind !== 'matching' || !section.study_paragraphs?.length) return null;
  const source = section.title.split('·').slice(1).join('·').trim();
  if (!source || /^Directions:/i.test(source) || section.study_paragraphs[0].trim() === source) return null;
  return { id: section.id + '-title', sectionId: section.id, source,
    paragraphIndex: sectionIndex * 100 - 1, sentenceIndex: 0 };
}
