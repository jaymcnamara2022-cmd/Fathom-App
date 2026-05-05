// ─── State ───────────────────────────────────────────────────────────────────
const state = {
  cues: [],
  activeCueIndex: -1,
  searchQuery: '',
  matchIndices: [],
  matchCursor: 0,
  videoUrl: null,
  transcriptLoaded: false,
  videoLoaded: false,
  speeds: [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2],
  speedIndex: 2,
  scrubbing: false,
};

// ─── DOM Refs ─────────────────────────────────────────────────────────────────
const uploadScreen    = document.getElementById('upload-screen');
const playerScreen    = document.getElementById('player-screen');
const videoFileInput  = document.getElementById('video-file');
const transcriptInput = document.getElementById('transcript-file');
const videoCard       = document.getElementById('video-upload-card');
const transcriptCard  = document.getElementById('transcript-upload-card');
const videoLabel      = document.getElementById('video-label');
const transcriptLabel = document.getElementById('transcript-label');
const videoCheck      = document.getElementById('video-check');
const transcriptCheck = document.getElementById('transcript-check');
const loadBtn         = document.getElementById('load-btn');
const backBtn         = document.getElementById('back-btn');
const video           = document.getElementById('video');
const videoOverlay    = document.getElementById('video-overlay');
const overlayPlayBtn  = document.getElementById('overlay-play-btn');
const playPauseBtn    = document.getElementById('play-pause');
const playIcon        = document.getElementById('play-icon');
const pauseIcon       = document.getElementById('pause-icon');
const skipBackBtn     = document.getElementById('skip-back');
const skipFwdBtn      = document.getElementById('skip-fwd');
const speedBtn        = document.getElementById('speed-btn');
const progressWrap    = document.getElementById('progress-bar-wrap');
const progressFill    = document.getElementById('progress-fill');
const progressThumb   = document.getElementById('progress-thumb');
const currentTimeEl   = document.getElementById('current-time');
const totalTimeEl     = document.getElementById('total-time');
const callTitle       = document.getElementById('call-title');
const transcriptList  = document.getElementById('transcript-list');
const noTranscript    = document.getElementById('no-transcript');
const searchInput     = document.getElementById('search-input');
const searchClear     = document.getElementById('search-clear');
const searchNav       = document.getElementById('search-nav');
const matchCount      = document.getElementById('match-count');
const prevMatchBtn    = document.getElementById('prev-match');
const nextMatchBtn    = document.getElementById('next-match');

// ─── Upload Screen ────────────────────────────────────────────────────────────
videoFileInput.addEventListener('change', () => {
  const file = videoFileInput.files[0];
  if (!file) return;
  if (state.videoUrl) URL.revokeObjectURL(state.videoUrl);
  state.videoUrl = URL.createObjectURL(file);
  state.videoLoaded = true;
  videoLabel.textContent = truncateFilename(file.name, 22);
  videoCard.classList.add('loaded');
  callTitle.textContent = file.name.replace(/\.[^.]+$/, '');
  updateLoadBtn();
});

transcriptInput.addEventListener('change', () => {
  const file = transcriptInput.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const text = e.target.result;
    state.cues = parseTranscript(text, file.name);
    state.transcriptLoaded = state.cues.length > 0;
    if (state.transcriptLoaded) {
      transcriptLabel.textContent = truncateFilename(file.name, 22);
      transcriptCard.classList.add('loaded');
    } else {
      transcriptLabel.textContent = 'Could not parse transcript';
    }
    updateLoadBtn();
  };
  reader.readAsText(file);
});

function updateLoadBtn() {
  loadBtn.disabled = !state.videoLoaded;
}

loadBtn.addEventListener('click', openPlayer);

// ─── Player Open / Close ──────────────────────────────────────────────────────
function openPlayer() {
  video.src = state.videoUrl;

  uploadScreen.classList.remove('active');
  uploadScreen.classList.add('slide-out');
  playerScreen.classList.add('active');
  setTimeout(() => uploadScreen.classList.remove('slide-out'), 300);

  renderTranscript();
}

backBtn.addEventListener('click', () => {
  video.pause();
  playerScreen.classList.remove('active');
  uploadScreen.classList.add('active');
});

// ─── Transcript Parsers ───────────────────────────────────────────────────────
function parseTranscript(text, filename) {
  const ext = filename.split('.').pop().toLowerCase();
  if (ext === 'json') return parseJSON(text);
  if (ext === 'srt')  return parseSRT(text);
  if (ext === 'vtt')  return parseVTT(text);
  // auto-detect
  if (text.trimStart().startsWith('WEBVTT')) return parseVTT(text);
  if (/^\d+\r?\n\d{2}:\d{2}/.test(text.trimStart()))  return parseSRT(text);
  if (text.trimStart().startsWith('[') || text.trimStart().startsWith('{')) return parseJSON(text);
  return parseSRT(text); // fallback
}

