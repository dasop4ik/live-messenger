    function ensureBotExists() {
      if (!contacts.find(c => c.id === botId)) {
        contacts.unshift({
          id: botId,
          name: 'Live Bot',
          phone: '+7 (000) 000-00-00',
          status: 'online',
          avatar: botAvatar,
          role: 'Bot',
          bio: 'Ваш личный помощник и тестировщик.',
          username: 'live_bot'
        });
        threads[botId] = [
          {who: 'them', author: 'Live Bot', text: 'Привет! Я бот для тестирования. Напиши мне сообщение или позвони!', time: getNowTime(), id: Date.now()}
        ];
      }
    }

    function saveRememberedLogin(username) {
      if (document.getElementById('login-remember').checked) {
        try {localStorage.setItem('Live_remembered_user', username);} catch (e) { }
      } else {
        try {localStorage.removeItem('Live_remembered_user');} catch (e) { }
      }
    }

    // Общий переход в интерфейс мессенджера после успешного входа/регистрации.
    function showAuthedUI() {
      document.getElementById('login-overlay').classList.add('hidden');
      document.getElementById('main-window').classList.remove('hidden');
      isLoggedIn = true;

      document.getElementById('display-my-name').textContent = myProfile.name;
      document.getElementById('view-name').textContent = myProfile.name;
      document.getElementById('view-username').textContent = '@' + myProfile.username;
      document.getElementById('view-phone').textContent = myProfile.phone;
      const viewStatus = document.getElementById('view-status');
      if (viewStatus) viewStatus.textContent = getStatusText(myProfile.status);
      document.getElementById('view-bio').textContent = myProfile.bio;
      document.getElementById('display-my-mood').textContent = getStatusText(myProfile.status);
      if (typeof syncPrivacyFromProfile === 'function') syncPrivacyFromProfile();

      ensureBotExists();
      if (typeof ensureSavedContact === 'function') ensureSavedContact();
      if (typeof initCallSignaling === 'function') initCallSignaling();
      if (typeof startPresenceHeartbeat === 'function') startPresenceHeartbeat();
      updateProfileDisplay(); renderStories(); renderContacts(); renderChat();

      const dot = document.getElementById('my-status-dot');
      if (dot) {dot.classList.add('pop'); setTimeout(() => dot.classList.remove('pop'), 500);}
    }

    // В меню входа выбор статуса убран: при входе сохраняется статус профиля,
    // а новый аккаунт создаётся со статусом «В сети».
    function selectLoginStatus(status) {
      selectedLoginStatus = 'online';
    }

    // Приводит российские номера к единому виду +7XXXXXXXXXX, чтобы один и тот же
    // номер можно было вводить в любом формате при регистрации и входе.
    function normalizePhone(raw) {
      const trimmed = String(raw || '').trim();
      if (!trimmed) return '';
      if (!/^[+\d][\d\s()\-]+$/.test(trimmed)) return trimmed;
      const digits = trimmed.replace(/\D/g, '');
      if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) return '+7' + digits.slice(1);
      if (digits.length === 10) return '+7' + digits;
      if (digits.length >= 7) return '+' + digits;
      return trimmed;
    }

    function setAuthBtnBusy(btn, busy, busyText) {
      if (!btn) return;
      if (busy) {
        if (!btn.dataset.label) btn.dataset.label = btn.textContent;
        btn.disabled = true;
        btn.textContent = busyText;
      } else {
        btn.disabled = false;
        if (btn.dataset.label) btn.textContent = btn.dataset.label;
      }
    }

    // Защита от «зависшего» запроса к Supabase: по таймауту показываем ошибку,
    // а не оставляем кнопку в бесконечном состоянии загрузки.
    function withTimeout(promise, ms, message) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(message || 'Сервер не отвечает. Проверьте интернет и попробуйте ещё раз.')), ms);
        Promise.resolve(promise).then(
          value => { clearTimeout(timer); resolve(value); },
          err => { clearTimeout(timer); reject(err); }
        );
      });
    }

    function showRegisterView() {
      playClick();
      document.getElementById('login-view').style.display = 'none';
      document.getElementById('register-view').style.display = 'block';
      document.getElementById('login-tagline').textContent = 'Создать аккаунт · Sign up';
      ['gh-error', 'gg-error', 'phone-error'].forEach(id => {const el = document.getElementById(id); if (el) el.classList.remove('show');});
    }
    function showLoginView() {
      playClick();
      document.getElementById('login-view').style.display = 'block';
      document.getElementById('register-view').style.display = 'none';
      document.getElementById('login-tagline').textContent = 'Вход в аккаунт · Sign in';
    }
    function isValidUsername(u) {
      return /^[a-zA-Z0-9_-]+$/.test(u);
    }

    function isUsernameTaken(username, excludeLoginKey, excludePhone) {
      const lower = username.toLowerCase();
      const udb = getUserDatabase();
      for (const key in udb) {
        if (key === excludeLoginKey) continue;
        const stored = (udb[key].username || key).toLowerCase();
        if (stored === lower) return true;
      }
      const mdb = getMessengerDB();
      for (const phone in mdb) {
        if (excludePhone && phone === excludePhone) continue;
        if (mdb[phone].username && mdb[phone].username.toLowerCase() === lower) return true;
      }
      return false;
    }

    function switchRegTab(tab, el) {
      playClick();
      document.querySelectorAll('.register-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.register-section').forEach(s => s.classList.remove('active'));
      el.classList.add('active');
      const sec = document.getElementById('reg-section-' + tab);
      sec.classList.add('active');
      sec.style.animation = 'none';
      sec.offsetHeight;
      sec.style.animation = '';
    }

    async function doLogin() {
      const usernameInput = document.getElementById('login-username');
      const passwordInput = document.getElementById('login-password');
      const errEl = document.getElementById('login-error');
      const btn = document.querySelector('#login-view .signin-btn');

      const username = usernameInput.value.trim();
      const password = passwordInput.value;

      usernameInput.classList.remove('input-error');
      passwordInput.classList.remove('input-error');
      errEl.classList.remove('show');

      let hasEmpty = false;
      if (!username) {usernameInput.classList.add('input-error'); hasEmpty = true;}
      if (!password) {passwordInput.classList.add('input-error'); hasEmpty = true;}

      if (hasEmpty) {
        errEl.textContent = 'Заполните все поля: логин и пароль';
        errEl.classList.add('show'); return;
      }

      setAuthBtnBusy(btn, true, 'Вход…');
      try {
        // --- Supabase Auth ---
        if (liveBackend.isConfigured()) {
          let remoteError = '';
          try {
            const result = await withTimeout(liveBackend.signIn(username, password), 25000);
            if (result.ok) {
              liveBackend.applyProfile(result.profile);
              saveRememberedLogin(username);
              ensureBotExists();
              try { await withTimeout(liveBackend.afterLogin(), 20000); } catch (e) { console.warn('afterLogin', e); }
              showAuthedUI();
              playConnectSound();
              if (typeof showToast === 'function') showToast('Вы вошли как ' + myProfile.name);
              return;
            }
            remoteError = result.error;
          } catch (e) {
            remoteError = e.message || String(e);
          }

          // Если аккаунт был создан в локальном режиме (демо или до подключения
          // Supabase), разрешаем войти по локальной базе.
          const localDb = getUserDatabase();
          const normKey = normalizePhone(username);
          const localKey = localDb[username] ? username : (localDb[normKey] ? normKey : null);
          const localAccount = localKey ? localDb[localKey] : null;
          if (!(localAccount && localAccount.password === password)) {
            usernameInput.classList.add('input-error');
            errEl.textContent = (remoteError || 'Неверный логин или пароль');
            errEl.classList.add('show');
            return;
          }
        }

        // --- Локальный режим (localStorage) ---
        const db = getUserDatabase();
        const normKey = normalizePhone(username);
        const loginKey = db[username] ? username : (db[normKey] ? normKey : username);
        const account = db[loginKey];

        if (!account) {
          usernameInput.classList.add('input-error');
          errEl.textContent = 'Аккаунт «' + username + '» не найден. Зарегистрируйтесь.';
          errEl.classList.add('show'); return;
        }

        if (account.password !== password) {
          passwordInput.classList.add('input-error');
          errEl.textContent = 'Неверный пароль';
          errEl.classList.add('show'); return;
        }

        errEl.classList.remove('show');
        playClick();

        myProfile.id = undefined;
        myProfile.name = account.displayName || loginKey;
        myProfile.status = 'online';
        myProfile.loginKey = loginKey;
        myProfile.username = account.username || loginKey.toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'user';
        myProfile.lastUsernameChange = account.lastUsernameChange || 0;

        if (account.type === 'phone') {
          myProfile.phone = loginKey;
        }

        saveRememberedLogin(loginKey);
        showAuthedUI();
        if (typeof showToast === 'function') showToast('Вы вошли как ' + myProfile.name);
      } finally {
        setAuthBtnBusy(btn, false);
      }
    }

    async function registerWithPhone() {
      const rawPhone = document.getElementById('phone-reg-number').value.trim();
      const phone = normalizePhone(rawPhone);
      const name = document.getElementById('phone-reg-name').value.trim();
      const username = document.getElementById('phone-reg-username').value.trim();
      const password = document.getElementById('phone-reg-password').value;
      const errEl = document.getElementById('phone-error');
      const btn = document.querySelector('#reg-section-phone .signin-btn');
      errEl.classList.remove('show');

      if (!rawPhone) {errEl.textContent = 'Введите номер телефона'; errEl.classList.add('show'); return;}
      if (phone.replace(/\D/g, '').length < 10) {errEl.textContent = 'Введите корректный номер телефона'; errEl.classList.add('show'); return;}
      if (!name) {errEl.textContent = 'Введите имя'; errEl.classList.add('show'); return;}
      if (!username) {errEl.textContent = 'Введите username'; errEl.classList.add('show'); return;}
      if (!isValidUsername(username)) {errEl.textContent = 'Username: только буквы, цифры, _ и -'; errEl.classList.add('show'); return;}
      if (isUsernameTaken(username)) {errEl.textContent = 'Этот username уже занят'; errEl.classList.add('show'); return;}
      if (!password || password.length < 6) {errEl.textContent = 'Пароль должен быть не менее 6 символов'; errEl.classList.add('show'); return;}

      const db = getUserDatabase();
      if (db[phone] && !liveBackend.isConfigured()) {errEl.textContent = 'Аккаунт с таким номером уже существует'; errEl.classList.add('show'); return;}

      const avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=00aff0&color=fff&size=128&bold=true`;
      const bio = 'Привет! Я использую Live Messenger.';
      const lastUsernameChange = Date.now();

      setAuthBtnBusy(btn, true, 'Регистрация…');
      try {
        if (liveBackend.isConfigured()) {
          const res = await withTimeout(liveBackend.signUp({
            loginKey: phone, password, displayName: name, username, phone,
            avatar, role: 'User', bio, status: 'online', lastUsernameChange
          }), 30000);
          if (!res.ok) {errEl.textContent = res.error; errEl.classList.add('show'); return;}
          liveBackend.applyProfile(res.profile);
          ensureBotExists();
          try { await withTimeout(liveBackend.afterLogin(), 20000); } catch (e) { console.warn('afterLogin', e); }
          showAuthedUI();
          playConnectSound(); playClick();
          if (typeof showToast === 'function') showToast('Аккаунт создан. Добро пожаловать, ' + myProfile.name + '!');
          return;
        }

        myProfile.lastUsernameChange = lastUsernameChange;
        saveUserToDatabase(phone, password, name, 'phone', username, myProfile.lastUsernameChange);
        saveMessengerContact(phone, name, avatar, username);

        myProfile.id = undefined;
        myProfile.name = name;
        myProfile.phone = phone;
        myProfile.username = username;
        myProfile.loginKey = phone;
        myProfile.avatar = avatar;
        myProfile.role = 'User';
        myProfile.bio = bio;
        myProfile.status = 'online';

        ensureBotExists();
        showAuthedUI();
        playConnectSound();
        playClick();
        if (typeof showToast === 'function') showToast('Аккаунт создан. Добро пожаловать, ' + myProfile.name + '!');
      } catch (e) {
        errEl.textContent = liveBackend.isConfigured() ? liveBackend.translateError(e && e.message ? e.message : String(e)) : (e && e.message ? e.message : String(e));
        errEl.classList.add('show');
      } finally {
        setAuthBtnBusy(btn, false);
      }
    }

    async function registerWithGitHub() {
      const ghLogin = document.getElementById('gh-username').value.trim();
      const dispUsername = document.getElementById('gh-display-username').value.trim();
      const password = document.getElementById('gh-password').value;
      const errEl = document.getElementById('gh-error');
      const btn = document.querySelector('#reg-section-gh .gh-btn');
      errEl.classList.remove('show');

      if (!ghLogin) {errEl.textContent = 'Введите GitHub username'; errEl.classList.add('show'); return;}
      if (!dispUsername) {errEl.textContent = 'Введите username в мессенджере'; errEl.classList.add('show'); return;}
      if (!isValidUsername(dispUsername)) {errEl.textContent = 'Username: только буквы, цифры, _ и -'; errEl.classList.add('show'); return;}
      if (isUsernameTaken(dispUsername)) {errEl.textContent = 'Этот username уже занят'; errEl.classList.add('show'); return;}
      if (!password || password.length < 6) {errEl.textContent = 'Пароль должен быть не менее 6 символов'; errEl.classList.add('show'); return;}

      const db = getUserDatabase();
      if (db[ghLogin] && !liveBackend.isConfigured()) {errEl.textContent = 'Аккаунт уже существует. Войдите.'; errEl.classList.add('show'); return;}

      playClick();
      setAuthBtnBusy(btn, true, 'Регистрация…');
      try {
        // Пытаемся получить имя и аватар через GitHub API, но если API недоступен
        // или превышен лимит запросов — регистрация всё равно продолжится.
        let ghName = ghLogin;
        let ghAvatar = `https://github.com/${encodeURIComponent(ghLogin)}.png?size=128`;
        let ghBio = '';
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 5000);
          const res = await fetch(`https://api.github.com/users/${encodeURIComponent(ghLogin)}`, {signal: ctrl.signal});
          clearTimeout(timer);
          if (res.ok) {
            const data = await res.json();
            ghName = data.name || data.login || ghLogin;
            ghAvatar = data.avatar_url || ghAvatar;
            ghBio = data.bio || '';
          } else if (res.status === 404) {
            throw new Error('Пользователь GitHub не найден');
          }
        } catch (ghErr) {
          if (ghErr && ghErr.message === 'Пользователь GitHub не найден') throw ghErr;
          // Сеть/лимит GitHub API — используем данные, введённые пользователем.
        }

        const profile = {
          name: ghName,
          username: dispUsername,
          loginKey: ghLogin,
          avatar: ghAvatar,
          phone: '+7 (000) 000-00-00',
          role: 'GitHub User',
          bio: ghBio || 'Привет! Я использую Live Messenger.',
          status: 'online',
          lastUsernameChange: Date.now()
        };

        if (liveBackend.isConfigured()) {
          const reg = await withTimeout(liveBackend.signUp({
            loginKey: ghLogin, password, displayName: profile.name, username: dispUsername,
            phone: profile.phone, avatar: profile.avatar, role: profile.role, bio: profile.bio,
            status: 'online', lastUsernameChange: profile.lastUsernameChange
          }), 30000);
          if (!reg.ok) {errEl.textContent = reg.error; errEl.classList.add('show'); return;}
          liveBackend.applyProfile(reg.profile);
          ensureBotExists();
          try { await withTimeout(liveBackend.afterLogin(), 20000); } catch (e) { console.warn('afterLogin', e); }
          showAuthedUI();
          playConnectSound();
          if (typeof showToast === 'function') showToast('Аккаунт создан. Добро пожаловать, ' + myProfile.name + '!');
          return;
        }

        Object.assign(myProfile, profile);
        saveUserToDatabase(ghLogin, password, myProfile.name, 'oauth', dispUsername, myProfile.lastUsernameChange);
        ensureBotExists();
        showAuthedUI();
        playConnectSound();
        if (typeof showToast === 'function') showToast('Аккаунт создан. Добро пожаловать, ' + myProfile.name + '!');
      } catch (err) {
        errEl.textContent = (err && err.message) ? err.message : String(err);
        errEl.classList.add('show');
      } finally {
        setAuthBtnBusy(btn, false);
      }
    }

    async function registerWithGoogle() {
      const email = document.getElementById('gg-email').value.trim();
      const username = document.getElementById('gg-username').value.trim();
      const password = document.getElementById('gg-password').value;
      const errEl = document.getElementById('gg-error');
      const btn = document.querySelector('#reg-section-gg .gg-btn');
      errEl.classList.remove('show');

      if (!email || !email.includes('@')) {errEl.textContent = 'Введите корректный Google Email'; errEl.classList.add('show'); return;}
      if (!username) {errEl.textContent = 'Введите username'; errEl.classList.add('show'); return;}
      if (!isValidUsername(username)) {errEl.textContent = 'Username: только буквы, цифры, _ и -'; errEl.classList.add('show'); return;}
      if (isUsernameTaken(username)) {errEl.textContent = 'Этот username уже занят'; errEl.classList.add('show'); return;}
      if (!password || password.length < 6) {errEl.textContent = 'Пароль должен быть не менее 6 символов'; errEl.classList.add('show'); return;}

      const db = getUserDatabase();
      if (db[email] && !liveBackend.isConfigured()) {errEl.textContent = 'Аккаунт уже существует. Войдите.'; errEl.classList.add('show'); return;}

      playClick();
      const name = email.split('@')[0];
      const capitalizedName = name.charAt(0).toUpperCase() + name.slice(1);
      const avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(capitalizedName)}&background=4285F4&color=fff&size=128&bold=true`;
      const bio = 'Привет! Я использую Live Messenger.';
      const lastUsernameChange = Date.now();

      setAuthBtnBusy(btn, true, 'Регистрация…');
      try {
        if (liveBackend.isConfigured()) {
          const res = await withTimeout(liveBackend.signUp({
            loginKey: email, password, displayName: capitalizedName, username,
            phone: '+7 (000) 000-00-00', avatar, role: 'Google User', bio,
            status: 'online', lastUsernameChange
          }), 30000);
          if (!res.ok) {errEl.textContent = res.error; errEl.classList.add('show'); return;}
          liveBackend.applyProfile(res.profile);
          ensureBotExists();
          try { await withTimeout(liveBackend.afterLogin(), 20000); } catch (e) { console.warn('afterLogin', e); }
          showAuthedUI();
          playConnectSound();
          if (typeof showToast === 'function') showToast('Аккаунт создан. Добро пожаловать, ' + myProfile.name + '!');
          return;
        }

        myProfile.id = undefined;
        myProfile.name = capitalizedName;
        myProfile.username = username;
        myProfile.loginKey = email;
        myProfile.avatar = avatar;
        myProfile.phone = '+7 (000) 000-00-00';
        myProfile.role = 'Google User';
        myProfile.bio = bio;
        myProfile.status = 'online';
        myProfile.lastUsernameChange = lastUsernameChange;
        saveUserToDatabase(email, password, myProfile.name, 'oauth', username, myProfile.lastUsernameChange);
        ensureBotExists();
        showAuthedUI();
        playConnectSound();
        if (typeof showToast === 'function') showToast('Аккаунт создан. Добро пожаловать, ' + myProfile.name + '!');
      } catch (e) {
        errEl.textContent = liveBackend.isConfigured() ? liveBackend.translateError(e && e.message ? e.message : String(e)) : (e && e.message ? e.message : String(e));
        errEl.classList.add('show');
      } finally {
        setAuthBtnBusy(btn, false);
      }
    }

    async function logout() {
      const ok = typeof tgConfirm === 'function'
        ? await tgConfirm('Выйти из аккаунта?', { okText: 'Выйти', danger: true })
        : window.confirm('Выйти из аккаунта?');
      if (!ok) return;
      playClick(); isLoggedIn = false; closeModal('modal-settings');
      document.body.classList.remove('mobile-chat-open');
      if (typeof stopPresenceHeartbeat === 'function') stopPresenceHeartbeat();
      if (typeof cleanupCalls === 'function') cleanupCalls();
      if (liveBackend.isConfigured()) await liveBackend.signOut();
      myProfile.id = undefined;
      document.getElementById('main-window').classList.add('hidden');
      document.getElementById('login-overlay').classList.remove('hidden');
      document.getElementById('login-password').value = '';
      document.getElementById('login-password').focus(); showLoginView();
      const mw = document.getElementById('main-window');
      mw.classList.remove('maximized', 'minimized', 'hidden'); mw.classList.add('hidden');
      document.getElementById('login-username').classList.remove('input-error');
      document.getElementById('login-password').classList.remove('input-error');
      document.getElementById('login-error').classList.remove('show');
      // Очищаем поля регистрации, чтобы после выхода не оставались данные
      // предыдущего аккаунта (иначе легко случайно ввести склеенный номер).
      ['phone-reg-number', 'phone-reg-name', 'phone-reg-username', 'phone-reg-password',
        'gh-username', 'gh-display-username', 'gh-password',
        'gg-email', 'gg-username', 'gg-password'].forEach(id => {
        const el = document.getElementById(id);
        if (el) { el.value = ''; el.classList.remove('input-error'); }
      });
      contacts = [];
      threads = {};
      activeId = null;
      unreadCounts = {};
      mutedContacts.clear();
      blockedContacts.clear();
      archivedContacts.clear();
      if (typeof hiddenMessages !== 'undefined' && hiddenMessages) hiddenMessages.clear();
      pinnedMessages = {};
      drafts = {};
      if (typeof inputEl !== 'undefined') inputEl.value = '';
      if (typeof updateChatActionButton === 'function') updateChatActionButton();
      try { localStorage.removeItem('Live_drafts'); } catch (e) { }
      if (typeof hideTypingIndicator === 'function') hideTypingIndicator();
      if (typeof showToast === 'function') showToast('Вы вышли из аккаунта');
    }

    // Восстановление сессии Supabase при открытии страницы.
    async function restoreSupabaseSession() {
      if (!liveBackend.isConfigured()) return false;
      try {
        const profile = await liveBackend.restoreSession();
        if (!profile) return false;
        ensureBotExists();
        showAuthedUI();
        return true;
      } catch (e) {
        console.warn('restore session failed', e);
        return false;
      }
    }
