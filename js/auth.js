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
      updateProfileDisplay(); renderStories(); renderContacts(); renderChat();

      const dot = document.getElementById('my-status-dot');
      if (dot) {dot.classList.add('pop'); setTimeout(() => dot.classList.remove('pop'), 500);}
    }

    function selectLoginStatus(status, el) {
      selectedLoginStatus = status;
      document.querySelectorAll('.status-option').forEach(o => o.classList.remove('active'));
      el.classList.add('active');
      playClick();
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

      // --- Supabase Auth ---
      if (liveBackend.isConfigured()) {
        let remoteError = '';
        try {
          const result = await liveBackend.signIn(username, password);
          if (result.ok) {
            liveBackend.applyProfile(result.profile);
            myProfile.status = selectedLoginStatus;
            saveRememberedLogin(username);
            ensureBotExists();
            await liveBackend.afterLogin();
            showAuthedUI();
            liveBackend.updateProfile({status: selectedLoginStatus}).then(res => {
              if (res && res.ok && res.profile) {
                liveBackend.applyProfile(res.profile);
                if (typeof updateProfileDisplay === 'function') updateProfileDisplay();
                if (typeof renderContacts === 'function') renderContacts();
                if (typeof renderChat === 'function') renderChat();
              }
            }).catch(() => { });
            playConnectSound();
            return;
          }
          remoteError = result.error;
        } catch (e) {
          remoteError = e.message || String(e);
        }

        // Если аккаунт был создан в локальном режиме (демо или до подключения
        // Supabase), разрешаем войти по локальной базе.
        const localAccount = getUserDatabase()[username];
        if (!(localAccount && localAccount.password === password)) {
          usernameInput.classList.add('input-error');
          errEl.textContent = (remoteError || 'Неверный логин или пароль');
          errEl.classList.add('show');
          return;
        }
      }

      // --- Локальный режим (localStorage) ---
      const db = getUserDatabase();
      const account = db[username];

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
      myProfile.name = account.displayName || username;
      myProfile.status = selectedLoginStatus;
      myProfile.loginKey = username;
      myProfile.username = account.username || username.toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'user';
      myProfile.lastUsernameChange = account.lastUsernameChange || 0;

      if (db[username] && db[username].type === 'phone') {
        myProfile.phone = username;
      }

      saveRememberedLogin(username);
      showAuthedUI();
    }

    async function registerWithPhone() {
      const phone = document.getElementById('phone-reg-number').value.trim();
      const name = document.getElementById('phone-reg-name').value.trim();
      const username = document.getElementById('phone-reg-username').value.trim();
      const password = document.getElementById('phone-reg-password').value;
      const errEl = document.getElementById('phone-error');
      errEl.classList.remove('show');

      if (!phone) {errEl.textContent = 'Введите номер телефона'; errEl.classList.add('show'); return;}
      if (!name) {errEl.textContent = 'Введите имя'; errEl.classList.add('show'); return;}
      if (!username) {errEl.textContent = 'Введите username'; errEl.classList.add('show'); return;}
      if (!isValidUsername(username)) {errEl.textContent = 'Username: только буквы, цифры, _ и -'; errEl.classList.add('show'); return;}
      if (isUsernameTaken(username)) {errEl.textContent = 'Этот username уже занят'; errEl.classList.add('show'); return;}
      if (!password || password.length < 6) {errEl.textContent = 'Пароль должен быть не менее 6 символов'; errEl.classList.add('show'); return;}

      const db = getUserDatabase();
      if (db[phone] && !liveBackend.isConfigured()) {errEl.textContent = 'Аккаунт с таким номером уже существует'; errEl.classList.add('show'); return;}

      const avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=00aff0&color=fff&size=128&bold=true`;
      const bio = 'Привет! Я использую Live Messenger Messenger.';
      const lastUsernameChange = Date.now();

      if (liveBackend.isConfigured()) {
        const res = await liveBackend.signUp({
          loginKey: phone, password, displayName: name, username, phone,
          avatar, role: 'User', bio, status: selectedLoginStatus, lastUsernameChange
        });
        if (!res.ok) {errEl.textContent = res.error; errEl.classList.add('show'); return;}
        liveBackend.applyProfile(res.profile);
        myProfile.status = selectedLoginStatus;
        ensureBotExists();
        await liveBackend.afterLogin();
        showAuthedUI();
        playConnectSound(); playClick();
        return;
      }

      myProfile.lastUsernameChange = lastUsernameChange;
      saveUserToDatabase(phone, password, name, 'phone', username, myProfile.lastUsernameChange);
      saveMessengerContact(phone, name, avatar, username);

      myProfile.name = name;
      myProfile.phone = phone;
      myProfile.username = username;
      myProfile.loginKey = phone;
      myProfile.avatar = avatar;
      myProfile.role = 'User';
      myProfile.bio = bio;
      myProfile.status = selectedLoginStatus;

      showAuthedUI();
      playConnectSound();
      playClick();
    }

    async function registerWithGitHub() {
      const ghLogin = document.getElementById('gh-username').value.trim();
      const dispUsername = document.getElementById('gh-display-username').value.trim();
      const password = document.getElementById('gh-password').value;
      const errEl = document.getElementById('gh-error');
      errEl.classList.remove('show');

      if (!ghLogin) {errEl.textContent = 'Введите GitHub username'; errEl.classList.add('show'); return;}
      if (!dispUsername) {errEl.textContent = 'Введите username в мессенджере'; errEl.classList.add('show'); return;}
      if (!isValidUsername(dispUsername)) {errEl.textContent = 'Username: только буквы, цифры, _ и -'; errEl.classList.add('show'); return;}
      if (isUsernameTaken(dispUsername)) {errEl.textContent = 'Этот username уже занят'; errEl.classList.add('show'); return;}
      if (!password || password.length < 6) {errEl.textContent = 'Пароль должен быть не менее 6 символов'; errEl.classList.add('show'); return;}

      const db = getUserDatabase();
      if (db[ghLogin] && !liveBackend.isConfigured()) {errEl.textContent = 'Аккаунт уже существует. Войдите.'; errEl.classList.add('show'); return;}

      playClick();
      try {
        const res = await fetch(`https://api.github.com/users/${encodeURIComponent(ghLogin)}`);
        if (!res.ok) {if (res.status === 404) throw new Error('Пользователь GitHub не найден'); throw new Error('Ошибка запроса к GitHub');}
        const data = await res.json();

        const profile = {
          name: data.name || data.login,
          username: dispUsername,
          loginKey: ghLogin,
          avatar: data.avatar_url,
          phone: '+7 (000) 000-00-00',
          role: 'GitHub User',
          bio: data.bio || 'Привет! Я использую Live Messenger Messenger.',
          status: selectedLoginStatus,
          lastUsernameChange: Date.now()
        };

        if (liveBackend.isConfigured()) {
          const reg = await liveBackend.signUp({
            loginKey: ghLogin, password, displayName: profile.name, username: dispUsername,
            phone: profile.phone, avatar: profile.avatar, role: profile.role, bio: profile.bio,
            status: selectedLoginStatus, lastUsernameChange: profile.lastUsernameChange
          });
          if (!reg.ok) {errEl.textContent = reg.error; errEl.classList.add('show'); return;}
          liveBackend.applyProfile(reg.profile);
          myProfile.status = selectedLoginStatus;
          ensureBotExists();
          await liveBackend.afterLogin();
          showAuthedUI();
          playConnectSound();
          return;
        }

        Object.assign(myProfile, profile);
        saveUserToDatabase(ghLogin, password, myProfile.name, 'oauth', dispUsername, myProfile.lastUsernameChange);
        showAuthedUI();
        playConnectSound();
      } catch (err) {errEl.textContent = err.message; errEl.classList.add('show');}
    }

    async function registerWithGoogle() {
      const email = document.getElementById('gg-email').value.trim();
      const username = document.getElementById('gg-username').value.trim();
      const password = document.getElementById('gg-password').value;
      const errEl = document.getElementById('gg-error');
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
      const bio = 'Привет! Я использую Live Messenger Messenger.';
      const lastUsernameChange = Date.now();

      if (liveBackend.isConfigured()) {
        const res = await liveBackend.signUp({
          loginKey: email, password, displayName: capitalizedName, username,
          phone: '+7 (000) 000-00-00', avatar, role: 'Google User', bio,
          status: selectedLoginStatus, lastUsernameChange
        });
        if (!res.ok) {errEl.textContent = res.error; errEl.classList.add('show'); return;}
        liveBackend.applyProfile(res.profile);
        myProfile.status = selectedLoginStatus;
        ensureBotExists();
        await liveBackend.afterLogin();
        showAuthedUI();
        playConnectSound();
        return;
      }

      myProfile.name = capitalizedName;
      myProfile.username = username;
      myProfile.loginKey = email;
      myProfile.avatar = avatar;
      myProfile.phone = '+7 (000) 000-00-00';
      myProfile.role = 'Google User';
      myProfile.bio = bio;
      myProfile.status = selectedLoginStatus;
      myProfile.lastUsernameChange = lastUsernameChange;
      saveUserToDatabase(email, password, myProfile.name, 'oauth', username, myProfile.lastUsernameChange);
      showAuthedUI();
      playConnectSound();
    }

    async function logout() {
      if (!confirm('Выйти из аккаунта?')) return;
      playClick(); isLoggedIn = false; closeModal('modal-settings');
      document.body.classList.remove('mobile-chat-open');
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
      pinnedMessages = {};
      drafts = {};
      if (typeof inputEl !== 'undefined') inputEl.value = '';
      if (typeof updateChatActionButton === 'function') updateChatActionButton();
      try { localStorage.removeItem('Live_drafts'); } catch (e) { }
      if (typeof hideTypingIndicator === 'function') hideTypingIndicator();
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
