import assert from 'node:assert/strict';
import { formatTime, audioNeighbors } from '../js/audio-player-utils.js';

assert.equal(formatTime(NaN), '0:00');
assert.equal(formatTime(36.9), '0:36');
assert.equal(formatTime(215), '3:35');
assert.equal(formatTime(3605), '1:00:05');
const chapters = [{ id: '10', hasAudio: true }, { id: '11', hasAudio: false }, { id: '12', hasAudio: true }, { id: '15', hasAudio: false }];
assert.deepEqual(audioNeighbors(chapters, '10'), { previous: null, next: chapters[2] });
assert.deepEqual(audioNeighbors(chapters, '12'), { previous: chapters[0], next: null });
assert.deepEqual(audioNeighbors(chapters, '15'), { previous: null, next: null });
assert.deepEqual(audioNeighbors([], 'demo'), { previous: null, next: null });
console.log('audio-player tests passed');
