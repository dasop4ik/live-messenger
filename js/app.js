    // Реальная видимая высота страницы: учитывает нижнюю/верхнюю панель браузера
    // и экранную клавиатуру (особенно важно для Chrome на Android).
    function updateAppViewportHeight() {
      const vv = window.visualViewport;
      const height = vv ? vv.height : window.innerHeight;
      const top = vv ? Math.max(0, vv.offsetTop) : 0;
      document.documentElement.style.setProperty('--app-height', Math.round(height) + 'px');
      document.documentElement.style.setProperty('--app-top', Math.round(top) + 'px');
    }

    function initViewportHeight() {
      updateAppViewportHeight();
      window.addEventListener('resize', updateAppViewportHeight);
      window.addEventListener('orientationchange', () => setTimeout(updateAppViewportHeight, 150));
      window.addEventListener('pageshow', updateAppViewportHeight);
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', updateAppViewportHeight);
        window.visualViewport.addEventListener('scroll', updateAppViewportHeight);
      }
      if (window.ResizeObserver) {
        try { new ResizeObserver(updateAppViewportHeight).observe(document.body); } catch (e) { }
      }
    }

    function minimizeWindow() {playClick(); document.getElementById('main-window').classList.toggle('minimized');}
    function maximizeWindow() {playClick(); document.getElementById('main-window').classList.toggle('maximized');}
    function closeWindow() {playClick(); document.getElementById('main-window').classList.add('hidden');}

    (function init() {
      initViewportHeight();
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
      // На телефоне клавиатура уменьшает видимую область. Поднимаем поле,
      // в которое печатают, чтобы его и кнопку под ним не закрывала клавиатура.
      const loginOverlay = document.getElementById('login-overlay');
      if (loginOverlay) {
        loginOverlay.addEventListener('focusin', e => {
          const el = e.target;
          if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;
          if (window.innerWidth > 768) return;
          setTimeout(() => {
            try { el.scrollIntoView({block: 'center', behavior: 'smooth'}); }
            catch (err) { try { el.scrollIntoView(); } catch (e2) {} }
          }, 300);
        });
      }
      document.getElementById('display-my-name').textContent = myProfile.name;
      document.getElementById('view-name').textContent = myProfile.name;
      initAppSettings();
      updateProfileDisplay(); renderContacts(); renderChat(); renderStories();
      if (typeof updateChatActionButton === 'function') updateChatActionButton();

      // Если в браузере сохранена сессия Supabase — сразу входим в мессенджер.
      if (liveBackend.isConfigured()) {
        restoreSupabaseSession().then(ok => {
          if (!ok) setTimeout(() => document.getElementById('login-username').focus(), 100);
        });
      } else {
        setTimeout(() => document.getElementById('login-username').focus(), 100);
      }
    })();
