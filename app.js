
const state = {
  page: 'home',
  vocabLevel: 1,
  vocabMode: 'flashcard',
  vocabIndex: 0,
  vocabSearch: '',
  reflexLevel: 1,
  reflexMode: 'quick',
  reflexIndex: 0,
  reflexFeedback: null,
  quickCountdown: 5,
  quickPhase: 'countdown',
  quickPaused: false,
  dialogueLevel: 1,
  dialogueTopic: 'all',
  dialogueKind: 'all',
  activeLessonId: null,
  hideMeaning: false,
  hidePinyin: false,
  sidebar: false,
  saved: {},
  known: {},
  quiz: { correct: 0, total: 0 },
  completedLessons: {},
  streak: 1,
  lastActive: null,
  minuteSession: null
};

const storeKey = 'learning-chinese-pro-state';
const root = document.getElementById('pageRoot');
const sidebar = document.getElementById('sidebar');
const backdrop = document.getElementById('backdrop');
const nowEl = document.getElementById('statusTime');
let quickTimer = null;
let quickResultTimer = null;
let reflexFeedbackTimer = null;
let toastTimer = null;
let voices = [];
let ttsUnlocked = false;
let ttsReady = false;
let ttsError = '';
let currentRemoteAudio = null;
let ttsEngineUsed = 'Chưa phát';
let mediaUnlocked = false;
let quickAudioToken = '';

