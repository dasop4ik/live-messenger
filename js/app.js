    function minimizeWindow() {playClick(); document.getElementById('main-window').classList.toggle('minimized');}
    function maximizeWindow() {playClick(); document.getElementById('main-window').classList.toggle('maximized');}
    function closeWindow() {playClick(); document.getElementById('main-window').classList.add('hidden');}

    (function init() {
      try {
        const saved = localStorage.getItem('Live_remembered_user');
        if (saved) {document.getElementById('login-username').value = saved; document.getElementById('login-remember').checked = true;}
      } catch (e) { }
      ['login-username', 'login-password'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
          el.addEventListener('input', function () {this.classList.remove('input-error'); const err = document.getElementById('login-error'); if (err) err.classList.remove('show');});
          el.addEventListener('focus', function () {this.classList.remove('input-error');});
        }
      });
      ['login-username', 'login-password'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('keydown', e => {if (e.key === 'Enter') {e.preventDefault(); doLogin();} });
      });
      document.getElementById('display-my-name').textContent = myProfile.name;
      document.getElementById('view-name').textContent = myProfile.name;
      initAppSettings();
      updateProfileDisplay(); renderContacts(); renderChat(); renderStories();

      // Если в браузере сохранена сессия Supabase — сразу входим в мессенджер.
      if (liveBackend.isConfigured()) {
        restoreSupabaseSession().then(ok => {
          if (!ok) setTimeout(() => document.getElementById('login-username').focus(), 100);
        });
      } else {
        setTimeout(() => document.getElementById('login-username').focus(), 100);
      }
    })();
