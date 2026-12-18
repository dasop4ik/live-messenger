// Дополнительные возможности: папки чатов, закреплённые чаты,
// поиск по сообщениям в чате и «Избранное» (сохранённые заметки).
(function () {
  // ---------- Папки чатов ----------
  const CHAT_FOLDERS = ['all', 'private', 'groups', 'channels', 'unread', 'archive'];
  window.activeFolder = 'all';
  try {
    const savedFolder = localStorage.getItem('Live_chat_folder');
    if (CHAT_FOLDERS.includes(savedFolder)) window.activeFolder = savedFolder;
  } catch (e) { }

  function syncChatFolderUI() {
    document.querySelectorAll('.chat-folder').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.folder === window.activeFolder);
    });
  }

  function revealActiveFolder() {
    const strip = document.getElementById('chatFolders');
    const btn = strip && strip.querySelector('.chat-folder.active');
    if (!strip || !btn) return;
    const left = btn.offsetLeft;
    const right = left + btn.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = Math.max(0, left - 8);
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth + 8;
  }

  // Прокрутка полосы папок колёсиком мыши по горизонтали.
  function initChatFolderScroll() {
    const strip = document.getElementById('chatFolders');
    if (!strip || strip.dataset.wheelBound) return;
    strip.dataset.wheelBound = '1';
    strip.addEventListener('wheel', e => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        strip.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });
  }

  function setChatFolder(folder, el) {
    if (!CHAT_FOLDERS.includes(folder)) folder = 'all';
    window.activeFolder = folder;
    try { localStorage.setItem('Live_chat_folder', folder); } catch (e) { }
    syncChatFolderUI();
    if (typeof playClick === 'function') playClick();
    if (typeof renderContacts === 'function') renderContacts();
    revealActiveFolder();
  }

  // ---------- Закреплённые чаты (максимум 3, как в Telegram) ----------
  const MAX_PINNED_CHATS = 3;
  window.MAX_PINNED_CHATS = MAX_PINNED_CHATS;
  window.pinnedChats = new Set();
  try {
    const arr = JSON.parse(localStorage.getItem('Live_pinned_chats') || '[]');
    if (Array.isArray(arr)) arr.slice(0, MAX_PINNED_CHATS).forEach(id => window.pinnedChats.add(id));
  } catch (e) { }

  function persistPinnedChats() {
    try { localStorage.setItem('Live_pinned_chats', JSON.stringify(Array.from(window.pinnedChats))); } catch (e) { }
  }

  function togglePinChat(contactId) {
    if (!contactId) return;
    if (typeof playClick === 'function') playClick();
    if (window.pinnedChats.has(contactId)) {
      window.pinnedChats.delete(contactId);
      persistPinnedChats();
      if (typeof renderContacts === 'function') renderContacts();
      if (typeof showToast === 'function') showToast('Чат откреплён');
      return;
    }
    if (window.pinnedChats.size >= MAX_PINNED_CHATS) {
      if (typeof showToast === 'function') showToast('Можно закрепить не более ' + MAX_PINNED_CHATS + ' чатов');
      return;
    }
    window.pinnedChats.add(contactId);
    persistPinnedChats();
    if (typeof renderContacts === 'function') renderContacts();
    if (typeof showToast === 'function') showToast('Чат закреплён');
  }

  // ---------- Избранное (заметки и сохранённые сообщения) ----------
  const savedChatId = 'saved_messages';
  const savedAvatar = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='%2366b3ff'/><stop offset='1' stop-color='%232f7fd8'/></linearGradient></defs><rect width='100' height='100' rx='50' fill='url(%23g)'/><path d='M35 22h30a6 6 0 0 1 6 6v50L50 62 29 78V28a6 6 0 0 1 6-6z' fill='%23fff'/></svg>";
  let savedMessages = [];
  try {
    const raw = JSON.parse(localStorage.getItem('Live_saved_messages') || '[]');
    if (Array.isArray(raw)) savedMessages = raw;
  } catch (e) { savedMessages = []; }

  function ensureSavedContact() {
    if (typeof contacts === 'undefined') return;
    let sc = contacts.find(c => c.id === savedChatId);
    if (!sc) {
      sc = {
        id: savedChatId, name: 'Избранное', phone: '', username: '',
        avatar: savedAvatar, status: 'online', role: 'Saved',
        bio: 'Заметки и сохранённые сообщения', isSaved: true,
        isGroup: false, members: [], admin: ''
      };
      contacts.unshift(sc);
    }
    if (typeof threads !== 'undefined' && (!threads[savedChatId] || !threads[savedChatId].length)) {
      threads[savedChatId] = savedMessages.slice();
    }
  }

  function persistSavedMessages() {
    try {
      const list = (typeof threads !== 'undefined' && Array.isArray(threads[savedChatId]))
        ? threads[savedChatId] : savedMessages;
      savedMessages = list.slice(-300);
      localStorage.setItem('Live_saved_messages', JSON.stringify(savedMessages));
    } catch (e) { }
  }

  // ---------- Поиск по сообщениям в открытом чате ----------
  window.chatSearchOpen = false;
  let chatSearchQuery = '';
  let chatSearchMatches = [];
  let chatSearchIndex = -1;

  function msgSearchText(m) {
    if (!m) return '';
    if (m.type === 'poll') return m.question || '';
    if (m.type === 'file') return m.filename || '';
    if (m.type === 'location') return (m.locationData && m.locationData.text) || '';
    if (m.type === 'audio') return 'голосовое сообщение';
    if (m.type === 'image') return 'фото';
    if (m.type === 'video') return 'видео';
    return m.text || '';
  }

  function updateChatSearchCount() {
    const el = document.getElementById('chatSearchCount');
    if (!el) return;
    el.textContent = chatSearchMatches.length
      ? (chatSearchIndex + 1) + ' из ' + chatSearchMatches.length
      : '0 из 0';
  }

  function clearChatSearchMarks() {
    if (typeof messagesEl === 'undefined' || !messagesEl) return;
    messagesEl.querySelectorAll('.msg.search-hit, .msg.search-current').forEach(el => {
      el.classList.remove('search-hit', 'search-current');
    });
  }

  function applyChatSearchMarks(scrollToCurrent) {
    clearChatSearchMarks();
    if (typeof messagesEl === 'undefined' || !messagesEl) return;
    chatSearchMatches.forEach(id => {
      const el = messagesEl.querySelector(`.msg[data-id="${id}"]`);
      if (el) el.classList.add('search-hit');
    });
    if (chatSearchIndex >= 0 && chatSearchMatches[chatSearchIndex]) {
      const cur = messagesEl.querySelector(`.msg[data-id="${chatSearchMatches[chatSearchIndex]}"]`);
      if (cur) {
        cur.classList.add('search-current');
        if (scrollToCurrent) {
          try { cur.scrollIntoView({behavior: 'smooth', block: 'center'}); }
          catch (e) { cur.scrollIntoView(); }
          cur.classList.remove('highlight-flash');
          void cur.offsetWidth;
          cur.classList.add('highlight-flash');
          setTimeout(() => cur.classList.remove('highlight-flash'), 1300);
        }
      }
    }
    updateChatSearchCount();
  }

  function runChatSearch() {
    const input = document.getElementById('chatSearchInput');
    const q = (input ? input.value : '').trim().toLowerCase();
    chatSearchQuery = q;
    chatSearchMatches = [];
    chatSearchIndex = -1;
    if (q && typeof activeId !== 'undefined' && activeId && typeof threads !== 'undefined' && Array.isArray(threads[activeId])) {
      chatSearchMatches = threads[activeId]
        .filter(m => msgSearchText(m).toLowerCase().includes(q))
        .map(m => m.id);
      if (chatSearchMatches.length) chatSearchIndex = 0;
    }
    applyChatSearchMarks(true);
  }

  function refreshChatSearchHighlights() {
    if (!window.chatSearchOpen || !chatSearchQuery) return;
    chatSearchMatches = chatSearchMatches.filter(id =>
      typeof threads !== 'undefined' && activeId && Array.isArray(threads[activeId]) &&
      threads[activeId].some(m => m.id === id));
    if (chatSearchIndex >= chatSearchMatches.length) chatSearchIndex = chatSearchMatches.length ? chatSearchMatches.length - 1 : -1;
    if (chatSearchMatches.length && chatSearchIndex < 0) chatSearchIndex = 0;
    applyChatSearchMarks(false);
  }

  function openChatSearch() {
    if (typeof activeId === 'undefined' || !activeId) return;
    window.chatSearchOpen = true;
    chatSearchQuery = '';
    chatSearchMatches = [];
    chatSearchIndex = -1;
    const bar = document.getElementById('chatSearchBar');
    const input = document.getElementById('chatSearchInput');
    if (bar) bar.classList.add('active');
    if (input) { input.value = ''; setTimeout(() => input.focus(), 50); }
    clearChatSearchMarks();
    updateChatSearchCount();
    if (typeof playClick === 'function') playClick();
  }

  function closeChatSearch(silent) {
    if (!window.chatSearchOpen) return;
    window.chatSearchOpen = false;
    chatSearchQuery = '';
    chatSearchMatches = [];
    chatSearchIndex = -1;
    const bar = document.getElementById('chatSearchBar');
    if (bar) bar.classList.remove('active');
    clearChatSearchMarks();
    if (!silent && typeof playClick === 'function') playClick();
  }

  function toggleChatSearch() {
    if (window.chatSearchOpen) closeChatSearch();
    else openChatSearch();
  }

  function stepChatSearch(dir) {
    const input = document.getElementById('chatSearchInput');
    const q = (input ? input.value : '').trim().toLowerCase();
    if (q !== chatSearchQuery) runChatSearch();
    if (!chatSearchMatches.length) { if (typeof playClick === 'function') playClick(); return; }
    chatSearchIndex = (chatSearchIndex + (dir < 0 ? -1 : 1) + chatSearchMatches.length) % chatSearchMatches.length;
    if (typeof playClick === 'function') playClick();
    applyChatSearchMarks(true);
  }

  document.addEventListener('input', e => {
    if (e.target && e.target.id === 'chatSearchInput') runChatSearch();
  });
  document.addEventListener('keydown', e => {
    if (!window.chatSearchOpen) return;
    if (e.target && e.target.id === 'chatSearchInput') {
      if (e.key === 'Enter') { e.preventDefault(); stepChatSearch(e.shiftKey ? -1 : 1); }
      if (e.key === 'Escape') { e.preventDefault(); closeChatSearch(); }
    }
  });

  window.savedChatId = savedChatId;
  window.ensureSavedContact = ensureSavedContact;
  window.persistSavedMessages = persistSavedMessages;
  window.setChatFolder = setChatFolder;
  window.togglePinChat = togglePinChat;
  window.toggleChatSearch = toggleChatSearch;
  window.openChatSearch = openChatSearch;
  window.closeChatSearch = closeChatSearch;
  window.runChatSearch = runChatSearch;
  window.stepChatSearch = stepChatSearch;
  window.refreshChatSearchHighlights = refreshChatSearchHighlights;

  syncChatFolderUI();
  initChatFolderScroll();
  ensureSavedContact();
})();