function autoRestore() {
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey) || '{}');
    Object.assign(state, saved);
  } catch (e) {}
  if (!['home','vocabulary','reflex','dialogue','profile'].includes(state.page)) state.page = 'home';
  if (!['flashcard','quiz','explore','saved'].includes(state.vocabMode)) state.vocabMode = 'flashcard';
  if (!['quick','meaning','pinyin','situation','minute'].includes(state.reflexMode)) state.reflexMode = 'quick';
  if (!['all','dialogue','story'].includes(state.dialogueKind)) state.dialogueKind = 'all';
}
function persist() {
  localStorage.setItem(storeKey, JSON.stringify({
    page: state.page,
    vocabLevel: state.vocabLevel,
    vocabMode: state.vocabMode,
    vocabIndex: state.vocabIndex,
    vocabSearch: state.vocabSearch,
    reflexLevel: state.reflexLevel,
    reflexMode: state.reflexMode,
    reflexIndex: state.reflexIndex,
    quickPaused: state.quickPaused,
    dialogueLevel: state.dialogueLevel,
    dialogueTopic: state.dialogueTopic,
    dialogueKind: state.dialogueKind,
    activeLessonId: state.activeLessonId,
    hideMeaning: state.hideMeaning,
    hidePinyin: state.hidePinyin,
    saved: state.saved,
    known: state.known,
    quiz: state.quiz,
    completedLessons: state.completedLessons,
    streak: state.streak,
    lastActive: state.lastActive
  }));
}
function h(str) {
  return String(str ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
}
function updateClock() {
  const now = new Date();
  nowEl.textContent = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
function updateStreak() {
  const today = new Date().toISOString().slice(0, 10);
  if (!state.lastActive) {
    state.lastActive = today;
    state.streak = 1;
  } else if (state.lastActive !== today) {
    const last = new Date(state.lastActive + 'T00:00:00');
    const current = new Date(today + 'T00:00:00');
    const diff = Math.round((current - last) / 86400000);
    state.streak = diff === 1 ? (state.streak || 1) + 1 : 1;
    state.lastActive = today;
  }
  persist();
}
function randomize(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function sample(arr, count) {
  return randomize(arr).slice(0, count);
}
function toggleSidebar(force) {
  state.sidebar = typeof force === 'boolean' ? force : !state.sidebar;
  sidebar.classList.toggle('open', state.sidebar);
  backdrop.classList.toggle('show', state.sidebar);
}
function switchPage(page) {
  clearReflexTimers();
  state.page = page;
  if (page !== 'dialogue') state.activeLessonId = null;
  if (page !== 'reflex') {
    state.reflexFeedback = null;
    state.quickPhase = 'countdown';
    state.quickCountdown = 5;
  }
  toggleSidebar(false);
  persist();
  render();
}
function getExclusiveLevelItems(level) {
  return APP_DATA.vocabByLevel[String(level)] || [];
}
function getCumulativeLevelItems(level) {
  const out = [];
  for (let i = 1; i <= level; i += 1) out.push(...getExclusiveLevelItems(i));
  return out;
}
function vocabLevelItems() {
  const items = getExclusiveLevelItems(state.vocabLevel);
  const q = state.vocabSearch.trim().toLowerCase();
  if (!q) return items;
  return items.filter(item =>
    item.hanzi.includes(q) || item.pinyin.toLowerCase().includes(q) || item.meaning.toLowerCase().includes(q)
  );
}
function reflexPool() {
  return getCumulativeLevelItems(state.reflexLevel);
}
function getKnownCount() { return Object.keys(state.known || {}).length; }
function getSavedCount() { return Object.keys(state.saved || {}).length; }
function getCompletedCount() { return Object.keys(state.completedLessons || {}).length; }
function getTotalCount() {
  return Object.values(APP_DATA.vocabByLevel).reduce((sum, arr) => sum + arr.length, 0);
}
function markKnown(item) {
  state.known[item.id] = true;
  persist();
  render();
}
function toggleSave(item) {
  if (state.saved[item.id]) delete state.saved[item.id];
  else state.saved[item.id] = item;
  persist();
  render();
}
function getAllItemsFlat() {
  return Object.values(APP_DATA.vocabByLevel).flat();
}
function findItemById(id) {
  return getAllItemsFlat().find(i => i.id === id);
}

function ensureToast() {
  let el = document.getElementById('appToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'appToast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  return el;
}
function showToast(msg, kind='') {
  const el = ensureToast();
  el.textContent = msg;
  el.className = `toast show ${kind}`.trim();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.className = 'toast';
  }, 1800);
}

function loadVoices() {
  if (!('speechSynthesis' in window)) return [];
  voices = window.speechSynthesis.getVoices() || [];
  ttsReady = voices.length > 0;
  return voices;
}
function preferredVoice() {
  if (!voices.length) loadVoices();
  return voices.find(v => /^zh[-_]?CN/i.test(v.lang))
    || voices.find(v => /^zh/i.test(v.lang))
    || voices.find(v => /ting-ting|sin-ji|mei-jia|mandarin|chinese/i.test(v.name))
    || null;
}
function unlockTTS() {
  if (ttsUnlocked) return;
  ttsUnlocked = true;
  if (!('speechSynthesis' in window)) return;
  try {
    loadVoices();
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
    setTimeout(loadVoices, 250);
  } catch (e) {}
}
function unlockAudioEngine() {
  unlockTTS();
  if (mediaUnlocked) return;
  try {
    const silent = new Audio('data:audio/mp3;base64,//uQxAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAACAAACcQCA' +
      'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    silent.muted = true;
    silent.playsInline = true;
    const attempt = silent.play();
    if (attempt && typeof attempt.then === 'function') {
      attempt.then(() => {
        mediaUnlocked = true;
        silent.pause();
        silent.src = '';
      }).catch(() => {});
    }
  } catch (e) {}
}
function ttsStatus() {
  if (ttsError) return ttsError;
  const voice = preferredVoice();
  if (ttsEngineUsed === 'audio-online') return 'Âm thanh online đang hoạt động';
  if (!('speechSynthesis' in window)) return 'Đang ưu tiên âm thanh online cho tiếng Trung.';
  if (!ttsUnlocked) return 'Chạm vào nút loa để kích hoạt âm thanh.';
  if (voice) return `Sẵn sàng · ${voice.name}`;
  if (ttsReady) return 'Sẵn sàng · dùng giọng mặc định của trình duyệt';
  return 'Ưu tiên âm thanh online, nếu không được sẽ dùng giọng máy.';
}
function remoteTtsUrls(text) {
  const q = encodeURIComponent(text);
  return [
    `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=zh-CN&q=${q}`,
    `https://dict.youdao.com/dictvoice?type=1&audio=${q}`
  ];
}
function stopCurrentRemoteAudio() {
  if (!currentRemoteAudio) return;
  try {
    currentRemoteAudio.pause();
    currentRemoteAudio.src = '';
  } catch (e) {}
  currentRemoteAudio = null;
}
function playRemoteTTS(text, index = 0) {
  const urls = remoteTtsUrls(text);
  return new Promise((resolve, reject) => {
    if (index >= urls.length) {
      reject(new Error('remote tts failed'));
      return;
    }
    stopCurrentRemoteAudio();
    const audio = new Audio(urls[index]);
    currentRemoteAudio = audio;
    audio.preload = 'auto';
    audio.playsInline = true;
    let started = false;
    const fail = () => {
      playRemoteTTS(text, index + 1).then(resolve).catch(reject);
    };
    const startPlayback = () => {
      if (started) return;
      started = true;
      const p = audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          mediaUnlocked = true;
          ttsEngineUsed = 'audio-online';
          ttsError = '';
          renderProfileAudioStatus();
          resolve('online');
        }).catch(fail);
      } else {
        mediaUnlocked = true;
        ttsEngineUsed = 'audio-online';
        ttsError = '';
        renderProfileAudioStatus();
        resolve('online');
      }
    };
    audio.onerror = fail;
    audio.oncanplay = startPlayback;
    audio.onloadeddata = startPlayback;
    setTimeout(() => {
      if (!started) fail();
    }, 2500);
    audio.load();
  });
}
function speakWithBrowserTTS(text) {
  if (!('speechSynthesis' in window)) {
    ttsError = 'Thiết bị này không hỗ trợ giọng máy và âm thanh online vừa lỗi.';
    showToast(ttsError, 'warn');
    renderProfileAudioStatus();
    return;
  }
  unlockTTS();
  try {
    loadVoices();
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'zh-CN';
    utter.rate = 0.82;
    utter.pitch = 1;
    utter.volume = 1;
    const voice = preferredVoice();
    if (voice) utter.voice = voice;
    utter.onerror = () => {
      ttsError = 'Âm thanh chưa chạy được. Hãy bấm nút loa lại một lần.';
      showToast(ttsError, 'warn');
      renderProfileAudioStatus();
    };
    utter.onstart = () => {
      ttsEngineUsed = voice ? `browser:${voice.name}` : 'browser:default';
      ttsError = '';
      renderProfileAudioStatus();
    };
    window.speechSynthesis.speak(utter);
  } catch (e) {
    ttsError = 'Âm thanh chưa chạy được trên trình duyệt này.';
    showToast(ttsError, 'warn');
    renderProfileAudioStatus();
  }
}
function speak(text) {
  unlockAudioEngine();
  playRemoteTTS(text).catch(() => {
    speakWithBrowserTTS(text);
  });
}
function buildQuizChoices(items, current) {
  const others = items.filter(i => i.id !== current.id && i.meaning !== current.meaning);
  const distractors = sample(others, 3).map(i => i.meaning);
  return randomize([current.meaning, ...distractors]);
}
function buildReflexQuestion(mode, baseItem) {
  const pool = reflexPool();
  if (!baseItem) return null;
  if (mode === 'meaning') {
    const distractors = sample(pool.filter(i => i.id !== baseItem.id && i.meaning !== baseItem.meaning), 3).map(i => i.meaning);
    return {
      prompt: `Nghĩa gần nhất của ${baseItem.hanzi} là gì?`,
      answer: baseItem.meaning,
      choices: randomize([baseItem.meaning, ...distractors]),
      explain: `${baseItem.hanzi} · ${baseItem.pinyin} · ${baseItem.meaning}`
    };
  }
  if (mode === 'pinyin') {
    const distractors = sample(pool.filter(i => i.id !== baseItem.id && i.pinyin !== baseItem.pinyin), 3).map(i => i.pinyin);
    return {
      prompt: `Pinyin của ${baseItem.hanzi} là gì?`,
      answer: baseItem.pinyin,
      choices: randomize([baseItem.pinyin, ...distractors]),
      explain: `${baseItem.hanzi} đọc là ${baseItem.pinyin}`
    };
  }
  return null;
}
function currentReflexBaseItem() {
  const pool = reflexPool();
  if (!pool.length) return null;
  return pool[state.reflexIndex % pool.length];
}
function currentSituationQuestion() {
  const items = APP_DATA.specialReflexByLevel?.[String(state.reflexLevel)] || [];
  if (!items.length) return null;
  return items[state.reflexIndex % items.length];
}
function resetQuickMode() {
  state.quickCountdown = 5;
  state.quickPhase = 'countdown';
  state.quickPaused = false;
  state.reflexFeedback = null;
  quickAudioToken = '';
}
function clearReflexTimers() {
  clearTimeout(quickTimer);
  clearTimeout(quickResultTimer);
  clearTimeout(reflexFeedbackTimer);
}
function scheduleQuickFlow() {
  clearReflexTimers();
  if (state.page !== 'reflex' || state.reflexMode !== 'quick') return;
  const item = currentReflexBaseItem();
  if (!item) return;
  if (state.quickPhase === 'result') {
    const token = `${item.id}:${state.reflexIndex}`;
    if (quickAudioToken !== token) {
      quickAudioToken = token;
      if (ttsUnlocked || mediaUnlocked) setTimeout(() => speak(item.hanzi), 180);
    }
    quickResultTimer = setTimeout(() => {
      state.reflexIndex = (state.reflexIndex + 1) % Math.max(reflexPool().length, 1);
      resetQuickMode();
      persist();
      render();
    }, 5000);
    return;
  }
  quickTimer = setTimeout(() => {
    state.quickCountdown -= 1;
    if (state.quickCountdown <= 0) {
      state.quickCountdown = 0;
      state.quickPhase = 'result';
      persist();
      render();
      return;
    }
    render();
  }, 1000);
}
function startMinuteSession() {
  const pool = reflexPool();
  const bases = sample(pool, Math.min(10, pool.length));
  state.minuteSession = {
    index: 0,
    score: 0,
    items: bases.map((item, idx) => {
      const mode = idx % 2 === 0 ? 'meaning' : 'pinyin';
      return buildReflexQuestion(mode, item);
    }),
    feedback: null
  };
  persist();
  render();
}
function render() {
  document.querySelectorAll('.nav-item').forEach(node => node.classList.toggle('active', node.dataset.nav === state.page));
  if (state.page === 'home') root.innerHTML = renderHome();
  if (state.page === 'vocabulary') root.innerHTML = renderVocabulary();
  if (state.page === 'reflex') root.innerHTML = renderReflex();
  if (state.page === 'dialogue') root.innerHTML = renderDialogue();
  if (state.page === 'profile') root.innerHTML = renderProfile();
  bindPageEvents();
  scheduleQuickFlow();
}

