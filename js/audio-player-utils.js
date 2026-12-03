export function formatTime(value) {
 const seconds = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
 const hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60), remainder = String(seconds % 60).padStart(2, '0');
 return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
}

export function audioNeighbors(chapters, id) {
 const available = chapters.filter(chapter => chapter.hasAudio);
 const index = available.findIndex(chapter => chapter.id === id);
 return { previous: index > 0 ? available[index - 1] : null, next: index >= 0 ? available[index + 1] || null : null };
}
