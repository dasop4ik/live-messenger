    function renderStories() {
      const bar = document.getElementById('stories-bar');
      const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
      // Показываем только свои истории и истории контактов. В облачном
      // режиме доступ дополнительно ограничен RLS на сервере (stories_select):
      // история видна автору и тем, кто есть в контактах автора.
      stories = stories.filter(s => {
        if (!(s.timestamp > dayAgo)) return false;
        if (s.mine || s.author === myProfile.name) return true;
        return contacts.some(c => !c.isGroup && (c.name === s.author || (s.username && c.username === s.username)));
      });
      
      bar.innerHTML = `<div class="story-item my-story" onclick="openAddStoryModal()"><div class="story-avatar" id="my-story-avatar">${renderAvatar(myProfile.avatar)}</div><div class="story-name" data-i18n="my_story">${translations[currentLang].my_story}</div></div>`;
      
      const grouped = {};
      stories.forEach(s => {
        const key = s.username || s.author;
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(s);
      });

      for (const key in grouped) {
        const userStories = grouped[key];
        const firstStory = userStories[0];
        const num = userStories.length;
        
        let ringStyle = '';
        
        if (num > 1) {
          const segments = [];
          const gap = 10; 
          for (let i = 0; i < num; i++) {
            const start = (i * 360) / num;
            const end = ((i + 1) * 360) / num - gap;
            segments.push(`var(--story-ring) ${start}deg ${end}deg, transparent ${end}deg ${((i + 1) * 360) / num}deg`);
          }
          ringStyle = `background: conic-gradient(from 0deg, ${segments.join(', ')}); border: none; padding: 3px;`;
        } else {
          ringStyle = `background: transparent; border: 2px solid var(--story-ring); padding: 0;`;
        }

        const el = document.createElement('div');
        el.className = 'story-item'; 
        el.onclick = () => openStoryViewer(userStories, 0);
        el.innerHTML = `
          <div class="story-avatar" style="${ringStyle}">
            <div style="width:100%; height:100%; border-radius:50%; overflow:hidden; border: 2px solid var(--bg-sidebar); background: var(--bg-sidebar);">
              ${renderAvatar(firstStory.avatar)}
            </div>
          </div>
          <div class="story-name">${firstStory.author.split(' ')[0]}</div>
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
      const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
      const myRecentStories = stories.filter(s => s.author === myProfile.name && s.timestamp > dayAgo);
      if (myRecentStories.length >= 15) { alert('❌ Вы не можете опубликовать больше 15 историй за 24 часа!'); return; }
      playClick();
      let image = pendingStoryImage;
      if (image && liveBackend.isReady()) {
        const uploaded = await liveBackend.uploadDataUrl(image, 'story.jpg');
        if (uploaded) image = uploaded;
      }
      const story = {
        id: liveBackend.newId(),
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
    }
    function openImageViewer(src) {
      playClick();
      document.getElementById('image-viewer-img').src = src;
      document.getElementById('image-viewer').classList.add('active');
    }
    
    function closeImageViewer() {
      document.getElementById('image-viewer').classList.remove('active');
    }

    // --- НОВАЯ СИСТЕМА ПРОСМОТРА ИСТОРИЙ ---
    let currentStoriesArray = [];
    let currentStoryIndex = 0;

    function openStoryViewer(storiesArray, index) {
      playClick();
      currentStoriesArray = storiesArray;
      currentStoryIndex = index;
      
      document.getElementById('story-viewer').classList.add('active');
      renderStoryContent('none'); // 'none' означает без анимации при первом открытии
      initStoryTouchEvents();
    }

    function renderStoryContent(animationDirection) {
      const story = currentStoriesArray[currentStoryIndex];
      if (!story) return;

      // 1. Отрисовка полосок прогресса
      const progressContainer = document.getElementById('story-progress-container');
      progressContainer.innerHTML = '';
      currentStoriesArray.forEach((s, i) => {
        const bar = document.createElement('div');
        bar.className = 'story-progress-bar';
        const fill = document.createElement('div');
        fill.className = 'story-progress-fill' + (i <= currentStoryIndex ? ' active' : '');
        bar.appendChild(fill);
        progressContainer.appendChild(bar);
      });

      // 2. Отрисовка контента
      const contentEl = document.getElementById('story-content');
      contentEl.innerHTML = '';
      
      if (story.image) {
        const img = document.createElement('img');
        img.src = story.image;
        img.style.maxWidth = '100%'; img.style.maxHeight = '340px'; 
        img.style.borderRadius = '8px'; img.style.objectFit = 'contain';
        contentEl.appendChild(img);
      }
      if (story.content) {
        const td = document.createElement('div');
        td.textContent = story.content; td.style.fontSize = '17px'; td.style.lineHeight = '1.4';
        contentEl.appendChild(td);
      }

      document.getElementById('story-viewer-avatar').innerHTML = renderAvatar(story.avatar);
      document.getElementById('story-viewer-name').textContent = story.author;

      // 3. Применяем анимацию
      if (animationDirection === 'right') {
        contentEl.classList.remove('slide-left', 'slide-right');
        void contentEl.offsetWidth; // сброс анимации
        contentEl.classList.add('slide-right');
      } else if (animationDirection === 'left') {
        contentEl.classList.remove('slide-left', 'slide-right');
        void contentEl.offsetWidth;
        contentEl.classList.add('slide-left');
      }
    }

    function navigateStory(direction) {
      // -1 = назад, 1 = вперед
      const newIndex = currentStoryIndex + direction;
      
      if (newIndex >= 0 && newIndex < currentStoriesArray.length) {
        playClick();
        currentStoryIndex = newIndex;
        renderStoryContent(direction === 1 ? 'right' : 'left');
      } else if (newIndex >= currentStoriesArray.length) {
        closeStoryViewer(); // Закрываем, если листаем вперед с последней
      }
    }

    // --- ОБРАБОТКА СВАЙПОВ И СТРЕЛОК ---
    let touchStartX = 0;
    let touchEndX = 0;

    function initStoryTouchEvents() {
      const viewer = document.getElementById('story-viewer');
      
      viewer.ontouchstart = (e) => {
        touchStartX = e.changedTouches[0].screenX;
      };
      
      viewer.ontouchend = (e) => {
        touchEndX = e.changedTouches[0].screenX;
        handleSwipe();
      };
    }

    function handleSwipe() {
      const swipeThreshold = 50; // Минимальная длина свайпа
      if (touchEndX < touchStartX - swipeThreshold) {
        navigateStory(1); // Свайп влево = следующая история
      }
      if (touchEndX > touchStartX + swipeThreshold) {
        navigateStory(-1); // Свайп вправо = предыдущая история
      }
    }

    // Слушаем стрелки на клавиатуре
    document.addEventListener('keydown', (e) => {
      if (document.getElementById('story-viewer').classList.contains('active')) {
        if (e.key === 'ArrowRight') navigateStory(1);
        if (e.key === 'ArrowLeft') navigateStory(-1);
        if (e.key === 'Escape') closeStoryViewer();
      }
    });
    function closeStoryViewer() {playClick(); document.getElementById('story-viewer').classList.remove('active');}

