import assert from 'node:assert/strict';
import { planAudioUploads, AUDIO_UPLOAD_CHAPTERS } from '../js/audio-upload.js';

const f = (name, size = 10) => ({ name, size });
const ok = planAudioUploads(['10','11','12','13','14'].map(n => f(`L${n}_語音.mp3`)));
assert.deepEqual(ok.map(p => p.chapter), ['10','11','12','13','14']);
assert.ok(ok.every(p => !p.error));
for (const name of ['L15_語音.mp3', 'L10_測驗.json', 'L10_學習卡.json', 'L10_摘要.md', 'progress.json', 'l10_語音.mp3', 'L10_語音.MP3', 'L10_語音.mp3.mp3', 'x/L10_語音.mp3', 'L9_語音.mp3'])
 assert.ok(planAudioUploads([f(name)])[0].error, name);
assert.ok(planAudioUploads([f('L10_語音.mp3', 0)])[0].error);
const dup = planAudioUploads([f('L10_語音.mp3'), f('L10_語音.mp3')]);
assert.equal(dup[0].chapter, '10'); assert.ok(dup[1].error);
assert.deepEqual(Object.keys(AUDIO_UPLOAD_CHAPTERS), ['10','11','12','13','14']);
console.log('audio-upload tests passed');