function parseVTT(text) {
  const cues = [];
  const lines = text.split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    const tsMatch = line.match(/(\d{1,2}:)?(\d{2}):(\d{2})[.,](\d{3})\s+-->\s+(\d{1,2}:)?(\d{2}):(\d{2})[.,](\d{3})/);
    if (tsMatch) {
      const start = parseVTTTime(line.split('-->')[0].trim());
      const end   = parseVTTTime(line.split('-->')[1].trim());
      i++;
      const textLines = [];
      while (i < lines.length && lines[i].trim() !== '') {
        textLines.push(lines[i].trim());
        i++;
      }
      const raw = textLines.join('\n');
      const { speaker, text: body } = extractSpeaker(raw);
      if (body) cues.push({ start, end, text: body, speaker });
    } else {
      i++;
    }
  }
  return cues;
}

function parseVTTTime(s) {
  const parts = s.trim().split(':');
  let h = 0, m = 0, sec = 0;
  if (parts.length === 3) { h = +parts[0]; m = +parts[1]; sec = parseFloat(parts[2].replace(',','.')); }
  else { m = +parts[0]; sec = parseFloat(parts[1].replace(',','.')); }
  return h * 3600 + m * 60 + sec;
}

function parseSRT(text) {
  const cues = [];
  const blocks = text.trim().split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;
    const tsLine = lines.find(l => l.includes('-->'));
    if (!tsLine) continue;
    const [startStr, endStr] = tsLine.split('-->');
    const start = parseSRTTime(startStr.trim());
    const end   = parseSRTTime(endStr.trim());
    const textStart = lines.indexOf(tsLine) + 1;
    const raw = lines.slice(textStart).join('\n');
    const { speaker, text: body } = extractSpeaker(raw);
    if (body) cues.push({ start, end, text: body, speaker });
  }
  return cues;
}

function parseSRTTime(s) {
  const [hms, ms] = s.split(/[,.]/) ;
  const [h, m, sec] = hms.split(':').map(Number);
  return h * 3600 + m * 60 + sec + Number(ms || 0) / 1000;
}

function parseJSON(text) {
  let data;
  try { data = JSON.parse(text); } catch { return []; }

  // Array of cue objects
  if (Array.isArray(data)) {
    return data.map(item => {
      const start = toSeconds(item.start ?? item.startTime ?? item.time ?? 0);
      const end   = toSeconds(item.end   ?? item.endTime   ?? (start + 5));
      const body  = item.text ?? item.content ?? item.transcript ?? item.sentence ?? '';
      const speaker = item.speaker ?? item.speakerName ?? item.name ?? '';
      return { start, end, text: body.trim(), speaker: speaker.trim() };
    }).filter(c => c.text);
  }

  // Fathom-style: { transcript: [...] }
  const arr = data.transcript ?? data.cues ?? data.segments ?? data.utterances ?? [];
  if (Array.isArray(arr)) return parseJSON(JSON.stringify(arr));
  return [];
}

function toSeconds(val) {
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    if (val.includes(':')) return parseVTTTime(val);
    return parseFloat(val);
  }
  return 0;
}

function extractSpeaker(raw) {
  // Patterns: "Speaker Name: text" or "<v Speaker>text</v>"
  const vMatch = raw.match(/^<v ([^>]+)>([\s\S]*)/);
  if (vMatch) return { speaker: vMatch[1].trim(), text: vMatch[2].replace(/<[^>]+>/g, '').trim() };
  const colonMatch = raw.match(/^([A-Z][^:]{1,30}):\s+([\s\S]+)/);
  if (colonMatch) return { speaker: colonMatch[1].trim(), text: colonMatch[2].trim() };
  return { speaker: '', text: raw.replace(/<[^>]+>/g, '').trim() };
}

