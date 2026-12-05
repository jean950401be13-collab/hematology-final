import { ROOT_FOLDER_ID } from './google-config.js';
import { FILE_KINDS, chapterFilename, parseSubjectFilename, requireSubject } from './subjects.js';

export const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';

export function isAllowedParent(parent) { return parent === ROOT_FOLDER_ID; }
export function chapterWriteTarget(chapterId, kind, subjectId = 'hematology', parentId) {
 const subject = requireSubject(subjectId);
 const name = chapterFilename(chapterId, kind, subject.id);
 const { mimeType } = FILE_KINDS[kind];
 if (!subject.driveSubfolder) return { parent:ROOT_FOLDER_ID, name, mimeType };
 return { parent:parentId ?? null, subfolder:subject.driveSubfolder, subject:subject.id, name, mimeType };
}
export function progressWriteTarget() { return { parent:ROOT_FOLDER_ID, name:'progress.json', mimeType:'application/json' }; }
export function chapterFileInfo(name, subjectId = 'hematology') {
 const info = parseSubjectFilename(name, subjectId);
 return info ? { chapter:info.chapter, kind:info.kind } : null;
}
export function isAllowedFilename(parent, name, subjectId = 'hematology', allowedSubfolderId = null) {
 const subject = requireSubject(subjectId);
 if (!subject.driveSubfolder) return isAllowedParent(parent) && (name === 'progress.json' || chapterFileInfo(name, subject.id) !== null);
 return typeof parent === 'string' && parent.length > 0 && parent === allowedSubfolderId && chapterFileInfo(name, subject.id) !== null;
}
