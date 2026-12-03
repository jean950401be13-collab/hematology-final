import { CHAPTER_IDS, ROOT_FOLDER_ID } from './google-config.js';

const kinds = Object.freeze({
 quiz: ['測驗.json', 'application/json'], cards: ['學習卡.json', 'application/json'],
 summary: ['摘要.md', 'text/markdown'], audio: ['語音.mp3', 'audio/mpeg']
});
export function isAllowedParent(parent) { return parent === ROOT_FOLDER_ID; }
export function chapterWriteTarget(chapterId, kind) {
 if (!CHAPTER_IDS.includes(chapterId) || typeof kind !== 'string' || !Object.hasOwn(kinds, kind)) throw new Error('Invalid chapter or file kind');
 const [suffix, mimeType] = kinds[kind];
 return { parent:ROOT_FOLDER_ID, name:`L${chapterId}_${suffix}`, mimeType };
}
export function progressWriteTarget() { return { parent:ROOT_FOLDER_ID, name:'progress.json', mimeType:'application/json' }; }
export function chapterFileInfo(name) {
 for (const chapter of CHAPTER_IDS) for (const kind of Object.keys(kinds)) {
  if (chapterWriteTarget(chapter, kind).name === name) return { chapter, kind };
 }
 return null;
}
export function isAllowedFilename(parent, name) {
 return isAllowedParent(parent) && (name === 'progress.json' || chapterFileInfo(name) !== null);
}
