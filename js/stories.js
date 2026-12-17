    // --- Просмотренные истории (зелёное кольцо — есть новые, серое — просмотрено) ---
    let viewedStoryIds = new Set();
    try {
      const arr = JSON.parse(localStorage.getItem('Live_viewed_stories') || '[]');
      if (Array.isArray(arr)) viewedStoryIds = new Set(arr.map(String));
    } catch (e) { }

    function persistViewedStories() {
      try {
        let arr = Array.from(viewedStoryIds);
        if (arr.length > 600) {
          arr = arr.slice(-600);
          viewedStoryIds = new Set(arr);
        }
        localStorage.setItem('Live_viewed_stories', JSON.stringify(arr));
      } catch (e) { }
    }

    function markStoryViewed(id) {
      if (!id) return;
      id = String(id);
      if (viewedStoryIds.has(id)) return;
      viewedStoryIds.add(id);
      persistViewedStories();
    }

    function isStoryViewed(id) {
      return viewedStoryIds.has(String(id));
    }

    // --- Лайки историй (как сердечко в Telegram) ---
    let likedStoryIds = new Set();
    try {
      const arr = JSON.parse(localStorage.getItem('Live_story_likes') || '[]');
      if (Array.isArray(arr)) likedStoryIds = new Set(arr.map(String));
    } catch (e) { }

    function persistLikedStories() {
      try {
        let arr = Array.from(likedStoryIds);
        if (arr.length > 600) {
          arr = arr.slice(-600);
          likedStoryIds = new Set(arr);
        }
        localStorage.setItem('Live_story_likes', JSON.stringify(arr));
      } catch (e) { }
    }

    function isStoryLiked(id) {
      return likedStoryIds.has(String(id));
    }

    function updateStoryLikeButton(story) {
      const btn = document.getElementById('story-like-btn');
      if (!btn) return;
      const liked = Boolean(story && isStoryLiked(story.id));
      btn.classList.toggle('liked', liked);
      const label = liked ? 'Убрать лайк' : 'Поставить лайк';
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.setAttribute('aria-pressed', liked ? 'true' : 'false');
    }

    const STORY_RING_UNSEEN = '#4cd964';
    const STORY_RING_SEEN = 'rgba(142, 142, 147, .55)';

    function storyRingStyle(list) {
      if (!Array.isArray(list) || !list.length) return '';
      if (list.length > 1) {
        const segments = [];
        const gap = 10;
        const n = list.length;
        for (let i = 0; i < n; i++) {
          const start = (i * 360) / n;
          const end = ((i + 1) * 360) / n - gap;
          const color = isStoryViewed(list[i].id) ? STORY_RING_SEEN : STORY_RING_UNSEEN;
          segments.push(`${color} ${start}deg ${end}deg, transparent ${end}deg ${((i + 1) * 360) / n}deg`);
        }
        return `background: conic-gradient(from 0deg, ${segments.join(', ')}); border: none; padding: 3px;`;
      }
      const color = isStoryViewed(list[0].id) ? STORY_RING_SEEN : STORY_RING_UNSEEN;
      return `background: transparent; border: 2px solid ${color}; padding: 0;`;
    }

    function openMyStoryOrAdd() {
      const mine = stories.filter(s => s.mine || s.author === myProfile.name).slice().reverse();
      if (mine.length) openStoryViewer(mine, 0);
      else openAddStoryModal();
    }

    function storyFirstName(name) {
      return String(name || '').trim().split(/\s+/)[0] || 'История';
    }

    function renderStories() {
      const bar = document.getElementById('stories-bar');
      if (!bar) return;
      const dayAgo = Date.now() - 24 * 3600 * 1000;
      // Показываем только свои истории и истории контактов. В облачном
      // режиме доступ дополнительно ограничен RLS на сервере (stories_select):
      // история видна автору и тем, кто есть в контактах автора.
      stories = stories.filter(s => {
        if (!(s.timestamp > dayAgo)) return false;
        if (s.mine || s.author === myProfile.name) return true;
        return contacts.some(c => !c.isGroup && (c.name === s.author || (s.username && c.username === s.username)));
      });

      const myStories = stories.filter(s => s.mine || s.author === myProfile.name);
      const myRing = myStories.length ? storyRingStyle(myStories) : '';
      bar.innerHTML = `
        <div class="story-item my-story" onclick="openMyStoryOrAdd()" title="${myStories.length ? 'Открыть мою историю' : 'Добавить историю'}">
          <div class="story-avatar" id="my-story-avatar" style="${myRing}">
            <div style="width:100%; height:100%; border-radius:50%; overflow:hidden; border:2px solid var(--bg-sidebar); background: var(--bg-sidebar);">${renderAvatar(myProfile.avatar)}</div>
          </div>
          <div class="story-name" data-i18n="my_story">${translations[currentLang].my_story}</div>
          <span class="my-story-add" onclick="event.stopPropagation(); openAddStoryModal()" title="Добавить историю" aria-label="Добавить историю">${ic('plus')}</span>
          ${myStories.length > 1 ? `<span class="my-story-count">${myStories.length}</span>` : ''}
        </div>`;

      const grouped = {};
      stories.forEach(s => {
        const key = s.username || s.author;
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(s);
      });

      for (const key in grouped) {
        const userStories = grouped[key];
        const firstStory = userStories[0];
        // Свои истории уже показаны в «Моей истории», не дублируем их.
        if (firstStory.mine || firstStory.author === myProfile.name) continue;

        const ringStyle = storyRingStyle(userStories);
        const ordered = userStories.slice().reverse();
        const unseenCount = userStories.filter(s => !isStoryViewed(s.id)).length;

        const el = document.createElement('div');
        el.className = 'story-item';
        el.onclick = () => openStoryViewer(ordered, 0);
        el.innerHTML = `
          <div class="story-avatar" style="${ringStyle}">
            <div style="width:100%; height:100%; border-radius:50%; overflow:hidden; border: 2px solid var(--bg-sidebar); background: var(--bg-sidebar);">
              ${renderAvatar(firstStory.avatar)}
            </div>
          </div>
          ${unseenCount > 1 ? `<span class="my-story-count">${unseenCount}</span>` : ''}
          <div class="story-name">${storyFirstName(firstStory.author)}</div>
        `;
        bar.appendChild(el);
      }
    }

    function openAddStoryModal() {
      playClick(); document.getElementById('new-story-text').value = '';
      pendingStoryImage = null; document.getElementById('story-preview-img').src = '';
      document.getElementById('story-image-preview').style.display = 'none';
      document.getElementById('modal-add-story').classList.add('active');
    }
    function triggerStoryUpload() {playClick(); storyFileInput.click();}
    storyFileInput.addEventListener('change', function (e) {
      const file = e.target.files[0]; if (!file) return;
      const r = new FileReader();
      r.onload = ev => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas'), ctx = c.getContext('2d');
          const max = 800; let w = img.width, h = img.height;
          if (w > h) {if (w > max) {h *= max / w; w = max;} } else {if (h > max) {w *= max / h; h = max;} }
          c.width = w; c.height = h; ctx.drawImage(img, 0, 0, w, h);
          pendingStoryImage = c.toDataURL('image/jpeg', .85);
          document.getElementById('story-preview-img').src = pendingStoryImage;
          document.getElementById('story-image-preview').style.display = 'flex'; playClick();
        };
        img.src = ev.target.result;
      };
      r.readAsDataURL(file); this.value = '';
    });
    function clearStoryImage() {pendingStoryImage = null; document.getElementById('story-preview-img').src = ''; document.getElementById('story-image-preview').style.display = 'none'; playClick();}

    async function addStory() {
      const text = document.getElementById('new-story-text').value.trim();
      if (!text && !pendingStoryImage) return;
      const dayAgo = Date.now() - 24 * 3600 * 1000;
      const myRecentStories = stories.filter(s => (s.mine || s.author === myProfile.name) && s.timestamp > dayAgo);
      if (myRecentStories.length >= 15) { showToast('Вы не можете опубликовать больше 15 историй за 24 часа!'); return; }
      playClick();
      let image = pendingStoryImage;
      if (image && liveBackend.isReady()) {
        const uploaded = await liveBackend.uploadDataUrl(image, 'story.jpg');
        if (uploaded) image = uploaded;
      }
      const story = {
        id: liveBackend.newId(),
        mine: true,
        username: myProfile.name,
        author: myProfile.name,
        avatar: myProfile.avatar,
        content: text,
        image: image,
        timestamp: Date.now()
      };
      stories.unshift(story);
      liveBackend.insertStory(story);
      pendingStoryImage = null; document.getElementById('story-preview-img').src = '';
      document.getElementById('story-image-preview').style.display = 'none';
      closeModal('modal-add-story'); renderStories();
      if (typeof showToast === 'function') showToast('История опубликована');
    }
    function openImageViewer(src) {
      playClick();
      document.getElementById('image-viewer-img').src = src;
      document.getElementById('image-viewer').classList.add('active');
    }

    function closeImageViewer() {
      document.getElementById('image-viewer').classList.remove('active');
    }

    // --- ПРОСМОТР ИСТОРИЙ (как в Telegram: прогресс, свайпы, ответ) ---
    let currentStoriesArray = [];
    let currentStoryIndex = 0;
    const STORY_DURATION = 6000;
    let storyRun = null;
    let storyProgressPaused = true;

    function formatStoryTime(ts) {
      const diff = Math.max(0, Date.now() - Number(ts || Date.now()));
      const min = Math.floor(diff / 60000);
      if (min < 1) return 'только что';
      if (min < 60) return min + ' мин назад';
      const hours = Math.floor(min / 60);
      if (hours < 24) return hours + ' ч назад';
      const d = new Date(ts);
      return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0');
    }

    function stopStoryProgress() {
      if (storyRun && storyRun.raf) cancelAnimationFrame(storyRun.raf);
      if (storyRun) storyRun.raf = null;
    }

    function runStoryProgress() {
      if (!storyRun || !storyRun.fill) return;
      stopStoryProgress();
      storyRun.start = performance.now() - storyRun.elapsed;
      const step = now => {
        if (!storyRun) return;
        const elapsed = Math.max(0, now - storyRun.start);
        storyRun.elapsed = elapsed;
        const p = Math.min(100, (elapsed / storyRun.duration) * 100);
        storyRun.fill.style.width = p + '%';
        if (p < 100) {
          storyRun.raf = requestAnimationFrame(step);
        } else {
          storyRun.raf = null;
          navigateStory(1);
        }
      };
      storyRun.raf = requestAnimationFrame(step);
    }

    function pauseStoryProgress() {
      if (!storyRun || storyProgressPaused) return;
      storyProgressPaused = true;
      stopStoryProgress();
    }

    function resumeStoryProgress() {
      if (!storyRun || !storyProgressPaused) return;
      const viewer = document.getElementById('story-viewer');
      if (!viewer || !viewer.classList.contains('active')) return;
      const story = currentStoriesArray[currentStoryIndex];
      if (story && !story.mine && story.author !== myProfile.name) {
        const input = document.getElementById('story-reply-input');
        if (input && document.activeElement === input) return;
      }
      storyProgressPaused = false;
      runStoryProgress();
    }

    function openStoryViewer(storiesArray, index) {
      playClick();
      stopStoryProgress();
      storyRun = null;
      storyProgressPaused = true;
      currentStoriesArray = storiesArray || [];
      currentStoryIndex = Math.max(0, Math.min(index || 0, currentStoriesArray.length - 1));
      const viewer = document.getElementById('story-viewer');
      if (!viewer) return;
      viewer.classList.add('active');
      const input = document.getElementById('story-reply-input');
      if (input) input.value = '';
      renderStoryContent('none'); // 'none' означает без анимации при первом открытии
      initStoryTouchEvents();
    }

    function updateStoryReplyBar(story) {
      const bar = document.getElementById('story-reply-bar');
      const input = document.getElementById('story-reply-input');
      const bottomBar = document.getElementById('story-bottom-bar');
      if (!bar) return;
      const mine = Boolean(story && (story.mine || story.author === myProfile.name));
      // У своей истории нет комментария и лайка — оставляем только имя автора.
      bar.classList.toggle('active', !mine);
      if (bottomBar) bottomBar.classList.toggle('own-story', mine);
      if (input) {
        if (mine) { input.value = ''; input.blur(); }
        else if (document.activeElement !== input) {
          input.placeholder = 'Оставить комментарий…';
        }
      }
      updateStoryLikeButton(story);
    }

    function renderStoryContent(animationDirection) {
      const story = currentStoriesArray[currentStoryIndex];
      if (!story) return;

      stopStoryProgress();
      markStoryViewed(story.id);

      // 1. Отрисовка полосок прогресса
      const progressContainer = document.getElementById('story-progress-container');
      progressContainer.innerHTML = '';
      currentStoriesArray.forEach((s, i) => {
        const bar = document.createElement('div');
        bar.className = 'story-progress-bar';
        const fill = document.createElement('div');
        fill.className = 'story-progress-fill' + (i < currentStoryIndex ? ' active' : '');
        fill.style.width = i < currentStoryIndex ? '100%' : '0%';
        bar.appendChild(fill);
        progressContainer.appendChild(bar);
      });

      // 2. Отрисовка контента
      const contentEl = document.getElementById('story-content');
      contentEl.innerHTML = '';
      contentEl.classList.toggle('text-only', !story.image);

      if (story.image) {
        const img = document.createElement('img');
        img.src = story.image;
        img.alt = 'story';
        img.style.maxWidth = '100%'; img.style.maxHeight = '340px';
        img.style.borderRadius = '8px'; img.style.objectFit = 'contain';
        img.style.cursor = 'zoom-in';
        img.addEventListener('click', e => { e.stopPropagation(); openImageViewer(story.image); });
        contentEl.appendChild(img);
      }
      if (story.content) {
        const td = document.createElement('div');
        td.textContent = story.content; td.style.fontSize = '17px'; td.style.lineHeight = '1.4';
        td.style.wordBreak = 'break-word';
        contentEl.appendChild(td);
      }

      document.getElementById('story-viewer-avatar').innerHTML = renderAvatar(story.avatar);
      document.getElementById('story-viewer-name').textContent = story.author;
      const timeEl = document.getElementById('story-viewer-time');
      if (timeEl) timeEl.textContent = formatStoryTime(story.timestamp);

      updateStoryReplyBar(story);

      // 3. Применяем анимацию
      contentEl.classList.remove('slide-left', 'slide-right');
      if (animationDirection === 'right') {
        void contentEl.offsetWidth; // сброс анимации
        contentEl.classList.add('slide-right');
      } else if (animationDirection === 'left') {
        void contentEl.offsetWidth;
        contentEl.classList.add('slide-left');
      }

      // 4. Запускаем автопрогресс текущей истории
      const currentFill = progressContainer.children[currentStoryIndex]
        ? progressContainer.children[currentStoryIndex].querySelector('.story-progress-fill') : null;
      storyRun = { fill: currentFill, elapsed: 0, start: 0, raf: null, duration: STORY_DURATION };
      storyProgressPaused = false;
      const replyInput = document.getElementById('story-reply-input');
      const replyFocused = replyInput && document.activeElement === replyInput && !(story.mine || story.author === myProfile.name);
      if (replyFocused) storyProgressPaused = true;
      else runStoryProgress();
    }

    function navigateStory(direction) {
      // -1 = назад, 1 = вперед
      const newIndex = currentStoryIndex + direction;

      if (newIndex >= 0 && newIndex < currentStoriesArray.length) {
        playClick();
        currentStoryIndex = newIndex;
        renderStoryContent(direction === 1 ? 'right' : 'left');
      } else if (newIndex >= currentStoriesArray.length) {
        closeStoryViewer(true); // Закрываем, если листаем вперед с последней
      } else if (direction < 0) {
        // На первой истории свайп вправо просто оставляет её открытой.
      }
    }

    // --- ОБРАБОТКА СВАЙПОВ, ТАПОВ И СТРЕЛОК ---
    let storyTouchStartX = null;
    let storyTouchStartY = 0;
    let storyTouchMoved = false;
    let storyTouchEndedAt = 0;

    function initStoryTouchEvents() {
      const viewer = document.getElementById('story-viewer');
      if (!viewer) return;

      viewer.ontouchstart = (e) => {
        if (e.touches.length !== 1) { storyTouchStartX = null; return; }
        if (e.target.closest('.story-bottom-bar, button')) { storyTouchStartX = null; return; }
        storyTouchStartX = e.touches[0].clientX;
        storyTouchStartY = e.touches[0].clientY;
        storyTouchMoved = false;
      };

      viewer.ontouchmove = (e) => {
        if (storyTouchStartX == null || !e.touches.length) return;
        const dx = Math.abs(e.touches[0].clientX - storyTouchStartX);
        const dy = Math.abs(e.touches[0].clientY - storyTouchStartY);
        if (dx > 12 || dy > 12) storyTouchMoved = true;
      };

      viewer.ontouchend = (e) => {
        if (storyTouchStartX == null) return;
        const t = e.changedTouches && e.changedTouches[0];
        if (!t) { storyTouchStartX = null; return; }
        const dx = t.clientX - storyTouchStartX;
        const dy = t.clientY - storyTouchStartY;
        storyTouchStartX = null;
        storyTouchEndedAt = Date.now();
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
          storyTouchMoved = true;
          navigateStory(dx < 0 ? 1 : -1);
          return;
        }
        if (dy > 80 && Math.abs(dy) > Math.abs(dx)) {
          storyTouchMoved = true;
          closeStoryViewer(true);
        }
      };

      viewer.ontouchcancel = () => { storyTouchStartX = null; };

      viewer.onclick = (e) => {
        if (storyTouchMoved && Date.now() - storyTouchEndedAt < 500) { storyTouchMoved = false; return; }
        if (e.target.closest('.story-bottom-bar, button, input, .story-reply-bar')) return;
        if (!viewer.classList.contains('active')) return;
        const rect = viewer.getBoundingClientRect();
        const x = e.clientX - rect.left;
        if (x < rect.width * 0.35) navigateStory(-1);
        else if (x > rect.width * 0.65) navigateStory(1);
      };
    }

    function storyPreviewText(story) {
      const rawPreview = story && story.content ? String(story.content).slice(0, 60) : 'История';
      return rawPreview.replace(/[<>&]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[ch]));
    }

    function findStoryContact(story) {
      if (!story) return null;
      return contacts.find(x => !x.isGroup && !x.isSaved && (x.name === story.author || (story.username && x.username === story.username))) || null;
    }

    function sendStoryReply() {
      const input = document.getElementById('story-reply-input');
      const text = (input ? input.value : '').trim();
      if (!text) return;
      const story = currentStoriesArray[currentStoryIndex];
      if (!story) return;
      if (story.mine || story.author === myProfile.name) return;
      const c = findStoryContact(story);
      if (!c) { if (typeof showToast === 'function') showToast('Контакт для комментария не найден'); return; }
      playClick();
      const preview = storyPreviewText(story);
      const msgObj = {
        who: 'me',
        text: 'Комментарий к истории: «' + preview + '»\n' + text,
        time: getNowTime(),
        id: liveBackend.newId(),
        read: false
      };
      if (input) { input.value = ''; input.blur(); }
      closeStoryViewer(true);
      if (typeof selectContact === 'function') selectContact(c.id);
      liveBackend.enqueueMessage(c.id, msgObj);
      if (typeof showToast === 'function') showToast('Комментарий отправлен в личные сообщения');
    }

    // Лайк истории: сердечко остаётся «закрашенным», а автору в личку
    // уходит сообщение с реакцией (как в Telegram).
    function likeCurrentStory() {
      const story = currentStoriesArray[currentStoryIndex];
      if (!story) return;
      if (story.mine || story.author === myProfile.name) return;
      playClick();
      const btn = document.getElementById('story-like-btn');
      const id = String(story.id);
      if (likedStoryIds.has(id)) {
        likedStoryIds.delete(id);
        persistLikedStories();
        updateStoryLikeButton(story);
        if (typeof showToast === 'function') showToast('Лайк убран');
        return;
      }
      likedStoryIds.add(id);
      persistLikedStories();
      updateStoryLikeButton(story);
      if (btn) {
        btn.classList.remove('pop');
        void btn.offsetWidth;
        btn.classList.add('pop');
        setTimeout(() => btn.classList.remove('pop'), 500);
      }
      const burst = document.getElementById('story-like-burst');
      if (burst) {
        burst.classList.remove('show');
        void burst.offsetWidth;
        burst.classList.add('show');
        setTimeout(() => burst.classList.remove('show'), 750);
      }
      const c = findStoryContact(story);
      if (c) {
        const preview = storyPreviewText(story);
        liveBackend.enqueueMessage(c.id, {
          who: 'me',
          text: '❤️ Реакция на историю: «' + preview + '»',
          time: getNowTime(),
          id: liveBackend.newId(),
          read: false
        });
        if (typeof showToast === 'function') showToast('Лайк отправлен автору');
      } else {
        if (typeof showToast === 'function') showToast('Вам понравилась история');
      }
    }

    (function initStoryReplyBar() {
      const input = document.getElementById('story-reply-input');
      if (!input) return;
      input.addEventListener('focus', pauseStoryProgress);
      input.addEventListener('blur', resumeStoryProgress);
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); sendStoryReply(); }
        else if (e.key === 'Escape') { e.stopPropagation(); input.blur(); }
      });
    })();

    // Слушаем стрелки на клавиатуре
    document.addEventListener('keydown', (e) => {
      const viewer = document.getElementById('story-viewer');
      if (viewer && viewer.classList.contains('active')) {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
          if (e.key === 'Escape' && e.target.id === 'story-reply-input') closeStoryViewer();
          return;
        }
        if (e.key === 'ArrowRight') navigateStory(1);
        if (e.key === 'ArrowLeft') navigateStory(-1);
        if (e.key === 'Escape') closeStoryViewer();
      }
    });

    function closeStoryViewer(silent) {
      const viewer = document.getElementById('story-viewer');
      const wasActive = viewer && viewer.classList.contains('active');
      stopStoryProgress();
      storyRun = null;
      storyProgressPaused = true;
      if (viewer) viewer.classList.remove('active');
      const bar = document.getElementById('story-reply-bar');
      if (bar) bar.classList.remove('active');
      const input = document.getElementById('story-reply-input');
      if (input) input.value = '';
      if (!silent) playClick();
      if (wasActive && typeof renderStories === 'function') renderStories();
    }
