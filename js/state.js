    const DEFAULT_ACCOUNTS = {
      'User1': {password: 'password', displayName: 'User1', type: 'password', username: 'user1'},
      'Admin': {password: 'admin', displayName: 'Admin', type: 'password', username: 'admin'},
      'Test': {password: 'test', displayName: 'Test User', type: 'password', username: 'test'}
    };

    const MESSENGER_DB = {
      '+7 (999) 111-22-33': {name: 'Алексей', avatar: 'https://ui-avatars.com/api/?name=Alex&background=0D8ABC&color=fff&size=128', username: 'alexey'},
      '+7 (999) 222-33-44': {name: 'Мария', avatar: 'https://ui-avatars.com/api/?name=Maria&background=E91E63&color=fff&size=128', username: 'maria'}
    };

    function getUserDatabase() {
      let stored = {};
      try {stored = JSON.parse(localStorage.getItem('Live_users_db') || '{}');} catch (e) {stored = {};}
      return Object.assign({}, DEFAULT_ACCOUNTS, stored);
    }
    function saveUserToDatabase(loginKey, password, displayName, type, username, lastUsernameChange) {
      try {
        const stored = JSON.parse(localStorage.getItem('Live_users_db') || '{}');
        stored[loginKey] = {password: password || '', displayName: displayName || loginKey, type: type || 'password', username: username || '', lastUsernameChange: lastUsernameChange || 0};
        localStorage.setItem('Live_users_db', JSON.stringify(stored));
      } catch (e) {console.warn('DB save failed', e);}
    }

    function getMessengerDB() {
      let stored = {};
      try {stored = JSON.parse(localStorage.getItem('Live_messenger_db') || '{}');} catch (e) {stored = {};}
      return Object.assign({}, MESSENGER_DB, stored);
    }

    function saveMessengerContact(phone, name, avatar, username) {
      try {
        const stored = JSON.parse(localStorage.getItem('Live_messenger_db') || '{}');
        stored[phone] = {name: name, avatar: avatar, username: username || ''};
        localStorage.setItem('Live_messenger_db', JSON.stringify(stored));
      } catch (e) { }
    }

    const defaultAvatarUrl = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle cx='50' cy='50' r='50' fill='%23005f8a'/><circle cx='50' cy='35' r='18' fill='%23fff'/><path d='M 15 80 C 15 50, 85 50, 85 80 Z' fill='%23fff'/></svg>";
    const defaultGroupAvatar = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><defs><mask id='m'><rect width='100' height='100' fill='%23fff'/><circle cx='50' cy='35' r='22' fill='%23000'/><path d='M 20 85 C 20 55, 80 55, 80 85 V 100 H 20 Z' fill='%23000'/></mask></defs><g mask='url(%23m)'><circle cx='25' cy='35' r='20' fill='%2300a8ff'/><path d='M 0 80 C 0 55, 50 55, 50 80 V 100 H 0 Z' fill='%2300a8ff'/><circle cx='75' cy='35' r='20' fill='%2300a8ff'/><path d='M 50 80 C 50 55, 100 55, 100 80 V 100 H 50 Z' fill='%2300a8ff'/></g><circle cx='50' cy='35' r='22' fill='%2300a8ff'/><path d='M 20 85 C 20 55, 80 55, 80 85 V 100 H 20 Z' fill='%2300a8ff'/></svg>";
    const botAvatar = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect x='20' y='20' width='60' height='60' rx='15' fill='%23fff' stroke='%23000' stroke-width='6'/><path d='M 35 80 L 35 95 L 55 80' fill='%23fff' stroke='%23000' stroke-width='6' stroke-linejoin='round'/><line x1='50' y1='8' x2='50' y2='20' stroke='%23000' stroke-width='6'/><line x1='40' y1='8' x2='60' y2='8' stroke='%23000' stroke-width='6' stroke-linecap='round'/><circle cx='40' cy='45' r='5' fill='%23000'/><circle cx='60' cy='45' r='5' fill='%23000'/><path d='M 40 60 Q 50 70 60 60' fill='none' stroke='%23000' stroke-width='5' stroke-linecap='round'/><path d='M 20 35 Q 10 35 10 50 Q 10 65 20 65' fill='none' stroke='%23000' stroke-width='6' stroke-linecap='round'/><path d='M 80 35 Q 90 35 90 50 Q 90 65 80 65' fill='none' stroke='%23000' stroke-width='6' stroke-linecap='round'/></svg>";
    const locationIcon = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%234a90e2' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z'></path><circle cx='12' cy='10' r='3'></circle><ellipse cx='12' cy='21' rx='7' ry='3' stroke-width='1.5'></ellipse></svg>";
    const botId = 'bot_live';

    const SETTINGS_KEY = 'Live_settings';

    let soundsEnabled = true;
    let privacySettings = {phone: 'all', avatar: 'all'};
    let notificationSettings = {desktop: true, preview: true};
    let autoDownload = {photo: true, video: false, audio: true, file: false};
    let appSettings = {
      lang: 'ru',
      theme: 'light',
      sounds: true,
      wallpaper: 'default',
      textSize: '14px',
      privacyPhone: 'all',
      privacyAvatar: 'all',
      notifDesktop: true,
      notifPreview: true,
      notifSound: true,
      notifVibration: true,
      enterToSend: true,
      animations: true,
      readReceipts: true
    };
    let isLoggedIn = false;
    let selectedLoginStatus = 'online';

    // NEW: State for pinned, muted, blocked, unread
    let pinnedMessages = {}; // { [contactId]: messageId }
    let mutedContacts = new Set();
    let blockedContacts = new Set();
    let unreadCounts = {}; // { [contactId]: number }
    let archivedContacts = new Set();
    // Сообщения, скрытые только у текущего пользователя («Удалить у себя»
    // и «Очистить историю»). Другие участники чата их по-прежнему видят.
    let hiddenMessages = new Set();

    function switchSettingsTab(tabId, el) {
      document.querySelectorAll('.settings-main').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.settings-tab').forEach(t => t.classList.remove('active'));
      document.getElementById(tabId).classList.add('active');
      el.classList.add('active');
      playClick();
    }

    function persistSettings() {
      appSettings.sounds = soundsEnabled;
      appSettings.privacyPhone = privacySettings.phone;
      appSettings.privacyAvatar = privacySettings.avatar;
      appSettings.notifDesktop = notificationSettings.desktop;
      appSettings.notifPreview = notificationSettings.preview;
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(appSettings)); } catch (e) { }
    }

    function loadAppSettings() {
      try {
        const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {};
        appSettings = Object.assign({}, appSettings, raw);
        if (raw.autoDownload && typeof raw.autoDownload === 'object') {
          autoDownload = Object.assign({}, autoDownload, raw.autoDownload);
        }
      } catch (e) { }
      soundsEnabled = appSettings.sounds !== false;
      privacySettings.phone = appSettings.privacyPhone || 'all';
      privacySettings.avatar = appSettings.privacyAvatar || 'all';
      notificationSettings.desktop = appSettings.notifDesktop !== false;
      notificationSettings.preview = appSettings.notifPreview !== false;
    }

    function applyTheme(theme) {
      const keep = ['mobile-chat-open', 'reduce-motion'].filter(cl => document.body.classList.contains(cl));
      document.body.className = '';
      if (theme === 'dark') document.body.classList.add('theme-dark');
      else if (theme === 'xp') document.body.classList.add('theme-xp');
      else document.body.classList.add('theme-light');
      keep.forEach(cl => document.body.classList.add(cl));
    }

    function applyMotionPreference() {
      document.body.classList.toggle('reduce-motion', appSettings.animations === false);
    }

    // Универсальный переключатель для настроек, которые не требуют отдельного диалога.
    function toggleAppSetting(key, value) {
      appSettings[key] = !!value;
      persistSettings();
      playClick();
      if (key === 'animations') applyMotionPreference();
      if (key === 'notifSound' && value) { try { playIncomingSound(); } catch (e) { } }
    }

    function applyChatWallpaper() {
      const messagesEl = document.getElementById('messages');
      if (!messagesEl) return;
      const allowed = ['default', 'structured', 'telegram', 'nature', 'abstract', 'plain'];
      let wp = allowed.includes(appSettings.wallpaper) ? appSettings.wallpaper : 'default';
      if (wp === 'structured' || wp === 'telegram') wp = 'telegram';
      messagesEl.className = 'messages chat-theme-' + wp;
    }

    function applyChatTextSize() {
      const size = appSettings.textSize || '14px';
      document.documentElement.style.setProperty('--chat-text-size', size);
      document.querySelectorAll('.msg-bubble').forEach(b => b.style.fontSize = size);
    }

    function syncSettingsControls() {
      const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
      const setChk = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };
      setVal('setting-language', appSettings.lang);
      setVal('setting-theme', appSettings.theme);
      setChk('setting-sounds', soundsEnabled);
      setVal('privacy-phone', privacySettings.phone);
      setVal('privacy-avatar', privacySettings.avatar);
      setChk('notif-desktop', notificationSettings.desktop);
      setChk('notif-preview', notificationSettings.preview);
      setChk('notif-sound', appSettings.notifSound !== false);
      setChk('notif-vibration', appSettings.notifVibration !== false);
      setChk('setting-enter-send', appSettings.enterToSend !== false);
      setChk('setting-animations', appSettings.animations !== false);
      setChk('setting-read-receipts', appSettings.readReceipts !== false);
      const setSel = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
      if (typeof myProfile !== 'undefined' && myProfile) {
        setSel('privacy-last-seen', myProfile.lastSeenVisibility || 'all');
        setSel('privacy-messages', myProfile.whoCanMessage || 'all');
      }
      const wpVal = appSettings.wallpaper === 'telegram' ? 'structured' : appSettings.wallpaper;
      setVal('chat-wallpaper', wpVal);
      setVal('chat-text-size', appSettings.textSize);
      setChk('auto-photo', autoDownload.photo);
      setChk('auto-video', autoDownload.video);
      setChk('auto-audio', autoDownload.audio);
      setChk('auto-file', autoDownload.file);
    }

    function renderDeviceInfo() {
      const el = document.getElementById('device-current');
      if (!el) return;
      const ua = navigator.userAgent || '';
      let browser = 'Браузер';
      if (/Edg\//.test(ua)) browser = 'Edge';
      else if (/OPR\//.test(ua)) browser = 'Opera';
      else if (/YaBrowser\//.test(ua)) browser = 'Яндекс Браузер';
      else if (/Chrome\//.test(ua)) browser = 'Chrome';
      else if (/Firefox\//.test(ua)) browser = 'Firefox';
      else if (/Safari\//.test(ua)) browser = 'Safari';
      let os = 'Устройство';
      if (/Windows NT 10/.test(ua)) os = 'Windows 10/11';
      else if (/Windows/.test(ua)) os = 'Windows';
      else if (/Android/.test(ua)) os = 'Android';
      else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS';
      else if (/Mac OS X/.test(ua)) os = 'macOS';
      else if (/Linux/.test(ua)) os = 'Linux';
      el.textContent = os + ' • ' + browser;
    }

    // Применяет сохранённые настройки при запуске приложения.
    function initAppSettings() {
      loadAppSettings();
      applyTheme(appSettings.theme);
      applyMotionPreference();
      applyChatWallpaper();
      applyChatTextSize();
      syncSettingsControls();
      renderDeviceInfo();
      if (typeof changeLanguage === 'function') changeLanguage(appSettings.lang, true);
    }

    function toggleSounds(v) {
      soundsEnabled = !!v;
      persistSettings();
      if (soundsEnabled) playClick();
    }

    function changeTheme(theme) {
      appSettings.theme = theme;
      applyTheme(theme);
      persistSettings();
      playClick();
      if (typeof showToast === 'function') showToast('Тема изменена');
    }

    function savePrivacySettings() {
      const val = (id, fallback) => { const el = document.getElementById(id); return el ? el.value : fallback; };
      privacySettings.phone = val('privacy-phone', privacySettings.phone);
      privacySettings.avatar = val('privacy-avatar', privacySettings.avatar);
      if (typeof myProfile !== 'undefined' && myProfile) {
        myProfile.lastSeenVisibility = val('privacy-last-seen', myProfile.lastSeenVisibility || 'all');
        myProfile.whoCanMessage = val('privacy-messages', myProfile.whoCanMessage || 'all');
      }
      persistSettings();
      playClick();
      if (typeof showToast === 'function') showToast('Настройки приватности сохранены');
      if (typeof liveBackend !== 'undefined' && liveBackend.isReady && liveBackend.isReady()) {
        liveBackend.updateProfile({
          phoneVisibility: privacySettings.phone,
          avatarVisibility: privacySettings.avatar,
          lastSeenVisibility: myProfile.lastSeenVisibility,
          whoCanMessage: myProfile.whoCanMessage
        }).then(res => {
          if (res && res.ok) {
            myProfile.phoneVisibility = privacySettings.phone;
            myProfile.avatarVisibility = privacySettings.avatar;
            if (typeof applyProfileFieldsFromServer === 'function') { /* профиль уже обновлён */ }
          } else if (res && res.error && typeof showToast === 'function') {
            showToast('Не удалось сохранить приватность: ' + res.error);
          }
        }).catch(() => { });
      }
    }

    // При входе берём настройки приватности из профиля (они общие для устройств).
    function syncPrivacyFromProfile() {
      if (typeof myProfile === 'undefined' || !myProfile) return;
      if (myProfile.phoneVisibility) privacySettings.phone = myProfile.phoneVisibility;
      if (myProfile.avatarVisibility) privacySettings.avatar = myProfile.avatarVisibility;
      persistSettings();
      syncSettingsControls();
      updateProfileDisplay();
    }

    // ---------- Реальное присутствие (heartbeat) ----------
    // Пока вкладка активна, раз в 20 секунд обновляем last_seen в профиле.
    // Если вкладку скрыли/закрыли, last_seen остаётся на моменте ухода:
    // через 1 минуту собеседник видит «отошёл», через 5 — «был(а) в сети ...».
    let presenceTimer = null;
    let presenceUiTimer = null;
    let presenceListenersBound = false;
    let lastPresencePing = 0;

    function presencePing(force) {
      if (typeof isLoggedIn !== 'undefined' && !isLoggedIn) return;
      const now = Date.now();
      if (!force && now - lastPresencePing < 15000) return;
      lastPresencePing = now;
      if (typeof myProfile !== 'undefined' && myProfile) myProfile.lastSeen = now;
      try {
        if (typeof liveBackend !== 'undefined' && liveBackend.isReady && liveBackend.isReady() && liveBackend.sendHeartbeat) {
          liveBackend.sendHeartbeat();
        }
      } catch (e) { }
    }

    function refreshPresenceUI() {
      try {
        if (typeof renderContacts === 'function') renderContacts();
        if (typeof updateChatHeaderPresence === 'function') updateChatHeaderPresence();
        if (typeof updateProfileDisplay === 'function' && typeof isLoggedIn !== 'undefined' && isLoggedIn) updateProfileDisplay();
      } catch (e) { }
    }

    function stopPresenceHeartbeat() {
      if (presenceTimer) { clearInterval(presenceTimer); presenceTimer = null; }
      if (presenceUiTimer) { clearInterval(presenceUiTimer); presenceUiTimer = null; }
      lastPresencePing = 0;
    }

    function startPresenceHeartbeat() {
      stopPresenceHeartbeat();
      presencePing(true);
      presenceTimer = setInterval(() => {
        if (document.visibilityState === 'visible') presencePing(false);
      }, 20000);
      presenceUiTimer = setInterval(() => {
        if (document.visibilityState === 'visible') refreshPresenceUI();
      }, 30000);
      if (!presenceListenersBound) {
        presenceListenersBound = true;
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            presencePing(true);
            refreshPresenceUI();
          } else {
            // Фиксируем момент ухода и больше не шлём heartbeat, пока вкладка скрыта.
            presencePing(true);
          }
        });
        window.addEventListener('beforeunload', () => { presencePing(true); });
        ['mousemove', 'keydown', 'touchstart', 'click'].forEach(evt => {
          window.addEventListener(evt, () => {
            if (document.visibilityState === 'visible') presencePing(false);
          }, { passive: true });
        });
      }
    }

    function saveNotificationSettings() {
      const desktopEl = document.getElementById('notif-desktop');
      const previewEl = document.getElementById('notif-preview');
      notificationSettings.desktop = desktopEl ? desktopEl.checked : true;
      notificationSettings.preview = previewEl ? previewEl.checked : true;
      persistSettings();
      playClick();
      if (typeof showToast === 'function') showToast('Настройки уведомлений сохранены');
      if (notificationSettings.desktop && 'Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().then(perm => {
          if (perm !== 'granted') {
            notificationSettings.desktop = false;
            if (desktopEl) desktopEl.checked = false;
            persistSettings();
          }
        }).catch(() => { });
      }
    }

    // Уведомление на рабочем столе о новом входящем сообщении.
    function notifyIncoming(contact, msg) {
      if (!notificationSettings.desktop || !contact || !msg) return;
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      if (document.hasFocus() && typeof activeId !== 'undefined' && activeId === contact.id) return;
      let body = 'Новое сообщение';
      if (notificationSettings.preview) {
        if (msg.type === 'text' || !msg.type) body = msg.text || 'Сообщение';
        else if (msg.type === 'audio') body = 'Голосовое сообщение';
        else if (msg.type === 'image') body = 'Фото';
        else if (msg.type === 'video') body = 'Видео';
        else if (msg.type === 'poll') body = 'Опрос';
        else if (msg.type === 'location') body = 'Геолокация';
        else body = 'Вложение';
        if (body.length > 120) body = body.slice(0, 117) + '…';
      }
      try {
        const opts = { body, tag: 'lm-' + contact.id };
        if (contact.avatar && contact.avatar.startsWith('http')) opts.icon = contact.avatar;
        const n = new Notification(contact.name || 'Live Messenger', opts);
        n.onclick = () => {
          try { window.focus(); } catch (e) { }
          if (typeof selectContact === 'function') selectContact(contact.id);
          n.close();
        };
        setTimeout(() => { try { n.close(); } catch (e) { } }, 6000);
      } catch (e) { }
    }

    function changeWallpaper(value) {
      appSettings.wallpaper = value;
      applyChatWallpaper();
      persistSettings();
      playClick();
      if (typeof showToast === 'function') showToast('Фон чата изменён');
    }

    function changeTextSize(size) {
      appSettings.textSize = size;
      applyChatTextSize();
      persistSettings();
      playClick();
      if (typeof showToast === 'function') showToast('Размер текста изменён');
    }

    function saveDataSettings() {
      const chk = (id, fallback) => { const el = document.getElementById(id); return el ? el.checked : fallback; };
      autoDownload.photo = chk('auto-photo', true);
      autoDownload.video = chk('auto-video', false);
      autoDownload.audio = chk('auto-audio', true);
      autoDownload.file = chk('auto-file', false);
      appSettings.autoDownload = Object.assign({}, autoDownload);
      persistSettings();
      playClick();
      if (typeof renderChat === 'function' && typeof activeId !== 'undefined' && activeId) renderChat();
      if (typeof showToast === 'function') showToast('Настройки сохранены');
    }

    async function terminateSessions() {
      const ok = typeof tgConfirm === 'function'
        ? await tgConfirm('Завершить все другие сессии? Это действие нельзя отменить.', { okText: 'Завершить', danger: true })
        : window.confirm('Завершить все другие сессии? Это действие нельзя отменить.');
      if (!ok) return;
      playClick();
      if (typeof liveBackend !== 'undefined' && liveBackend.isReady && liveBackend.isReady() && liveBackend.signOutOtherSessions) {
        const res = await liveBackend.signOutOtherSessions();
        if (res.ok) showToast('Все другие сессии завершены.');
        else showToast('Не удалось завершить сессии: ' + (res.error || 'неизвестная ошибка'));
      } else {
        showToast('Вы не подключены к Supabase — других активных сессий нет.');
      }
    }

    let userCounter = 2;
    function getNextUserName() {return 'User' + userCounter++;}
    let myProfile = {name: 'User1', phone: '+7 (000) 000-00-00', username: 'user1', loginKey: 'User1', role: 'User', bio: 'Welcome to the messenger!', avatar: defaultAvatarUrl, status: 'online', lastUsernameChange: 0, customStatus: '', birthday: '', lastSeen: Date.now(), lastSeenVisibility: 'all', whoCanMessage: 'all'};
    let contacts = [];
    let threads = {};
    let stories = [];
    let activeId = null;
    let avatarTarget = 'me';
    let currentEditContactId = null;
    let isHolding = false, isScreenSharing = false, isMicMuted = false;
    let pendingStoryImage = null;
    let callState = {active: false, contactId: null, seconds: 0, connectTimeout: null, timerInterval: null, ringInterval: null};
    let cameraStream = null, screenStream = null, cameraOn = false;
    let lastSentMsgId = null;
    let voiceRecorder = null, voiceChunks = [], voiceTimerInterval = null, voiceSeconds = 0;
    let voiceStream = null, voiceCancelled = false, voiceMime = '', voiceContactId = null;
    let contextTargetMsg = null;
    let replyToMsg = null;
    let editingMsg = null;
    let drafts = {};
    try { drafts = JSON.parse(localStorage.getItem('Live_drafts') || '{}') || {}; } catch (e) { drafts = {}; }
    let isSelectMode = false;
    let selectedMsgs = new Set();
    let botMediaRecorder = null;
    let botAudioChunks = [];

    const messagesEl = document.getElementById('messages');
    const inputEl = document.getElementById('message-input');
    const contactListEl = document.getElementById('contact-list');
    const chatTitleEl = document.getElementById('chat-title');
    const infoCloud = document.getElementById('info-cloud');
    const contactProfilePopup = document.getElementById('contact-profile-popup');
    const viewContactProfileBtn = document.getElementById('view-contact-profile-btn');
    const callBtn = document.getElementById('call-btn');
    const hiddenFileInput = document.getElementById('hidden-file-input');
    const storyFileInput = document.getElementById('story-file-input');
    const mediaInput = document.getElementById('media-input');
    const docInput = document.getElementById('doc-input');
    const statusMenu = document.getElementById('status-menu');
    const attachmentMenu = document.getElementById('attachmentMenu');
    const contextMenu = document.getElementById('contextMenu');
    const emojiPicker = document.getElementById('emojiPicker');
    const pinnedBanner = document.getElementById('pinnedBanner');
    const pinnedContent = document.getElementById('pinnedContent');
    const inputArea = document.getElementById('inputArea');
    const blockedNotice = document.getElementById('blockedNotice');