function renderHome() {
  const total = getTotalCount();
  const known = getKnownCount();
  const progress = Math.min(100, Math.round((known / Math.max(total, 1)) * 100));
  return `
    <section class="page">
      <div class="hero-card">
        <div class="hero-top">
          <div>
            <span class="hero-badge">📘 Full HSK 1–6</span>
            <div class="hero-title">Learning Chinese Pro</div>
          </div>
          <div class="score-ring" style="--score:${progress}%"><b>${progress}%</b></div>
        </div>
        <div class="hero-desc">Bản hoàn chỉnh cho màn hình dọc iPhone: từ vựng, phản xạ 5 giây, hội thoại và chuyện tự sự theo cấp độ. Điều hướng bằng menu trái, không dùng bottom tab.</div>
        <div class="metrics">
          <div class="metric"><strong>${total.toLocaleString()}</strong><span>Từ trong word bank</span></div>
          <div class="metric"><strong>${known}</strong><span>Từ đã đánh dấu nhớ</span></div>
          <div class="metric"><strong>${state.streak}</strong><span>Ngày học liên tiếp</span></div>
        </div>
      </div>

      <div class="home-grid">
        ${APP_DATA.homeCards.map(card => `
          <article class="card">
            <h3>${h(card.title)}</h3>
            <p>${h(card.desc)}</p>
            <div class="card-actions"><button class="button primary" data-open-page="${card.key === 'reflex' ? 'reflex' : card.key === 'dialogue' ? 'dialogue' : 'vocabulary'}">Mở ngay</button></div>
          </article>
        `).join('')}
      </div>

      <section class="card">
        <div class="section-head">
          <h2>Khung HSK</h2>
          <span class="section-note">Chuẩn 6 cấp</span>
        </div>
        <div class="level-summary">
          ${Object.entries(APP_DATA.officialCumulative).map(([lvl, count]) => `
            <div class="level-box">
              <strong>HSK ${lvl}</strong>
              <span>Mục tiêu cổ điển: ${Number(count).toLocaleString()} từ</span>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="card">
        <div class="section-head">
          <h2>Tiếp tục học</h2>
          <span class="section-note">Gợi ý nhanh hôm nay</span>
        </div>
        <div class="stack">
          <button class="button primary" data-open-page="vocabulary">Flashcard HSK ${state.vocabLevel}</button>
          <button class="button" data-open-page="reflex">Phản xạ HSK ${state.reflexLevel}</button>
          <button class="button" data-open-page="dialogue">Bài HSK ${state.dialogueLevel}</button>
        </div>
      </section>
      <div class="footer-pad"></div>
    </section>`;
}

function renderVocabulary() {
  const items = vocabLevelItems();
  const index = Math.min(state.vocabIndex, Math.max(items.length - 1, 0));
  const current = items[index];
  const progress = items.length ? Math.round(((index + 1) / items.length) * 100) : 0;
  const savedIds = state.saved || {};
  const levelMeta = APP_DATA.levelMeta[String(state.vocabLevel)];
  return `
    <section class="page">
      <div class="hero-card">
        <span class="hero-badge">📚 Vocabulary</span>
        <div class="hero-title">${h(levelMeta.label)}</div>
        <div class="hero-desc">${h(levelMeta.goal)} · hiện có ${items.length.toLocaleString()} mục trong level này.</div>
        <div class="progress-track" style="margin-top:14px;"><div class="progress-fill" style="width:${progress}%;"></div></div>
      </div>
      <input class="search" id="vocabSearch" placeholder="Tìm theo Hanzi, pinyin hoặc nghĩa..." value="${h(state.vocabSearch)}" />
      <div class="level-row">
        ${[1,2,3,4,5,6].map(l => `<button class="chip ${state.vocabLevel===l?'active':''}" data-set-vocab-level="${l}">HSK ${l}</button>`).join('')}
      </div>
      <div class="tab-row">
        ${[['flashcard','Flashcard'],['quiz','Quiz'],['explore','Explore'],['saved','Saved']].map(([key,label]) => `<button class="tab-btn ${state.vocabMode===key?'active':''}" data-set-vocab-mode="${key}">${label}</button>`).join('')}
      </div>
      ${state.vocabMode === 'flashcard' ? renderFlashcard(current, index, items.length) : ''}
      ${state.vocabMode === 'quiz' ? renderVocabQuiz(items) : ''}
      ${state.vocabMode === 'explore' ? renderExploreList(items) : ''}
      ${state.vocabMode === 'saved' ? renderSavedList(savedIds) : ''}
      <div class="footer-pad"></div>
    </section>`;
}
function renderFlashcard(item, index, total) {
  if (!item) return `<div class="empty">Không tìm thấy từ phù hợp ở level này.</div>`;
  return `
    <div class="flashcard card">
      <div class="between"><span class="pill">Mục ${index + 1}/${total}</span><span class="pill">${item.tags.join(' · ')}</span></div>
      <div class="hanzi">${h(item.hanzi)}</div>
      <div class="pinyin">${h(item.pinyin)}</div>
      <div class="meaning">${h(item.meaning)}</div>
      <div class="example">${h(item.example)}</div>
    </div>
    <div class="flash-actions">
      <button class="button small" data-speak="${h(item.hanzi)}">🔊 Đọc</button>
      <button class="button small" data-toggle-save="${item.id}">${state.saved[item.id] ? '⭐ Đã lưu' : '☆ Lưu từ'}</button>
      <button class="button small success" data-known="${item.id}">${state.known[item.id] ? '✅ Đã nhớ' : '✔ Đánh dấu nhớ'}</button>
    </div>
    <div class="stack">
      <button class="button" data-vocab-nav="prev">← Trước</button>
      <button class="button primary" data-vocab-nav="next">Tiếp theo →</button>
    </div>`;
}
function renderVocabQuiz(items) {
  if (!items.length) return `<div class="empty">Không có dữ liệu quiz cho lựa chọn hiện tại.</div>`;
  const idx = state.vocabIndex % items.length;
  const current = items[idx];
  const choices = buildQuizChoices(items, current);
  return `
    <div class="quiz-box card">
      <div class="between"><span class="pill">Quiz HSK ${state.vocabLevel}</span><span class="helper">Đúng ${state.quiz.correct}/${state.quiz.total}</span></div>
      <div class="quiz-prompt">Nghĩa gần nhất của <b>${h(current.hanzi)}</b> là gì?</div>
      <div class="choice-grid">
        ${choices.map(choice => `<button class="choice" data-vocab-choice="${h(choice)}">${h(choice)}</button>`).join('')}
      </div>
      <div class="feedback">Quiz dùng 1 nghĩa Việt ngắn gọn cho mỗi từ để bám sát hướng giao tiếp.</div>
    </div>`;
}
function renderExploreList(items) {
  const visible = items.slice(0, 140);
  return `<div class="list">
    ${visible.map(item => `
      <article class="word-item">
        <div>
          <strong>${h(item.hanzi)}</strong>
          <div class="word-meta">${h(item.pinyin)} · ${h(item.meaning)}</div>
        </div>
        <div class="stack">
          <button class="button small" data-speak="${h(item.hanzi)}">🔊</button>
          <button class="button small" data-toggle-save="${item.id}">${state.saved[item.id] ? '⭐' : '☆'}</button>
        </div>
      </article>`).join('')}
    <div class="helper">Hiển thị tối đa 140 mục đầu tiên để app chạy mượt trên iPhone. Tìm kiếm để lọc nhanh chính xác hơn.</div>
  </div>`;
}
function renderSavedList(savedIds) {
  const values = Object.values(savedIds || {});
  if (!values.length) return `<div class="empty">Bạn chưa lưu từ nào. Hãy bấm ☆ trong flashcard hoặc explore.</div>`;
  return `<div class="list">${values.map(item => `
    <article class="word-item">
      <div>
        <strong>${h(item.hanzi)}</strong>
        <div class="word-meta">HSK ${item.level} · ${h(item.pinyin)} · ${h(item.meaning)}</div>
      </div>
      <button class="button small" data-toggle-save="${item.id}">Bỏ lưu</button>
    </article>
  `).join('')}</div>`;
}

function renderReflex() {
  return `
    <section class="page reflex-page">
      <div class="reflex-controls">
        <div class="level-row reflex-level-row">
          ${[1,2,3,4,5,6].map(l => `<button class="chip ${state.reflexLevel===l?'active':''}" data-set-reflex-level="${l}">HSK ${l}</button>`).join('')}
        </div>
        <div class="tab-row reflex-tab-row">
          ${[['quick','Nhanh'],['meaning','Nghĩa Việt'],['pinyin','Pinyin'],['situation','Tình huống'],['minute','1 phút']].map(([key,label]) => `<button class="tab-btn ${state.reflexMode===key?'active':''}" data-set-reflex-mode="${key}">${label}</button>`).join('')}
        </div>
      </div>
      <div class="reflex-center-wrap">
        ${state.reflexMode === 'quick' ? renderQuickReflex() : ''}
        ${state.reflexMode === 'meaning' ? renderReflexQuestionCard(buildReflexQuestion('meaning', currentReflexBaseItem()), 'meaning') : ''}
        ${state.reflexMode === 'pinyin' ? renderReflexQuestionCard(buildReflexQuestion('pinyin', currentReflexBaseItem()), 'pinyin') : ''}
        ${state.reflexMode === 'situation' ? renderReflexQuestionCard(currentSituationQuestion(), 'situation') : ''}
        ${state.reflexMode === 'minute' ? renderMinuteMode() : ''}
      </div>
      <div class="footer-pad"></div>
    </section>`;
}
function renderQuickReflex() {
  const item = currentReflexBaseItem();
  if (!item) return `<div class="empty">Chưa có dữ liệu phản xạ cho level này.</div>`;
  const progressText = `${(state.reflexIndex % Math.max(reflexPool().length,1)) + 1}/${reflexPool().length}`;
  if (state.quickPhase === 'result') {
    return `
      <div class="reflex-stage result-stage">
        <div class="reflex-stage-inner">
          <div class="reflex-meta">Kết Quả · HSK ${state.reflexLevel} · ${progressText}</div>
          <div class="timer-plain result-timer">5</div>
          <div class="reflex-main reflex-hanzi">${h(item.hanzi)}</div>
          <div class="reflex-pinyin">${h(item.pinyin)}</div>
          <div class="reflex-meaning">${h(item.meaning)}</div>
          <button class="button primary" data-speak="${h(item.hanzi)}">🔊 Phát âm</button>
          <div class="reflex-sub">Giữ 5 giây rồi tự chuyển sang câu tiếp theo.</div>
        </div>
      </div>`;
  }
  return `
    <div class="reflex-stage">
      <div class="reflex-stage-inner">
        <div class="reflex-meta">Luyện nhanh · HSK ${state.reflexLevel} · ${progressText}</div>
        <div class="timer-plain">${state.quickCountdown}</div>
        <div class="reflex-main">${h(item.meaning)}</div>
        <div class="reflex-sub">Nhìn nghĩa Việt và tự nghĩ Hanzi hoặc pinyin trong đầu.</div>
      </div>
    </div>`;
}
function renderReflexQuestionCard(question, kind) {
  if (!question) return `<div class="empty">Chưa có dữ liệu cho lựa chọn này.</div>`;
  const fb = state.reflexFeedback;
  const currentIndex = (state.reflexIndex % Math.max(kind === 'situation' ? (APP_DATA.specialReflexByLevel?.[String(state.reflexLevel)] || []).length : reflexPool().length, 1)) + 1;
  return `
    <div class="reflex-stage reflex-stage-form">
      <div class="reflex-stage-inner reflex-stage-question">
        <div class="reflex-meta">${kind === 'meaning' ? 'Chọn nghĩa Việt' : kind === 'pinyin' ? 'Chọn pinyin' : 'Tình huống'} · HSK ${state.reflexLevel} · Mục ${currentIndex}</div>
        <div class="reflex-main reflex-prompt">${h(question.prompt)}</div>
        <div class="choice-grid">
          ${(question.choices || []).map(choice => {
            let cls = 'choice';
            if (fb) {
              if (choice === question.answer) cls += ' correct';
              if (choice === fb.selected && choice !== question.answer) cls += ' wrong';
            }
            return `<button class="${cls}" ${fb ? 'disabled' : ''} data-reflex-choice="${h(choice)}">${h(choice)}</button>`;
          }).join('')}
        </div>
        <div class="feedback reflex-feedback-box">${fb ? h(question.explain || `Đáp án: ${question.answer}`) : h(question.explain || 'Chọn đáp án tự nhiên nhất.')}</div>
      </div>
    </div>`;
}
function renderMinuteMode() {
  const session = state.minuteSession;
  if (!session) {
    return `<div class="reflex-stage reflex-stage-form"><div class="reflex-stage-inner reflex-stage-question"><div class="reflex-meta">Phản xạ 1 phút</div><div class="reflex-main reflex-prompt">10 câu liên tiếp, luyện Hanzi sang nghĩa Việt và pinyin.</div><div class="feedback reflex-feedback-box">Bấm bắt đầu để chạy một lượt gọn trong cùng một bảng 16:9.</div><button class="button primary" id="startMinuteBtn">Bắt đầu</button></div></div>`;
  }
  const item = session.items[session.index];
  if (!item) {
    return `<div class="reflex-stage reflex-stage-form"><div class="reflex-stage-inner reflex-stage-question"><div class="reflex-meta">Hoàn thành 1 phút</div><div class="reflex-main reflex-prompt">Điểm của bạn: ${session.score}/${session.items.length}</div><div class="stack" style="justify-content:center;"><button class="button primary" id="restartMinuteBtn">Làm lại</button><button class="button" data-open-page="profile">Xem hồ sơ</button></div></div></div>`;
  }
  const fb = session.feedback;
  return `
    <div class="reflex-stage reflex-stage-form">
      <div class="reflex-stage-inner reflex-stage-question">
        <div class="reflex-meta">1 phút · Câu ${session.index + 1}/${session.items.length} · Điểm ${session.score}</div>
        <div class="reflex-main reflex-prompt">${h(item.prompt)}</div>
        <div class="choice-grid">
          ${item.choices.map(choice => {
            let cls = 'choice';
            if (fb) {
              if (choice === item.answer) cls += ' correct';
              if (choice === fb.selected && choice !== item.answer) cls += ' wrong';
            }
            return `<button class="${cls}" ${fb ? 'disabled' : ''} data-minute-choice="${h(choice)}">${h(choice)}</button>`;
          }).join('')}
        </div>
        <div class="feedback reflex-feedback-box">${fb ? h(item.explain || `Đáp án: ${item.answer}`) : 'Chọn nhanh đáp án tự nhiên nhất.'}</div>
      </div>
    </div>`;
}

function dialoguesFiltered() {
  return APP_DATA.dialogues.filter(lesson => {
    const levelMatch = lesson.level === state.dialogueLevel;
    const topicMatch = state.dialogueTopic === 'all' || lesson.topic === state.dialogueTopic;
    const kindMatch = state.dialogueKind === 'all' || lesson.kind === state.dialogueKind;
    return levelMatch && topicMatch && kindMatch;
  });
}
function renderDialogue() {
  const lessons = dialoguesFiltered();
  const active = APP_DATA.dialogues.find(l => l.id === state.activeLessonId);
  const levelLessons = APP_DATA.dialogues.filter(l => l.level === state.dialogueLevel);
  return `
    <section class="page">
      <div class="hero-card">
        <span class="hero-badge">💬 Bài đọc & hội thoại</span>
        <div class="hero-title">HSK ${state.dialogueLevel}</div>
        <div class="hero-desc">Số bài tăng theo cấp: càng lên cao càng có nhiều hội thoại dài và chuyện tự sự. Mỗi bài đều có pinyin, nghĩa Việt và nút đọc từng câu.</div>
        <div class="metrics reflex-metrics">
          <div class="metric"><strong>${levelLessons.length}</strong><span>Tổng bài level này</span></div>
          <div class="metric"><strong>${levelLessons.filter(l => l.kind === 'story').length}</strong><span>Chuyện tự sự</span></div>
        </div>
      </div>
      <div class="level-row">
        ${[1,2,3,4,5,6].map(l => `<button class="chip ${state.dialogueLevel===l?'active':''}" data-set-dialogue-level="${l}">HSK ${l}</button>`).join('')}
      </div>
      <div class="tab-row">
        ${[['all','Tất cả'],['dialogue','Hội thoại'],['story','Tự sự']].map(([key,label]) => `<button class="tab-btn ${state.dialogueKind===key?'active':''}" data-set-kind="${key}">${label}</button>`).join('')}
      </div>
      <div class="topic-row">
        ${[['all','Tất cả'],['co-ban','Cơ bản'],['doi-song','Đời sống'],['du-lich','Du lịch'],['hoc-tap','Học tập'],['cong-viec','Công việc'],['xa-hoi','Xã hội']].map(([key,label]) => `<button class="tab-btn ${state.dialogueTopic===key?'active':''}" data-set-topic="${key}">${label}</button>`).join('')}
      </div>
      ${active ? renderLessonDetail(active) : renderLessonList(lessons)}
      <div class="footer-pad"></div>
    </section>`;
}
function renderLessonList(lessons) {
  if (!lessons.length) return `<div class="empty">Chưa có bài cho bộ lọc này.</div>`;
  return `<div class="lesson-list">${lessons.map(lesson => `
    <article class="lesson-card">
      <header>
        <div>
          <h3>${h(lesson.title)}</h3>
          <p>HSK ${lesson.level} · ${lesson.lines.length} đoạn · ${h(lesson.duration)}</p>
        </div>
        <span class="tiny-pill">${lesson.kind === 'story' ? 'tự sự' : 'hội thoại'}</span>
      </header>
      <div class="stack">
        <button class="button primary" data-open-lesson="${lesson.id}">Mở bài</button>
        <button class="button" data-complete-lesson="${lesson.id}">${state.completedLessons[lesson.id] ? '✓ Đã học' : 'Đánh dấu xong'}</button>
      </div>
    </article>`).join('')}</div>`;
}
function renderLessonDetail(lesson) {
  return `
    <div class="card">
      <div class="between">
        <div>
          <div class="stack">
            <span class="pill">${lesson.kind === 'story' ? 'Chuyện tự sự' : 'Hội thoại'}</span>
          </div>
          <h3 style="margin:8px 0 0;">${h(lesson.title)}</h3>
          <p>HSK ${lesson.level} · ${lesson.lines.length} đoạn · ${h(lesson.duration)}</p>
        </div>
        <button class="button small" id="closeLessonBtn">Đóng</button>
      </div>
      <div class="stack" style="margin:8px 0 14px;">
        <button class="button small" id="togglePinyinBtn">${state.hidePinyin ? 'Hiện pinyin' : 'Ẩn pinyin'}</button>
        <button class="button small" id="toggleMeaningBtn">${state.hideMeaning ? 'Hiện nghĩa' : 'Ẩn nghĩa'}</button>
        <button class="button small success" data-complete-lesson="${lesson.id}">${state.completedLessons[lesson.id] ? '✓ Đã học' : 'Đánh dấu xong'}</button>
      </div>
      <div class="lesson-lines">
        ${lesson.lines.map(line => `
          <article class="dialogue-line ${lesson.kind === 'story' ? 'story-line' : ''}">
            <div class="hanzi"><span class="speaker">${h(line.speaker)}</span>${h(line.hanzi)}</div>
            ${state.hidePinyin ? '' : `<div class="sub">${h(line.pinyin)}</div>`}
            ${state.hideMeaning ? '' : `<div class="sub">${h(line.meaning)}</div>`}
            <div class="stack" style="margin-top:10px;"><button class="button small" data-speak="${h(line.hanzi)}">🔊 Nghe đoạn</button></div>
          </article>`).join('')}
      </div>
    </div>`;
}

function renderProfile() {
  const total = getTotalCount();
  const known = getKnownCount();
  const saved = getSavedCount();
  const completed = getCompletedCount();
  const score = Math.round((known/Math.max(total,1))*100);
  return `
    <section class="page">
      <div class="hero-card">
        <div class="between">
          <div>
            <span class="hero-badge">👤 Hồ sơ học tập</span>
            <div class="hero-title">Tiến độ của bạn</div>
          </div>
          <div class="score-ring" style="--score:${score}%"><b>${known}</b></div>
        </div>
        <div class="hero-desc">Theo dõi từ đã nhớ, từ đã lưu, bài đọc đã hoàn thành và trạng thái âm thanh trên thiết bị hiện tại.</div>
      </div>
      <div class="profile-grid">
        <article class="profile-card"><h3>${known}</h3><p>Từ đã nhớ</p></article>
        <article class="profile-card"><h3>${saved}</h3><p>Từ đã lưu</p></article>
        <article class="profile-card"><h3>${completed}</h3><p>Bài đã học xong</p></article>
        <article class="profile-card"><h3>${state.streak}</h3><p>Ngày học liên tiếp</p></article>
      </div>
      <section class="card">
        <div class="section-head"><h2>Âm thanh</h2><span class="section-note">Ưu tiên audio online + giọng máy</span></div>
        <div class="list">
          <article class="mini-card">
            <div class="between"><strong>Trạng thái hiện tại</strong><span class="helper" id="ttsStatusText">${h(ttsStatus())}</span></div>
          </article>
        </div>
        <div class="stack" style="margin-top:12px;">
          <button class="button primary" id="testTtsBtn">🔊 Thử đọc “你好”</button>
          <button class="button" id="unlockTtsBtn">Kích hoạt lại âm thanh</button>
        </div>
      </section>
      <section class="card">
        <div class="section-head"><h2>Tiến độ theo level</h2><span class="section-note">Word bank trong app</span></div>
        <div class="list">
          ${Object.entries(APP_DATA.vocabByLevel).map(([lvl, arr]) => {
            const knownLevel = arr.filter(item => state.known[item.id]).length;
            const pct = Math.round((knownLevel / Math.max(arr.length, 1)) * 100);
            return `
              <article class="mini-card">
                <div class="between"><strong>HSK ${lvl}</strong><span class="helper">${knownLevel}/${arr.length}</span></div>
                <div class="progress-track" style="margin-top:10px;"><div class="progress-fill" style="width:${pct}%;"></div></div>
              </article>`;
          }).join('')}
        </div>
      </section>
      <section class="card">
        <div class="section-head"><h2>Ghi chú dữ liệu</h2></div>
        <p>Vocabulary dùng word bank HSK1–HSK6 đang có trong app. Phản xạ lấy toàn bộ từ từ HSK1 đến level hiện tại để tăng độ phủ, còn phần bài đọc đã được mở rộng thành hội thoại dài và chuyện tự sự tăng dần theo cấp.</p>
      </section>
      <div class="footer-pad"></div>
    </section>`;
}
function renderProfileAudioStatus() {
  const el = document.getElementById('ttsStatusText');
  if (el) el.textContent = ttsStatus();
}

function handleVocabChoice(choice) {
  const items = vocabLevelItems();
  const item = items[state.vocabIndex % items.length];
  const ok = choice === item.meaning;
  state.quiz.total += 1;
  if (ok) state.quiz.correct += 1;
  showToast(ok ? `Đúng · ${item.hanzi}` : `Sai · ${item.hanzi} = ${item.meaning}`, ok ? 'success' : 'warn');
  state.vocabIndex = (state.vocabIndex + 1) % Math.max(items.length, 1);
  persist();
  render();
}
function handleReflexChoice(choice) {
  const question = state.reflexMode === 'situation'
    ? currentSituationQuestion()
    : buildReflexQuestion(state.reflexMode, currentReflexBaseItem());
  const ok = choice === question.answer;
  state.reflexFeedback = { selected: choice, ok };
  showToast(ok ? 'Đúng rồi' : `Đáp án: ${question.answer}`, ok ? 'success' : 'warn');
  clearTimeout(reflexFeedbackTimer);
  reflexFeedbackTimer = setTimeout(() => {
    state.reflexFeedback = null;
    state.reflexIndex = (state.reflexIndex + 1) % Math.max(state.reflexMode === 'situation' ? (APP_DATA.specialReflexByLevel?.[String(state.reflexLevel)] || []).length : reflexPool().length, 1);
    persist();
    render();
  }, 900);
  render();
}
function handleMinuteChoice(choice) {
  const session = state.minuteSession;
  const item = session.items[session.index];
  const ok = choice === item.answer;
  session.feedback = { selected: choice, ok };
  if (ok) session.score += 1;
  showToast(ok ? 'Đúng rồi' : `Đáp án: ${item.answer}`, ok ? 'success' : 'warn');
  clearTimeout(reflexFeedbackTimer);
  reflexFeedbackTimer = setTimeout(() => {
    session.index += 1;
    session.feedback = null;
    persist();
    render();
  }, 700);
  render();
}

function bindPageEvents() {
  document.querySelectorAll('[data-open-page]').forEach(btn => btn.onclick = () => switchPage(btn.dataset.openPage));
  const search = document.getElementById('vocabSearch');
  if (search) search.oninput = (e) => { state.vocabSearch = e.target.value; state.vocabIndex = 0; persist(); render(); };
  document.querySelectorAll('[data-set-vocab-level]').forEach(btn => btn.onclick = () => { state.vocabLevel = Number(btn.dataset.setVocabLevel); state.vocabIndex = 0; persist(); render(); });
  document.querySelectorAll('[data-set-vocab-mode]').forEach(btn => btn.onclick = () => { state.vocabMode = btn.dataset.setVocabMode; persist(); render(); });
  document.querySelectorAll('[data-vocab-nav]').forEach(btn => btn.onclick = () => {
    const len = Math.max(vocabLevelItems().length, 1);
    state.vocabIndex = btn.dataset.vocabNav === 'next' ? (state.vocabIndex + 1) % len : (state.vocabIndex - 1 + len) % len;
    persist(); render();
  });
  document.querySelectorAll('[data-toggle-save]').forEach(btn => btn.onclick = () => {
    const item = findItemById(btn.dataset.toggleSave);
    if (item) toggleSave(item);
  });
  document.querySelectorAll('[data-known]').forEach(btn => btn.onclick = () => {
    const item = findItemById(btn.dataset.known);
    if (item) markKnown(item);
  });
  document.querySelectorAll('[data-speak]').forEach(btn => btn.onclick = () => speak(btn.dataset.speak));
  document.querySelectorAll('[data-vocab-choice]').forEach(btn => btn.onclick = () => handleVocabChoice(btn.dataset.vocabChoice));

  document.querySelectorAll('[data-set-reflex-level]').forEach(btn => btn.onclick = () => {
    state.reflexLevel = Number(btn.dataset.setReflexLevel);
    state.reflexIndex = 0;
    state.minuteSession = null;
    resetQuickMode();
    persist();
    render();
  });
  document.querySelectorAll('[data-set-reflex-mode]').forEach(btn => btn.onclick = () => {
    state.reflexMode = btn.dataset.setReflexMode;
    state.reflexIndex = 0;
    state.reflexFeedback = null;
    if (state.reflexMode !== 'minute') state.minuteSession = null;
    resetQuickMode();
    persist();
    render();
  });
  document.querySelectorAll('[data-reflex-choice]').forEach(btn => btn.onclick = () => handleReflexChoice(btn.dataset.reflexChoice));
  document.querySelectorAll('[data-reflex-nav]').forEach(btn => btn.onclick = () => {
    state.reflexIndex = (state.reflexIndex + 1) % Math.max(state.reflexMode === 'situation' ? (APP_DATA.specialReflexByLevel?.[String(state.reflexLevel)] || []).length : reflexPool().length, 1);
    resetQuickMode();
    persist();
    render();
  });
  const startMinuteBtn = document.getElementById('startMinuteBtn');
  if (startMinuteBtn) startMinuteBtn.onclick = () => startMinuteSession();
  const restartMinuteBtn = document.getElementById('restartMinuteBtn');
  if (restartMinuteBtn) restartMinuteBtn.onclick = () => startMinuteSession();
  document.querySelectorAll('[data-minute-choice]').forEach(btn => btn.onclick = () => handleMinuteChoice(btn.dataset.minuteChoice));

  document.querySelectorAll('[data-set-dialogue-level]').forEach(btn => btn.onclick = () => { state.dialogueLevel = Number(btn.dataset.setDialogueLevel); state.activeLessonId = null; persist(); render(); });
  document.querySelectorAll('[data-set-topic]').forEach(btn => btn.onclick = () => { state.dialogueTopic = btn.dataset.setTopic; state.activeLessonId = null; persist(); render(); });
  document.querySelectorAll('[data-set-kind]').forEach(btn => btn.onclick = () => { state.dialogueKind = btn.dataset.setKind; state.activeLessonId = null; persist(); render(); });
  document.querySelectorAll('[data-open-lesson]').forEach(btn => btn.onclick = () => { state.activeLessonId = btn.dataset.openLesson; persist(); render(); });
  document.querySelectorAll('[data-complete-lesson]').forEach(btn => btn.onclick = () => {
    state.completedLessons[btn.dataset.completeLesson] = true;
    persist(); render();
  });
  const closeLessonBtn = document.getElementById('closeLessonBtn');
  if (closeLessonBtn) closeLessonBtn.onclick = () => { state.activeLessonId = null; persist(); render(); };
  const togglePinyinBtn = document.getElementById('togglePinyinBtn');
  if (togglePinyinBtn) togglePinyinBtn.onclick = () => { state.hidePinyin = !state.hidePinyin; persist(); render(); };
  const toggleMeaningBtn = document.getElementById('toggleMeaningBtn');
  if (toggleMeaningBtn) toggleMeaningBtn.onclick = () => { state.hideMeaning = !state.hideMeaning; persist(); render(); };

  const testTtsBtn = document.getElementById('testTtsBtn');
  if (testTtsBtn) testTtsBtn.onclick = () => speak('你好，你好，欢迎使用 Learning Chinese Pro');
  const unlockTtsBtn = document.getElementById('unlockTtsBtn');
  if (unlockTtsBtn) unlockTtsBtn.onclick = () => {
    unlockTTS();
    showToast('Đã thử kích hoạt lại âm thanh', 'success');
    renderProfileAudioStatus();
  };
}

document.getElementById('menuBtn').addEventListener('click', () => toggleSidebar());
document.getElementById('closeSidebar').addEventListener('click', () => toggleSidebar(false));
backdrop.addEventListener('click', () => toggleSidebar(false));
document.getElementById('avatarBtn').addEventListener('click', () => switchPage('profile'));
document.querySelectorAll('[data-nav]').forEach(btn => btn.addEventListener('click', () => switchPage(btn.dataset.nav)));
document.addEventListener('click', unlockAudioEngine, { passive: true });
document.addEventListener('touchstart', unlockAudioEngine, { passive: true });
document.addEventListener('pointerdown', unlockAudioEngine, { passive: true });

if ('speechSynthesis' in window) {
  loadVoices();
  window.speechSynthesis.addEventListener('voiceschanged', () => {
    loadVoices();
    renderProfileAudioStatus();
  });
}

autoRestore();
updateStreak();
render();
setInterval(updateClock, 1000);
updateClock();