// ─── Render Transcript ────────────────────────────────────────────────────────
function renderTranscript() {
  transcriptList.innerHTML = '';

  if (!state.cues.length) {
    transcriptList.appendChild(noTranscript);
    return;
  }

  const frag = document.createDocumentFragment();
  state.cues.forEach((cue, i) => {
    const el = document.createElement('div');
    el.className = 'cue';
    el.dataset.index = i;

    const timeEl = document.createElement('div');
    timeEl.className = 'cue-time';
    timeEl.textContent = formatTime(cue.start);

    const bodyEl = document.createElement('div');
    bodyEl.className = 'cue-text';

    if (cue.speaker) {
      const sp = document.createElement('span');
      sp.className = 'speaker';
      sp.textContent = cue.speaker;
      bodyEl.appendChild(sp);
    }

    const textNode = document.createElement('span');
    textNode.className = 'cue-body';
    textNode.textContent = cue.text;
    bodyEl.appendChild(textNode);

    el.appendChild(timeEl);
    el.appendChild(bodyEl);
    el.addEventListener('click', () => {
      video.currentTime = cue.start;
      if (video.paused) video.play();
    });

    frag.appendChild(el);
  });

  transcriptList.appendChild(frag);
}

// ─── Video Events ─────────────────────────────────────────────────────────────
video.addEventListener('loadedmetadata', () => {
  totalTimeEl.textContent = formatTime(video.duration);
  updateProgress();
});

video.addEventListener('timeupdate', () => {
  if (!state.scrubbing) updateProgress();
  syncActiveCue();
});

video.addEventListener('play', () => {
  playIcon.style.display = 'none';
  pauseIcon.style.display = '';
  videoOverlay.classList.remove('show');
});

video.addEventListener('pause', () => {
  playIcon.style.display = '';
  pauseIcon.style.display = 'none';
  showOverlayBriefly();
});

video.addEventListener('ended', () => {
  playIcon.style.display = '';
  pauseIcon.style.display = 'none';
});

// Tap video to play/pause
video.addEventListener('click', togglePlay);
overlayPlayBtn.addEventListener('click', (e) => { e.stopPropagation(); togglePlay(); });

let overlayTimer;
function showOverlayBriefly() {
  videoOverlay.classList.add('show');
  clearTimeout(overlayTimer);
  overlayTimer = setTimeout(() => {
    if (!video.paused) videoOverlay.classList.remove('show');
  }, 2000);
}

function togglePlay() {
  if (video.paused) video.play();
  else video.pause();
}

// ─── Controls ─────────────────────────────────────────────────────────────────
playPauseBtn.addEventListener('click', togglePlay);
skipBackBtn.addEventListener('click', () => { video.currentTime = Math.max(0, video.currentTime - 10); });
skipFwdBtn.addEventListener('click', () => { video.currentTime = Math.min(video.duration, video.currentTime + 10); });

speedBtn.addEventListener('click', () => {
  state.speedIndex = (state.speedIndex + 1) % state.speeds.length;
  const s = state.speeds[state.speedIndex];
  video.playbackRate = s;
  speedBtn.textContent = s === 1 ? '1×' : s + '×';
});

// ─── Progress Bar ─────────────────────────────────────────────────────────────
function updateProgress() {
  if (!video.duration) return;
  const pct = (video.currentTime / video.duration) * 100;
  progressFill.style.width = pct + '%';
  progressThumb.style.left = pct + '%';
  currentTimeEl.textContent = formatTime(video.currentTime);
}

function scrubToEvent(e) {
  const rect = progressWrap.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  video.currentTime = pct * video.duration;
  updateProgress();
}

progressWrap.addEventListener('mousedown', (e) => { state.scrubbing = true; scrubToEvent(e); });
progressWrap.addEventListener('touchstart', (e) => { state.scrubbing = true; scrubToEvent(e); }, { passive: true });
document.addEventListener('mousemove', (e) => { if (state.scrubbing) scrubToEvent(e); });
document.addEventListener('touchmove', (e) => { if (state.scrubbing) scrubToEvent(e); }, { passive: true });
document.addEventListener('mouseup', () => { state.scrubbing = false; });
document.addEventListener('touchend', () => { state.scrubbing = false; });

// ─── Transcript Sync ──────────────────────────────────────────────────────────
function syncActiveCue() {
  if (!state.cues.length) return;
  const t = video.currentTime;
  let found = -1;

  // Fast path: check if current cue is still active
  if (state.activeCueIndex >= 0) {
    const cur = state.cues[state.activeCueIndex];
    if (t >= cur.start && t <= cur.end) return;
  }

  // Binary search for the active cue
  let lo = 0, hi = state.cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = state.cues[mid];
    if (t < c.start) { hi = mid - 1; }
    else if (t > c.end) { lo = mid + 1; }
    else { found = mid; break; }
  }

  // If not in any cue, find the last cue that started before t
  if (found === -1) {
    for (let i = state.cues.length - 1; i >= 0; i--) {
      if (state.cues[i].start <= t) { found = i; break; }
    }
  }

  if (found === state.activeCueIndex) return;
  setActiveCue(found);
}

