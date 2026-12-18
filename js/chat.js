    function renderChat() {
      const c = contacts.find(x => x.id === activeId);
      if (!c) {
        chatTitleEl.innerHTML = translations[currentLang].select_chat; viewContactProfileBtn.style.display = 'none';
        if (callBtn) callBtn.style.display = 'none';
        messagesEl.innerHTML = `<div style="text-align:center; color:var(--text-muted); margin-top:50px;">${translations[currentLang].select_chat_desc}</div>`;
        messagesEl.dataset.contactId = '';
        pinnedBanner.classList.remove('active');
        const sb = document.getElementById('scroll-bottom-btn');
        if (sb) { sb.classList.remove('visible'); sb.style.display = 'none'; }
        return;
      }
      const showPresence = !c.isGroup && !c.isSaved;
      const isChannel = !!c.isChannel;
      const chanSubs = c.subscribers || (c.members || []).length || 0;
      let st = c.isSaved ? 'Заметки'
        : isChannel ? (`Канал · ${chanSubs} ${pluralRu(chanSubs, ['подписчик', 'подписчика', 'подписчиков'])}`)
        : (c.isGroup ? 'Группа' : getStatusText(c.status, true, c.lastSeen, c.lastSeenVisibility));
      let ah = renderAvatar(c.avatar);
      const headerDot = showPresence ? getPresenceDotHtml(c.status, true, c.lastSeen, c.lastSeenVisibility) : '';

      chatTitleEl.innerHTML = `<div class="contact-avatar-wrap chat-header-avatar-wrap" style="cursor:pointer;" onclick="event.stopPropagation(); openFullProfile('${c.id}')" title="Открыть профиль"><div class="contact-avatar-container" style="width:28px;height:28px;font-size:16px;">${ah}</div>${headerDot}</div><span style="cursor:pointer;" onclick="toggleContactProfile(event)">${c.name}</span> <span class="chat-status-label" id="chat-status-label">[${st}]</span>`;

      viewContactProfileBtn.style.display = 'flex';
      if (callBtn) callBtn.style.display = (c.isSaved || isChannel) ? 'none' : 'flex';
      const chatSearchBtn = document.getElementById('chat-search-btn');
      if (chatSearchBtn) chatSearchBtn.style.display = c.isSaved ? 'none' : 'flex';

      // Блокировка и канал «только для чтения»: вместо поля ввода показываем заглушку.
      const isBlocked = blockedContacts.has(activeId);
      const canPostInChannel = !isChannel || c.channelOwner || c.admin === myProfile.name;
      document.getElementById('inputArea').style.display = (isBlocked || !canPostInChannel) ? 'none' : 'flex';
      blockedNotice.style.display = isBlocked ? 'block' : 'none';
      const channelNoticeEl = document.getElementById('channelNotice');
      if (channelNoticeEl) channelNoticeEl.style.display = (!isBlocked && !canPostInChannel) ? 'block' : 'none';

      // Update Profile Mute/Block Buttons
      document.getElementById('mute-btn').innerHTML = `${ic(mutedContacts.has(activeId) ? 'volumeOn' : 'volumeOff')} ${mutedContacts.has(activeId) ? 'Включить звук' : 'Заглушить'}`;
      const blockBtnEl = document.getElementById('block-btn');
      // Блокировка имеет смысл только для личных диалогов.
      blockBtnEl.style.display = (c.isGroup || c.isSaved) ? 'none' : '';
      blockBtnEl.innerHTML = blockedContacts.has(activeId) ? `${ic('checkCircle')} Разблокировать` : `${ic('ban')} Заблокировать`;
      const muteBtnEl = document.getElementById('mute-btn');
      if (muteBtnEl) muteBtnEl.style.display = c.isSaved ? 'none' : '';
      if (blockedContacts.has(activeId)) {
        blockBtnEl.style.background = 'rgba(0,150,0,.1)';
        blockBtnEl.style.color = '#009000';
      } else {
        blockBtnEl.style.background = 'rgba(255,0,0,.1)';
        blockBtnEl.style.color = '#c00';
      }

      // Render Pinned Message
      renderPinnedBanner();

      // Если пользователь читает историю выше и пришло новое сообщение,
      // не дёргаем прокрутку вниз — показываем кнопку «вниз».
      const sameChat = messagesEl.dataset.contactId === activeId;
      const wasNearBottom = !sameChat ||
        (messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 140);

      // Если собеседник «невидимка», он не показывает, прочитаны ли его
      // сообщения/наши сообщения: скрываем двойную галочку прочтения.
      const peerInvisible = !c.isGroup && c.status === 'invisible';
      messagesEl.innerHTML = '';
      if (threads[activeId]) threads[activeId].forEach(m => {
        if (typeof hiddenMessages !== 'undefined' && hiddenMessages.has(m.id)) return;
        const div = document.createElement('div');
        // В канале все публикации выровнены по левому краю, как в Telegram.
        div.className = `msg ${(isChannel || m.who !== 'me') ? 'msg-them' : 'msg-me'}`;
        div.dataset.id = m.id;
        if (isSelectMode && selectedMsgs.has(m.id)) div.classList.add('selected');
        const an = m.who === 'me' ? myProfile.name : (m.author || c.name);
        let bubbleContent = '';
        if (m.forwardedFrom) bubbleContent += `<div style="font-size:10px; color:#888; margin-bottom:4px;">Переслано от ${m.forwardedFrom}</div>`;
        if (m.replyTo) {
          const jump = m.replyTo.id ? ` onclick="scrollToMessage('${m.replyTo.id}')" style="cursor:pointer;"` : '';
          bubbleContent += `<div class="reply-quote"${jump}><b>${m.replyTo.name}</b>${m.replyTo.text}</div>`;
        }

        const autoPhoto = typeof autoDownload === 'undefined' || autoDownload.photo;
        const autoVideo = typeof autoDownload === 'undefined' || autoDownload.video;
        const autoAudio = typeof autoDownload === 'undefined' || autoDownload.audio;
        if (m.type === 'image') {
          bubbleContent += autoPhoto
            ? `<img src="${m.media}" alt="image" loading="lazy" onclick="openImageViewer(this.src)">`
            : `<button type="button" class="deferred-media" onclick="loadDeferredMedia(this,'${m.media}','image')">${ic('image')} Фото • нажмите, чтобы загрузить</button>`;
        }
        else if (m.type === 'video') {
          bubbleContent += autoVideo
            ? `<video src="${m.media}" controls preload="metadata"></video>`
            : `<button type="button" class="deferred-media" onclick="loadDeferredMedia(this,'${m.media}','video')">${ic('video')} Видео • нажмите, чтобы загрузить</button>`;
        }
        else if (m.type === 'audio') {
          const durText = typeof formatVoiceTime === 'function'
            ? formatVoiceTime(m.duration ? Math.round(m.duration) : 0) : '0:00';
          bubbleContent += `<div class="voice-message">
            <button type="button" class="voice-play" onclick="toggleVoicePlayback(this)" aria-label="Воспроизвести">
              <svg class="vp-play" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
              <svg class="vp-pause" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>
            </button>
            <div class="voice-main">
              <input type="range" class="voice-seek" min="0" max="1000" value="0" step="1" aria-label="Позиция записи">
              <div class="voice-meta-row">
                <span class="voice-time">0:00</span>
                <span class="voice-duration">${durText}</span>
              </div>
              <audio preload="${autoAudio ? 'metadata' : 'none'}" src="${m.media}"></audio>
            </div>
          </div>`;
        }
        else if (m.type === 'file') bubbleContent += `<a href="${m.media}" download="${m.filename || 'file'}" class="file-attachment">${ic('file')} ${m.filename || 'Файл'}</a>`;
        else if (m.type === 'location') {
          bubbleContent += `
          <a href="${m.locationData.link}" target="_blank" class="location-attachment">
            <img src="${locationIcon}" class="location-icon" alt="location">
            <div class="location-text">${m.locationData.text}</div>
            <div style="font-size:10px;color:#888;">Нажмите, чтобы открыть на карте</div>
          </a>
        `;
        }
        else if (m.type === 'poll') {
          let optionsHtml = m.options.map((opt, idx) => {
            const totalVotes = m.options.reduce((a, b) => a + b.votes, 0);
            const percent = totalVotes === 0 ? 0 : Math.round((opt.votes / totalVotes) * 100);
            if (m.voted) return `<div class="poll-option-result ${m.myVote === idx ? 'voted' : ''}" data-index="${idx}" onclick="votePoll('${m.id}', ${idx})"><div class="poll-option-bar" style="width: ${percent}%"></div><div class="poll-option-text">${opt.text}</div><div class="poll-option-percent">${percent}%</div></div>`;
            return `<div class="poll-option-btn" data-index="${idx}" onclick="votePoll('${m.id}', ${idx})">${opt.text}</div>`;
          }).join('');

          let votersHtml = '';
          if (!m.isAnonymous) {
            let allVoters = [];
            m.options.forEach(opt => { if (opt.voters) allVoters.push(...opt.voters); });
            const uniqueVoters = Array.from(new Set(allVoters.map(v => v.name))).map(name => allVoters.find(v => v.name === name));
            
            if (uniqueVoters.length > 0) {
              let avatarsHtml = '';
              const displayCount = Math.min(uniqueVoters.length, 3);
              for (let i = 0; i < displayCount; i++) {
                avatarsHtml += `<img src="${uniqueVoters[i].avatar}" class="poll-voter-avatar" title="${uniqueVoters[i].name}">`;
              }
              let moreCount = uniqueVoters.length - 3;
              let moreHtml = moreCount > 0 ? `<span class="poll-voter-more">+${moreCount}</span>` : '';
              votersHtml = `<div class="poll-voters">${avatarsHtml}${moreHtml}</div>`;
            }
          }

          bubbleContent += `<div class="poll-container"><div class="poll-question">${m.question}</div><div class="poll-options">${optionsHtml}</div>${votersHtml}<div class="poll-footer">${m.voted ? 'Нажмите, чтобы изменить голос' : 'Нажмите, чтобы проголосовать'}${m.isAnonymous ? ' • Анонимный' : ''}</div></div>`;
        }
        else bubbleContent += m.text;

        // NEW: Read status for my messages
        let readIcon = '';
        if (m.who === 'me' && !isChannel) {
          if (peerInvisible) {
            readIcon = `<span class="read-status unread read-hidden" title="Отправлено">${ic('check')}</span>`;
          } else {
            readIcon = m.read ? `<span class="read-status read" title="Прочитано">${ic('checkDouble')}</span>` : `<span class="read-status unread" title="Отправлено">${ic('check')}</span>`;
          }
        }

        const editedMark = m.editedAt ? ' <span class="edited-mark" title="Изменено">изм.</span>' : '';
        div.innerHTML = `<div class="msg-checkbox"></div><div class="msg-meta">${an} • ${m.time}${editedMark} ${readIcon}</div><div class="msg-bubble">${bubbleContent}</div>`;
        if (m.type === 'audio' && typeof initVoiceMessage === 'function') initVoiceMessage(div);

        if (m.reactions && Object.keys(m.reactions).length > 0) {
          const reactionsDiv = document.createElement('div');
          reactionsDiv.className = 'msg-reactions';
          for (const [emoji, users] of Object.entries(m.reactions)) {
            if (users.length === 0) continue;
            const isMine = users.includes(myProfile.name);
            const pill = document.createElement('div');
            pill.className = `reaction-pill ${isMine ? 'mine' : ''}`;
            pill.innerHTML = `<span>${emoji}</span> <span class="reaction-count">${users.length}</span>`;
            pill.onclick = (e) => {e.stopPropagation(); contextTargetMsg = m; addReaction(emoji);};
            reactionsDiv.appendChild(pill);
          }
          div.appendChild(reactionsDiv);
        }
        if (isSelectMode) {div.onclick = (e) => {if (e.target.tagName !== 'AUDIO' && e.target.tagName !== 'VIDEO') toggleSelectMsg(m.id);};}
        messagesEl.appendChild(div);
      });
      messagesEl.dataset.contactId = activeId;
      if (wasNearBottom) messagesEl.scrollTop = messagesEl.scrollHeight;
      updateScrollBottomBtn();
      if (typeof applyChatTextSize === 'function') applyChatTextSize();
      if (typeof refreshChatSearchHighlights === 'function' && typeof chatSearchOpen !== 'undefined' && chatSearchOpen) refreshChatSearchHighlights();
    }

    // Обновляет в шапке чата статус/последнее посещение и кружок присутствия
    // без полной перерисовки сообщений (вызывается по таймеру и realtime-событиям).
    function updateChatHeaderPresence() {
      if (typeof activeId === 'undefined' || !activeId) return;
      const c = contacts.find(x => x.id === activeId);
      if (!c || c.isGroup || c.isSaved) return;
      const label = document.getElementById('chat-status-label');
      if (label) label.textContent = '[' + getStatusText(c.status, true, c.lastSeen, c.lastSeenVisibility) + ']';
      const wrap = document.querySelector('.chat-header-avatar-wrap');
      if (wrap) {
        let dot = wrap.querySelector('.presence-dot');
        const dotHtml = getPresenceDotHtml(c.status, true, c.lastSeen, c.lastSeenVisibility);
        if (dot) {
          const tmp = document.createElement('div');
          tmp.innerHTML = dotHtml;
          const fresh = tmp.firstElementChild;
          if (fresh) { dot.className = fresh.className; dot.title = fresh.title; }
        } else if (dotHtml) {
          wrap.insertAdjacentHTML('beforeend', dotHtml);
        }
      }
    }

    // --- Кнопка «вниз», как в Telegram ---
    function updateScrollBottomBtn() {
      const btn = document.getElementById('scroll-bottom-btn');
      if (!btn) return;
      const far = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight > 200;
      btn.classList.toggle('visible', far);
      // Управляем display и инлайном: кнопка не «развернётся», даже если CSS
      // ещё не обновился из кэша.
      btn.style.display = far ? 'flex' : 'none';
    }

    function scrollChatToBottom() {
      playClick();
      messagesEl.scrollTop = messagesEl.scrollHeight;
      updateScrollBottomBtn();
    }

    messagesEl.addEventListener('scroll', updateScrollBottomBtn);

    function updateChatActionButton() {
      const btn = document.getElementById('chatActionBtn');
      if (!btn) return;
      const recording = typeof voiceRecorder !== 'undefined' && !!voiceRecorder;
      const hasText = !!(inputEl && inputEl.value.trim());
      const showSend = hasText && !recording;
      btn.classList.toggle('is-send', showSend);
      btn.classList.toggle('is-voice', !showSend);
      btn.classList.toggle('recording', recording);
      const title = recording ? 'Остановить и отправить' : (showSend ? 'Отправить' : 'Голосовое сообщение');
      btn.title = title;
      btn.setAttribute('aria-label', title);
    }

    function handleChatAction() {
      if (typeof voiceRecorder !== 'undefined' && voiceRecorder) {
        stopAndSendVoice();
        return;
      }
      if (inputEl && inputEl.value.trim()) {
        sendMessage();
      } else {
        startVoiceRecording();
      }
    }

    function sendMessage() {
      const text = inputEl.value.trim(); if (!text || !activeId) return;
      if (blockedContacts.has(activeId)) return;
      const target = contacts.find(x => x.id === activeId);
      if (target && target.isChannel && !(target.channelOwner || target.admin === myProfile.name)) {
        if (typeof showToast === 'function') showToast('Публиковать сообщения могут только администраторы канала.');
        return;
      }
      playClick();
      if (!threads[activeId]) threads[activeId] = [];
      const msgObj = {who: 'me', text, time: getNowTime(), id: liveBackend.newId(), read: false};
      if (replyToMsg) {msgObj.replyTo = {id: replyToMsg.id, name: replyToMsg.author || contacts.find(x => x.id === activeId).name, text: replyToMsg.text || 'Медиа'}; cancelReply();}
      inputEl.value = '';
      clearDraft(activeId);
      hideTypingIndicator();
      updateChatActionButton();
      liveBackend.enqueueMessage(activeId, msgObj);
    }
    inputEl.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.shiftKey) return;
      const enterSends = typeof appSettings === 'undefined' || !appSettings || appSettings.enterToSend !== false;
      if (enterSends || e.ctrlKey || e.metaKey) { e.preventDefault(); sendMessage(); }
    });
    document.getElementById('search-input').addEventListener('input', renderContacts);

    // --- Черновики: текст сохраняется при переключении чатов ---
    function persistDrafts() {
      try { localStorage.setItem('Live_drafts', JSON.stringify(drafts)); } catch (e) { }
    }
    function saveDraft() {
      if (!activeId) return;
      if (inputEl.value && inputEl.value.trim()) drafts[activeId] = inputEl.value;
      else delete drafts[activeId];
      persistDrafts();
    }
    function restoreDraft(id) {
      inputEl.value = drafts[id] || '';
      if (typeof updateChatActionButton === 'function') updateChatActionButton();
    }
    function clearDraft(id) {
      if (!id) return;
      delete drafts[id];
      persistDrafts();
    }

    // --- «Печатает…» ---
    let typingHideTimer = null;
    function handleTypingBroadcast(payload) {
      if (!payload || !payload.conversationId) return;
      if (payload.userId && myProfile.id && payload.userId === myProfile.id) return;
      const c = contacts.find(x => x.conversationId === payload.conversationId);
      if (!c || c.id !== activeId) return;
      const el = document.getElementById('typing-indicator');
      if (!el) return;
      el.textContent = c.isGroup
        ? (payload.name || 'Кто-то') + ' печатает…'
        : 'печатает…';
      el.classList.add('active');
      if (typingHideTimer) clearTimeout(typingHideTimer);
      typingHideTimer = setTimeout(hideTypingIndicator, 4000);
    }
    function hideTypingIndicator() {
      const el = document.getElementById('typing-indicator');
      if (el) el.classList.remove('active');
      if (typingHideTimer) { clearTimeout(typingHideTimer); typingHideTimer = null; }
    }
    inputEl.addEventListener('input', () => {
      if (typeof updateChatActionButton === 'function') updateChatActionButton();
      saveDraft();
      if (!activeId) return;
      const c = contacts.find(x => x.id === activeId);
      if (c && c.conversationId && liveBackend.isReady() && !c.isChannel && !blockedContacts.has(activeId)) {
        liveBackend.sendTyping(c.conversationId, myProfile.name);
      }
    });

