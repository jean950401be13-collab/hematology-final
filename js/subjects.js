import { CHAPTER_IDS } from './google-config.js';

export const FILE_KINDS = Object.freeze({
  quiz: Object.freeze({ suffix: '測驗.json', mimeType: 'application/json' }),
  cards: Object.freeze({ suffix: '學習卡.json', mimeType: 'application/json' }),
  summary: Object.freeze({ suffix: '摘要.md', mimeType: 'text/markdown' }),
  audio: Object.freeze({ suffix: '語音.mp3', mimeType: 'audio/mpeg' })
});

export const PATHOLOGY_CHAPTERS = Object.freeze([
  Object.freeze({ id: '1106', title: '骨骼肌肉系統 Musculoskeletal' }),
  Object.freeze({ id: '1113', title: '肝膽胰 Liver/Biliary/Pancreas' }),
  Object.freeze({ id: '1120', title: '神經系統 Nervous' }),
  Object.freeze({ id: '1127', title: '女性生殖與乳房 Female/Breast' }),
  Object.freeze({ id: '1204', title: '腎臟 Kidney' }),
  Object.freeze({ id: '1204M', title: '男性下泌尿道 Male LUT' }),
  Object.freeze({ id: '1211', title: '造血與淋巴 Hematopoietic/Lymphoid' }),
  Object.freeze({ id: 'Endocrine', title: '內分泌' })
]);

export const PATHOLOGY_CHAPTER_IDS = Object.freeze(PATHOLOGY_CHAPTERS.map(c => c.id));
export const HEMATOLOGY_UPLOAD_CHAPTER_IDS = Object.freeze(['10', '11', '12', '13', '14']);

export const SUBJECTS = Object.freeze({
  hematology: Object.freeze({
    id: 'hematology',
    name: '血液學',
    title: '血液學期末考',
    brandEn: 'HEMATOLOGY REVIEW',
    topLabel: '12/21 期末複習',
    subtitle: '12/21 堂次 10–15',
    footerName: '✳　血液學期末考刷題網',
    routePrefix: '',
    homeHref: '#/hematology',
    features: Object.freeze(['quiz', 'audio', 'cards', 'handout']),
    storagePrefix: 'hematology-final:',
    driveSubfolder: null,
    filePrefix: 'L',
    chapterIds: Object.freeze([...CHAPTER_IDS]),
    uploadChapterIds: HEMATOLOGY_UPLOAD_CHAPTER_IDS,
    chapters: null
  }),
  pathology: Object.freeze({
    id: 'pathology',
    name: '病理學',
    title: '病理學期末考',
    brandEn: 'PATHOLOGY REVIEW',
    topLabel: '12/18 期末複習',
    subtitle: '12/18 期末複習',
    footerName: '✳　病理學期末考刷題網',
    routePrefix: 'pathology',
    homeHref: '#/pathology',
    features: Object.freeze(['quiz', 'audio', 'cards']),
    storagePrefix: 'pathology:',
    driveSubfolder: '病理學',
    filePrefix: '',
    chapterIds: PATHOLOGY_CHAPTER_IDS,
    uploadChapterIds: PATHOLOGY_CHAPTER_IDS,
    chapters: PATHOLOGY_CHAPTERS
  })
});

export const SUBJECT_IDS = Object.freeze(Object.keys(SUBJECTS));

export function getSubject(subjectId) {
  return typeof subjectId === 'string' && Object.hasOwn(SUBJECTS, subjectId) ? SUBJECTS[subjectId] : null;
}

export function requireSubject(subjectId = 'hematology') {
  const subject = getSubject(subjectId);
  if (!subject) throw new Error(`Unknown subject: ${subjectId}`);
  return subject;
}

export function chapterFilename(chapterId, kind, subjectId = 'hematology') {
  const subject = requireSubject(subjectId);
  if (typeof chapterId !== 'string' || !subject.chapterIds.includes(chapterId) || typeof kind !== 'string' || !Object.hasOwn(FILE_KINDS, kind)) {
    throw new Error('Invalid chapter or file kind');
  }
  return `${subject.filePrefix}${chapterId}_${FILE_KINDS[kind].suffix}`;
}

export function uploadFilenamesFor(subjectId, kind) {
  const subject = requireSubject(subjectId);
  if (typeof kind !== 'string' || !Object.hasOwn(FILE_KINDS, kind)) throw new Error('Invalid file kind');
  return Object.freeze(Object.fromEntries(subject.uploadChapterIds.map(id => [id, chapterFilename(id, kind, subject.id)])));
}

export function parseSubjectFilename(name, subjectId = 'hematology', allowedKinds = null, { uploadOnly = false } = {}) {
  const subject = getSubject(subjectId);
  if (!subject || typeof name !== 'string') return null;
  const normalized = name.normalize('NFC');
  const ids = uploadOnly ? subject.uploadChapterIds : subject.chapterIds;
  const kinds = allowedKinds ? allowedKinds.filter(k => Object.hasOwn(FILE_KINDS, k)) : Object.keys(FILE_KINDS);
  for (const chapter of ids) {
    for (const kind of kinds) {
      if (`${subject.filePrefix}${chapter}_${FILE_KINDS[kind].suffix}` === normalized) {
        return { subject: subject.id, chapter, kind, name: normalized };
      }
    }
  }
  return null;
}

export function isValidSubjectFilename(name, subjectId = 'hematology', allowedKinds = null, options = {}) {
  return parseSubjectFilename(name, subjectId, allowedKinds, options) !== null;
}

export function subjectRoute(subjectId, ...segments) {
  const subject = requireSubject(subjectId);
  const parts = [];
  if (subject.routePrefix) parts.push(subject.routePrefix);
  for (const seg of segments) {
    if (seg !== undefined && seg !== null && seg !== '') parts.push(encodeURIComponent(String(seg)));
  }
  return `#/${parts.join('/')}`;
}

export function formatChapterLabel(chapter, subjectId = 'hematology') {
  if (chapter.id === 'demo') return chapter.title || '';
  if (subjectId === 'pathology') return `${chapter.id} ${chapter.title || ''}`.trim();
  return `堂次 ${chapter.id} ${chapter.title || ''}`.trim();
}