function setActiveCue(index) {
  const prev = state.activeCueIndex;
  state.activeCueIndex = index;

  if (prev >= 0) {
    const el = transcriptList.querySelector(`[data-index="${prev}"]`);
    if (el) el.classList.remove('active');
  }
  if (index >= 0) {
    const el = transcriptList.querySelector(`[data-index="${index}"]`);
    if (el) {
      el.classList.add('active');
      scrollCueIntoView(el);
    }
  }
}

function scrollCueIntoView(el) {
  const list = transcriptList;
  const elTop = el.offsetTop;
  const elBottom = elTop + el.offsetHeight;
  const viewTop = list.scrollTop;
  const viewBottom = viewTop + list.clientHeight;
  const margin = 80;

  if (elTop < viewTop + margin) {
    list.scrollTo({ top: elTop - margin, behavior: 'smooth' });
  } else if (elBottom > viewBottom - margin) {
    list.scrollTo({ top: elBottom - list.clientHeight + margin, behavior: 'smooth' });
  }
}

// ─── Search ───────────────────────────────────────────────────────────────────
searchInput.addEventListener('input', () => {
  state.searchQuery = searchInput.value.trim();
  searchClear.style.display = state.searchQuery ? '' : 'none';
  runSearch();
});

searchClear.addEventListener('click', () => {
  searchInput.value = '';
  state.searchQuery = '';
  searchClear.style.display = 'none';
  runSearch();
  searchInput.focus();
});

prevMatchBtn.addEventListener('click', () => {
  if (!state.matchIndices.length) return;
  state.matchCursor = (state.matchCursor - 1 + state.matchIndices.length) % state.matchIndices.length;
  jumpToMatch();
});

nextMatchBtn.addEventListener('click', () => {
  if (!state.matchIndices.length) return;
  state.matchCursor = (state.matchCursor + 1) % state.matchIndices.length;
  jumpToMatch();
});

function runSearch() {
  const q = state.searchQuery.toLowerCase();
  state.matchIndices = [];

  // Clear all highlights
  transcriptList.querySelectorAll('.cue').forEach(el => {
    el.classList.remove('search-match');
    const body = el.querySelector('.cue-body');
    if (body) body.innerHTML = escapeHTML(state.cues[+el.dataset.index]?.text ?? '');
  });

  if (!q) {
    searchNav.style.display = 'none';
    return;
  }

  state.cues.forEach((cue, i) => {
    if (cue.text.toLowerCase().includes(q)) {
      state.matchIndices.push(i);
    }
  });

  // Highlight matches in DOM
  state.matchIndices.forEach(i => {
    const el = transcriptList.querySelector(`[data-index="${i}"]`);
    if (!el) return;
    el.classList.add('search-match');
    const body = el.querySelector('.cue-body');
    if (body) body.innerHTML = highlightText(state.cues[i].text, q);
  });

  if (state.matchIndices.length) {
    state.matchCursor = 0;
    searchNav.style.display = 'flex';
    matchCount.textContent = `1/${state.matchIndices.length}`;
    jumpToMatch(false);
  } else {
    searchNav.style.display = 'none';
    matchCount.textContent = '0';
  }
}

function jumpToMatch(seekVideo = true) {
  if (!state.matchIndices.length) return;
  const idx = state.matchIndices[state.matchCursor];
  matchCount.textContent = `${state.matchCursor + 1}/${state.matchIndices.length}`;

  const el = transcriptList.querySelector(`[data-index="${idx}"]`);
  if (el) {
    transcriptList.scrollTo({ top: el.offsetTop - 80, behavior: 'smooth' });
  }

  if (seekVideo) {
    video.currentTime = state.cues[idx].start;
    if (video.paused) video.play();
  }
}

function highlightText(text, query) {
  const escaped = escapeHTML(text);
  const escapedQuery = escapeRegex(query);
  return escaped.replace(new RegExp(`(${escapedQuery})`, 'gi'), '<mark>$1</mark>');
}

function escapeHTML(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatTime(s) {
  if (isNaN(s)) return '0:00';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  if (h > 0) return `${h}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
  return `${m}:${String(sec).padStart(2,'0')}`;
}

function truncateFilename(name, max) {
  if (name.length <= max) return name;
  const ext = name.lastIndexOf('.') > 0 ? name.slice(name.lastIndexOf('.')) : '';
  return name.slice(0, max - ext.length - 1) + '…' + ext;
}

// ─── PWA Service Worker ───────────────────────────────────────────────────────
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
