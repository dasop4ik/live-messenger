    function triggerFileUpload(target) {playClick(); avatarTarget = target; if (target === 'contact') currentEditContactId = activeId; hiddenFileInput.click();}
    hiddenFileInput.addEventListener('change', function (e) {
      const file = e.target.files[0]; if (!file) return;
      const r = new FileReader();
      r.onload = ev => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas'), ctx = c.getContext('2d');
          const max = 128; let w = img.width, h = img.height;
          if (w > h) {if (w > max) {h *= max / w; w = max;} } else {if (h > max) {w *= max / h; h = max;} }
          c.width = w; c.height = h; ctx.drawImage(img, 0, 0, w, h);
          const base64 = c.toDataURL('image/jpeg', .8);
          if (avatarTarget === 'me') {
            myProfile.avatar = base64; updateProfileDisplay(); renderStories();
            if (liveBackend.isReady()) liveBackend.updateProfile({avatar: base64});
          }
          else {
            const ct = contacts.find(x => x.id === currentEditContactId);
            if (ct) {ct.avatar = base64; renderContacts(); renderChat(); liveBackend.updateContact(ct);}
          }
          playClick();
        };
        img.src = ev.target.result;
      };
      r.readAsDataURL(file); hiddenFileInput.value = '';
    });

    function toggleAttachmentMenu(event) {event.stopPropagation(); playClick(); attachmentMenu.classList.toggle('active'); emojiPicker.classList.remove('active');}
    function toggleEmojiPicker(event) {event.stopPropagation(); playClick(); emojiPicker.classList.toggle('active'); attachmentMenu.classList.remove('active');}
    function insertEmoji(emoji) {
      const startPos = inputEl.selectionStart;
      const endPos = inputEl.selectionEnd;
      inputEl.value = inputEl.value.substring(0, startPos) + emoji + inputEl.value.substring(endPos, inputEl.value.length);
      inputEl.focus();
      inputEl.selectionStart = inputEl.selectionEnd = startPos + emoji.length;
      inputEl.dispatchEvent(new Event('input', {bubbles: true}));
      playClick();
    }

    // Метка недавнего открытия меню: после долгого нажатия браузер
    // синтезирует click по сообщению, и он не должен сразу закрывать меню.
    let contextMenuOpenedAt = 0;

    document.addEventListener('click', (e) => {
      if (!attachmentMenu.contains(e.target) && !e.target.closest('#paperclipBtn')) closeAttachmentMenu();
      if (!emojiPicker.contains(e.target) && !e.target.closest('#emojiBtn')) emojiPicker.classList.remove('active');
      if (!contextMenu.contains(e.target) && Date.now() - contextMenuOpenedAt > 400) contextMenu.classList.remove('active');
    });
    function closeAttachmentMenu() {attachmentMenu.classList.remove('active');}

    function triggerMediaUpload() {closeAttachmentMenu(); playClick(); mediaInput.click();}
    function triggerDocUpload() {closeAttachmentMenu(); playClick(); docInput.click();}
  mediaInput.addEventListener('change', function(e) {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 100 * 1024 * 1024) { showToast('Файл слишком большой. Максимум 100 МБ.'); this.value = ''; return; }
    const type = file.type.startsWith('image') ? 'image' : 'video';
    sendMedia(type, file, file.name);
    this.value = '';
  });
  docInput.addEventListener('change', function(e) {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 100 * 1024 * 1024) { showToast('Файл слишком большой. Максимум 100 МБ.'); this.value = ''; return; }
    sendMedia('file', file, file.name);
    this.value = '';
  });

    // Ленивая загрузка медиа, когда автозагрузка отключена в настройках.
    function loadDeferredMedia(btn, url, kind) {
      playClick();
      let el;
      if (kind === 'video') {
        el = document.createElement('video');
        el.src = url; el.controls = true; el.preload = 'metadata';
      } else {
        el = document.createElement('img');
        el.src = url; el.alt = 'image'; el.loading = 'lazy';
        el.onclick = () => openImageViewer(el.src);
      }
      btn.replaceWith(el);
    }

    async function sendMedia(type, source, filename, contactId, duration) {
      const targetId = contactId || activeId;
      if (!targetId) {showToast('Выберите контакт!'); return;}
      if (blockedContacts.has(targetId)) {showToast('Вы заблокировали пользователя!'); return;}
      playClick(); if (!threads[targetId]) threads[targetId] = [];
      let media = source;
      if (source instanceof File || source instanceof Blob) {
        if (liveBackend.isReady()) {
          const uploaded = await liveBackend.uploadFile(source);
          media = uploaded || URL.createObjectURL(source);
        } else {
          media = URL.createObjectURL(source);
        }
      }
      const msgObj = {who: 'me', text: '', time: getNowTime(), id: liveBackend.newId(), type: type, media: media, read: false};
      if (filename) msgObj.filename = filename;
      if (duration) msgObj.duration = Math.round(duration);
      if (replyToMsg) {msgObj.replyTo = {id: replyToMsg.id, name: replyToMsg.author || contacts.find(x => x.id === targetId).name, text: replyToMsg.text || 'Медиа'}; cancelReply();}
      liveBackend.enqueueMessage(targetId, msgObj);
    }

    // ===== Голосовые сообщения =====
    function formatVoiceTime(sec) {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }

    // Кастомный плеер голосовых в стиле Telegram: круглая кнопка, длинный
    // ползунок с прогрессом и временем.
    function initVoiceMessage(root) {
      const box = root.querySelector('.voice-message');
      if (!box) return;
      const audio = box.querySelector('audio');
      const btn = box.querySelector('.voice-play');
      const seek = box.querySelector('.voice-seek');
      const timeEl = box.querySelector('.voice-time');
      const durEl = box.querySelector('.voice-duration');
      if (!audio || !btn || !seek) return;

      let probing = false;
      const setProgress = frac => {
        const v = Math.max(0, Math.min(1, frac || 0));
        seek.value = Math.round(v * 1000);
        seek.style.setProperty('--progress', (v * 100) + '%');
      };
      const setPlaying = playing => {
        box.classList.toggle('playing', playing);
        btn.setAttribute('aria-label', playing ? 'Пауза' : 'Воспроизвести');
      };
      const applyDuration = () => {
        if (isFinite(audio.duration) && audio.duration > 0) {
          if (durEl) durEl.textContent = formatVoiceTime(Math.round(audio.duration));
          return true;
        }
        return false;
      };

      audio.addEventListener('loadedmetadata', () => {
        if (!applyDuration()) {
          // MediaRecorder-файлы webm часто отдают duration = Infinity.
          probing = true;
          try { audio.currentTime = 1e101; } catch (e) { }
        }
      });
      audio.addEventListener('durationchange', () => {
        if (applyDuration() && probing) {
          probing = false;
          try { audio.currentTime = 0; } catch (e) { }
          setProgress(0);
          if (timeEl) timeEl.textContent = '0:00';
        }
      });
      audio.addEventListener('timeupdate', () => {
        if (probing) return;
        if (isFinite(audio.duration) && audio.duration > 0) {
          setProgress(audio.currentTime / audio.duration);
        }
        if (timeEl) timeEl.textContent = formatVoiceTime(Math.floor(audio.currentTime || 0));
      });
      audio.addEventListener('play', () => {
        document.querySelectorAll('.voice-message').forEach(other => {
          if (other === box) return;
          const a = other.querySelector('audio');
          if (a && !a.paused) a.pause();
        });
        setPlaying(true);
      });
      audio.addEventListener('pause', () => setPlaying(false));
      audio.addEventListener('ended', () => {
        setPlaying(false);
        setProgress(0);
        if (timeEl) timeEl.textContent = '0:00';
      });
      seek.addEventListener('input', () => {
        const frac = Number(seek.value) / 1000;
        if (isFinite(audio.duration) && audio.duration > 0) {
          audio.currentTime = frac * audio.duration;
          if (timeEl) timeEl.textContent = formatVoiceTime(Math.floor(audio.currentTime));
        }
        setProgress(frac);
      });
    }

    function toggleVoicePlayback(btn) {
      const box = btn.closest('.voice-message');
      const audio = box && box.querySelector('audio');
      if (!audio) return;
      playClick();
      if (audio.paused) {
        const p = audio.play();
        if (p && p.catch) p.catch(() => showToast('Не удалось воспроизвести аудио.'));
      } else {
        audio.pause();
      }
    }

    function cleanupVoiceUI() {
      if (voiceTimerInterval) { clearInterval(voiceTimerInterval); voiceTimerInterval = null; }
      if (voiceStream) { voiceStream.getTracks().forEach(t => { try { t.stop(); } catch (e) { } }); }
      voiceStream = null;
      voiceRecorder = null;
      voiceChunks = [];
      voiceSeconds = 0;
      voiceContactId = null;
      const banner = document.getElementById('recordingBanner');
      if (banner) banner.classList.remove('active');
      const btn = document.getElementById('chatActionBtn');
      if (btn) btn.classList.remove('recording');
      if (typeof updateChatActionButton === 'function') updateChatActionButton();
      const timer = document.getElementById('recordingTimer');
      if (timer) timer.textContent = '00:00';
    }

    async function startVoiceRecording() {
      if (voiceRecorder) { stopAndSendVoice(); return; }
      if (!activeId) { showToast('Выберите контакт!'); return; }
      if (blockedContacts.has(activeId)) { showToast('Вы заблокировали пользователя!'); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
        showToast('Запись голоса не поддерживается этим браузером. Откройте сайт по HTTPS (например, GitHub Pages) или в Chrome/Edge.');
        return;
      }
      try {
        voiceStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) {
        showToast('Не удалось получить доступ к микрофону. Разрешите доступ в настройках браузера.');
        return;
      }
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
      voiceMime = '';
      for (const mime of candidates) {
        try { if (MediaRecorder.isTypeSupported(mime)) { voiceMime = mime; break; } } catch (e) { }
      }
      try {
        voiceRecorder = voiceMime
          ? new MediaRecorder(voiceStream, { mimeType: voiceMime })
          : new MediaRecorder(voiceStream);
      } catch (e) {
        cleanupVoiceUI();
        showToast('Не удалось начать запись: ' + (e.message || e));
        return;
      }
      voiceChunks = [];
      voiceCancelled = false;
      voiceSeconds = 0;
      voiceContactId = activeId;
      playClick();

      const banner = document.getElementById('recordingBanner');
      if (banner) banner.classList.add('active');
      if (typeof updateChatActionButton === 'function') updateChatActionButton();
      const timer = document.getElementById('recordingTimer');
      if (timer) timer.textContent = '00:00';

      voiceRecorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) voiceChunks.push(e.data);
      };
      voiceRecorder.onstop = () => handleVoiceStop();

      voiceRecorder.start();
      voiceTimerInterval = setInterval(() => {
        voiceSeconds++;
        const el = document.getElementById('recordingTimer');
        if (el) el.textContent = formatVoiceTime(voiceSeconds);
        if (voiceSeconds >= 300) stopAndSendVoice(); // ограничение 5 минут
      }, 1000);
    }

    function cancelVoice() {
      playClick();
      if (!voiceRecorder) { cleanupVoiceUI(); return; }
      voiceCancelled = true;
      if (voiceRecorder.state !== 'inactive') {
        try { voiceRecorder.stop(); } catch (e) { cleanupVoiceUI(); }
      } else {
        cleanupVoiceUI();
      }
    }

    function stopAndSendVoice() {
      if (!voiceRecorder) return;
      voiceCancelled = false;
      if (voiceRecorder.state !== 'inactive') {
        try { voiceRecorder.stop(); } catch (e) { cleanupVoiceUI(); }
      } else {
        handleVoiceStop();
      }
    }

    function handleVoiceStop() {
      const cancelled = voiceCancelled;
      const chunks = voiceChunks.slice();
      const mime = (voiceRecorder && voiceRecorder.mimeType) || voiceMime || 'audio/webm';
      const duration = voiceSeconds;
      const contactId = voiceContactId;
      cleanupVoiceUI();

      if (cancelled || !chunks.length) return;
      if (duration < 1) {
        showToast('Запись слишком короткая — удерживайте кнопку чуть дольше.');
        return;
      }
      const baseMime = mime.split(';')[0] || 'audio/webm';
      const ext = baseMime.includes('mp4') ? 'm4a' : (baseMime.includes('ogg') ? 'ogg' : 'webm');
      const blob = new Blob(chunks, { type: baseMime });
      const filename = 'voice-' + Date.now() + '.' + ext;
      let file = blob;
      try { file = new File([blob], filename, { type: baseMime }); } catch (e) { }
      sendMedia('audio', file, filename, contactId, duration);
    }

    function shareLocation() {
      closeAttachmentMenu();
      playClick();
      if (!activeId) {showToast('Выберите контакт!'); return;}
      if (blockedContacts.has(activeId)) {showToast('Вы заблокировали пользователя!'); return;}

      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            const lat = position.coords.latitude;
            const lon = position.coords.longitude;
            const locationText = `Координаты: ${lat.toFixed(4)}, ${lon.toFixed(4)}`;
            const mapLink = `https://www.google.com/maps?q=${lat},${lon}`;
            if (!threads[activeId]) threads[activeId] = [];
            const msgObj = {who: 'me', text: '', time: getNowTime(), id: liveBackend.newId(), type: 'location', locationData: {lat, lon, link: mapLink, text: locationText}, read: false};
            liveBackend.enqueueMessage(activeId, msgObj);
          },
          (error) => {
            showToast('Не удалось получить геолокацию. Возможно, доступ запрещен. Отправляем тестовую локацию (Москва).');
            const lat = 55.7558, lon = 37.6173;
            const locationText = `Координаты: ${lat.toFixed(4)}, ${lon.toFixed(4)} (Тест)`;
            const mapLink = `https://www.google.com/maps?q=${lat},${lon}`;
            if (!threads[activeId]) threads[activeId] = [];
            const msgObj = {who: 'me', text: '', time: getNowTime(), id: liveBackend.newId(), type: 'location', locationData: {lat, lon, link: mapLink, text: locationText}, read: false};
            liveBackend.enqueueMessage(activeId, msgObj);
          }
        );
      } else {
        showToast('Геолокация не поддерживается вашим браузером.');
      }
    }

    function openPollModal() {
      closeAttachmentMenu(); playClick(); document.getElementById('poll-question').value = '';
      document.getElementById('poll-anonymous').checked = false;
      const container = document.getElementById('poll-options-container'); container.innerHTML = '';
      addPollOptionField(); addPollOptionField(); document.getElementById('modal-create-poll').classList.add('active');
    }
    function addPollOptionField() {
      playClick(); const container = document.getElementById('poll-options-container');
      const count = container.querySelectorAll('.poll-option-input').length + 1;
      const row = document.createElement('div'); row.className = 'poll-option-row';
      row.innerHTML = `<input type="text" class="poll-option-input" placeholder="Вариант ${count}"><button class="poll-remove-btn" onclick="this.parentElement.remove()"><span data-icon="close"></span></button>`;
      container.appendChild(row); row.querySelector('input').focus();
    }
    function createPoll() {
      const question = document.getElementById('poll-question').value.trim(); if (!question) {showToast('Введите вопрос!'); return;}
      const isAnon = document.getElementById('poll-anonymous').checked;
      const inputs = document.querySelectorAll('.poll-option-input'); const options = [];
      
      inputs.forEach(inp => {
        const val = inp.value.trim(); 
        if (val) options.push({text: val, votes: 0, voters: []});
      });
      
      if (options.length < 2) {showToast('Нужно минимум 2 варианта ответа!'); return;}
      if (!activeId) {showToast('Выберите контакт!'); return;}
      if (blockedContacts.has(activeId)) {showToast('Вы заблокировали пользователя!'); return;}
      
      playClick(); if (!threads[activeId]) threads[activeId] = [];
      const msgObj = {who: 'me', text: '', time: getNowTime(), id: liveBackend.newId(), type: 'poll', question: question, options: options, voted: false, myVote: null, read: false, isAnonymous: isAnon};
      if (replyToMsg) {msgObj.replyTo = {id: replyToMsg.id, name: replyToMsg.author || contacts.find(x => x.id === activeId).name, text: replyToMsg.text || 'Опрос'}; cancelReply();}

      closeModal('modal-create-poll');
      liveBackend.enqueueMessage(activeId, msgObj);
    }

    function votePoll(msgId, optionIndex) {
      if (!activeId) return; const thread = threads[activeId]; if (!thread) return;
      const msg = thread.find(m => m.id === msgId); if (!msg) return;
      
      playClick();
      
      if (msg.voted && msg.myVote !== null) {
        msg.options[msg.myVote].votes--;
        if (!msg.isAnonymous && msg.options[msg.myVote].voters) {
          msg.options[msg.myVote].voters = msg.options[msg.myVote].voters.filter(v => v.name !== myProfile.name);
        }
      }
      
      msg.options[optionIndex].votes++; 
      if (!msg.isAnonymous) {
        if (!msg.options[optionIndex].voters) msg.options[optionIndex].voters = [];
        msg.options[optionIndex].voters = msg.options[optionIndex].voters.filter(v => v.name !== myProfile.name);
        msg.options[optionIndex].voters.push({ name: myProfile.name, avatar: myProfile.avatar });
      }
      
      msg.voted = true; msg.myVote = optionIndex; 
      liveBackend.persistMessage(activeId, msg);
      
      const pillEl = document.querySelector(`.msg[data-id="${msgId}"] .poll-option-result[data-index="${optionIndex}"]`);
      if (pillEl) { pillEl.classList.add('vote-anim'); setTimeout(() => pillEl.classList.remove('vote-anim'), 300); }
      
      renderChat();
    }

    // === КОНТЕКСТНОЕ МЕНЮ ===
    // Открывает меню действий для сообщения и держит его целиком в пределах
    // экрана: у нижнего края меню раскрывается вверх, у правого — сдвигается влево.
    function openMessageContextMenu(msgEl, x, y) {
      if (!msgEl) return;
      const msgId = msgEl.dataset.id;
      const c = contacts.find(ct => ct.id === activeId); if (!c) return;
      const found = (threads[activeId] || []).find(m => m.id === msgId); if (!found) return;
      contextTargetMsg = found;

      // Update Pin button text
      const isPinned = pinnedMessages[activeId] === contextTargetMsg.id;
      const pinText = document.getElementById('pinMenuText');
      if (pinText) pinText.textContent = isPinned ? 'Открепить' : 'Закрепить';

      // Редактировать можно только свои текстовые сообщения.
      const editBtn = document.getElementById('editMenuBtn');
      if (editBtn) {
        const canEdit = contextTargetMsg.who === 'me' &&
          (!contextTargetMsg.type || contextTargetMsg.type === 'text');
        editBtn.style.display = canEdit ? 'flex' : 'none';
      }
      const copyBtn = document.getElementById('copyMenuBtn');
      if (copyBtn) {
        const canCopy = Boolean(contextTargetMsg.text) || contextTargetMsg.type === 'poll';
        copyBtn.style.display = canCopy ? 'flex' : 'none';
      }

      // Сначала показываем меню, чтобы знать его реальные размеры,
      // затем ставим так, чтобы оно полностью помещалось на экране.
      contextMenu.style.left = '8px';
      contextMenu.style.top = '8px';
      contextMenu.classList.add('active');
      contextMenuOpenedAt = Date.now();
      const rect = contextMenu.getBoundingClientRect();
      const margin = 10;
      let leftPos = x - 200;
      let topPos = y;
      if (leftPos + rect.width > window.innerWidth - margin) leftPos = window.innerWidth - rect.width - margin;
      if (leftPos < margin) leftPos = margin;
      if (topPos + rect.height > window.innerHeight - margin) topPos = y - rect.height - 10;
      if (topPos < margin) topPos = margin;
      contextMenu.style.left = leftPos + 'px';
      contextMenu.style.top = topPos + 'px';
    }

    function openContextMenuFromEvent(e, msgEl) {
      window.getSelection().removeAllRanges();
      openMessageContextMenu(msgEl, e.clientX, e.clientY);
    }

    messagesEl.addEventListener('dblclick', (e) => {
      const msgEl = e.target.closest('.msg'); if (!msgEl) return;
      openContextMenuFromEvent(e, msgEl);
    });

    // Правая кнопка мыши открывает то же меню, как в Telegram.
    messagesEl.addEventListener('contextmenu', (e) => {
      const msgEl = e.target.closest('.msg'); if (!msgEl) return;
      e.preventDefault();
      openContextMenuFromEvent(e, msgEl);
    });

    function addReaction(emoji) {
      if (!contextTargetMsg) return;
      playClick();
      if (!contextTargetMsg.reactions) contextTargetMsg.reactions = {};

      // Если пользователь уже ставил ЭТУ реакцию — убираем её (toggle off)
      if (contextTargetMsg.reactions[emoji] && contextTargetMsg.reactions[emoji].includes(myProfile.name)) {
        contextTargetMsg.reactions[emoji] = contextTargetMsg.reactions[emoji].filter(u => u !== myProfile.name);
        if (contextTargetMsg.reactions[emoji].length === 0) delete contextTargetMsg.reactions[emoji];
      } else {
        // Лимит 1 реакция на сообщение: убираем пользователя из ВСЕХ других реакций
        Object.keys(contextTargetMsg.reactions).forEach(key => {
          contextTargetMsg.reactions[key] = contextTargetMsg.reactions[key].filter(u => u !== myProfile.name);
          if (contextTargetMsg.reactions[key].length === 0) delete contextTargetMsg.reactions[key];
        });
        // Добавляем новую реакцию
        if (!contextTargetMsg.reactions[emoji]) contextTargetMsg.reactions[emoji] = [];
        contextTargetMsg.reactions[emoji].push(myProfile.name);
      }

      contextMenu.classList.remove('active');
      liveBackend.persistMessage(activeId, contextTargetMsg);
      renderChat();
    }

    // === NEW: PIN MESSAGE ===
    function actionPin() {
      if (!contextTargetMsg) return;
      playClick();
      const wasPinned = pinnedMessages[activeId] === contextTargetMsg.id;
      if (wasPinned) {
        delete pinnedMessages[activeId];
      } else {
        pinnedMessages[activeId] = contextTargetMsg.id;
      }
      const pinnedContact = contacts.find(x => x.id === activeId);
      if (pinnedContact) {
        pinnedContact.pinned = pinnedMessages[activeId] || null;
        liveBackend.updateContact(pinnedContact);
      }
      contextMenu.classList.remove('active');
      renderChat();
      if (typeof showToast === 'function') showToast(wasPinned ? 'Сообщение откреплено' : 'Сообщение закреплено');
    }

    function unpinMessage() {
      playClick();
      delete pinnedMessages[activeId];
      const pinnedContact = contacts.find(x => x.id === activeId);
      if (pinnedContact) {
        pinnedContact.pinned = null;
        liveBackend.updateContact(pinnedContact);
      }
      renderChat();
      if (typeof showToast === 'function') showToast('Сообщение откреплено');
    }
    function scrollToMessage(msgId) {
      playClick();
      const msgEl = messagesEl.querySelector(`.msg[data-id="${msgId}"]`);
      if (!msgEl) return;
      msgEl.scrollIntoView({behavior: 'smooth', block: 'center'});
      msgEl.classList.remove('highlight-flash');
      void msgEl.offsetWidth; // перезапуск анимации
      msgEl.classList.add('highlight-flash');
      setTimeout(() => msgEl.classList.remove('highlight-flash'), 1300);
    }
    function renderPinnedBanner() {
      if (pinnedMessages[activeId]) {
        const msg = threads[activeId].find(m => m.id === pinnedMessages[activeId]);
        if (msg) {
          let text = msg.text || 'Медиафайл';
          if (msg.type === 'poll') text = 'Опрос';
          if (msg.type === 'location') text = 'Геолокация';
          pinnedContent.innerHTML = `<b>${msg.author || contacts.find(x => x.id === activeId).name}:</b> ${text}`;
          pinnedContent.onclick = () => scrollToMessage(msg.id);
          pinnedContent.style.cursor = 'pointer';
          pinnedBanner.classList.add('active');
          return;
        }
      }
      pinnedBanner.classList.remove('active');
    }

    // === NEW: MUTE/BLOCK ===
    function toggleMute() {
      if (!activeId) return;
      playClick();
      const c = contacts.find(x => x.id === activeId);
      if (mutedContacts.has(activeId)) {
        mutedContacts.delete(activeId);
        document.getElementById('mute-btn').innerHTML = `${ic('volumeOff')} Заглушить`;
      } else {
        mutedContacts.add(activeId);
        document.getElementById('mute-btn').innerHTML = `${ic('volumeOn')} Включить звук`;
      }
      if (c) {c.muted = mutedContacts.has(activeId); liveBackend.updateContact(c);}
      if (typeof showToast === 'function') showToast(mutedContacts.has(activeId) ? 'Уведомления чата отключены' : 'Уведомления чата включены');
    }

    // Сохраняет состояние блокировки на сервере; при ошибке откатывает UI.
    async function setBlockedState(c, blocked) {
      if (!c) return false;
      const prev = blockedContacts.has(c.id);
      if (blocked) blockedContacts.add(c.id); else blockedContacts.delete(c.id);
      c.blocked = blocked;
      renderChat();
      if (liveBackend.isReady()) {
        const res = await liveBackend.updateContact(c);
        if (res && res.ok === false) {
          if (prev) blockedContacts.add(c.id); else blockedContacts.delete(c.id);
          c.blocked = prev;
          renderChat(); renderContacts();
          showToast('Не удалось сохранить блокировку: ' + (res.error || 'ошибка сети'));
          return false;
        }
      }
      if (blocked) unreadCounts[c.id] = 0;
      renderContacts();
      if (typeof renderBlockedUsersList === 'function') renderBlockedUsersList();
      return true;
    }

    async function toggleBlock() {
      if (!activeId) return;
      const c = contacts.find(x => x.id === activeId);
      if (!c) return;
      if (c.isGroup) { showToast('Блокировка доступна только для личных диалогов.'); return; }
      playClick();
      const wasBlocked = blockedContacts.has(activeId);
      if (!wasBlocked) {
        // Как в Telegram: при блокировке можно сразу очистить историю чата у себя.
        let choice = true;
        if (typeof tgConfirm === 'function') {
          choice = await tgConfirm(
            'Заблокировать пользователя «' + c.name + '»? Он не сможет писать вам и звонить, пока вы его не разблокируете.',
            { okText: 'Заблокировать', altText: 'Заблокировать и очистить чат', altDanger: false, danger: true }
          );
        } else {
          choice = window.confirm('Заблокировать пользователя «' + c.name + '»?');
        }
        if (!choice) return;
        const ok = await setBlockedState(c, true);
        if (!ok) return;
        if (choice === 'alt') {
          const list = (typeof threads !== 'undefined' && threads[activeId]) ? threads[activeId] : [];
          if (typeof hiddenMessages !== 'undefined') list.forEach(m => hiddenMessages.add(m.id));
          threads[activeId] = [];
          if (typeof pinnedMessages !== 'undefined' && pinnedMessages[activeId]) {
            delete pinnedMessages[activeId];
            if (c.pinned) { c.pinned = null; liveBackend.updateContact(c); }
          }
          if (liveBackend.isReady() && c.conversationId && liveBackend.hideConversationMessages) {
            liveBackend.hideConversationMessages(c.conversationId).catch(() => { });
          }
          renderChat(); renderContacts();
        }
        if (typeof showToast === 'function') showToast('Пользователь заблокирован');
      } else {
        const ok = await setBlockedState(c, false);
        if (ok && typeof showToast === 'function') showToast('Пользователь разблокирован');
      }
    }

    function actionReply() {
      if (!contextTargetMsg) return;
      startReplyToMessage(contextTargetMsg, true);
      if (typeof contextMenu !== 'undefined' && contextMenu) contextMenu.classList.remove('active');
    }

    // Единая точка для ответа: из контекстного меню, двойного клика и свайпа.
    function startReplyToMessage(msg, focusInput) {
      if (!msg) return false;
      playClick();
      replyToMsg = msg;
      document.getElementById('replyName').textContent = msg.who === 'me' ? myProfile.name : (msg.author || (contacts.find(x => x.id === activeId) || {}).name || '');
      let text = msg.text || 'Медиафайл';
      if (msg.type === 'poll') text = 'Опрос';
      if (msg.type === 'location') text = 'Геолокация';
      if (msg.type === 'image') text = 'Фото';
      if (msg.type === 'video') text = 'Видео';
      if (msg.type === 'audio') text = 'Голосовое сообщение';
      if (msg.type === 'file') text = msg.filename || 'Файл';
      document.getElementById('replyText').textContent = text;
      document.getElementById('replyBanner').classList.add('active');
      if (focusInput !== false) {
        try { inputEl.focus({ preventScroll: true }); } catch (e) { inputEl.focus(); }
      }
      return true;
    }

    function replyToMessageById(msgId) {
      if (!msgId || !activeId || !threads[activeId]) return false;
      const msg = threads[activeId].find(m => m.id === msgId);
      if (!msg) return false;
      return startReplyToMessage(msg, false);
    }

    // Свайп вправо по сообщению/медиа — ответ, как в Telegram.
    (function initMessageSwipeReply() {
      if (!messagesEl) return;
      let swipe = null;
      let longPressTimer = null;
      const SWIPE_TRIGGER = 56;
      const SWIPE_MAX_SHIFT = 64;

      const clearLongPress = () => {
        if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
      };

      const resetSwipeEl = (s, animate) => {
        if (!s || !s.el) return;
        s.el.style.transition = animate ? 'transform .16s ease' : 'none';
        s.el.style.transform = '';
        if (animate) setTimeout(() => { if (s.el) s.el.style.transition = ''; }, 180);
      };

      messagesEl.addEventListener('touchstart', e => {
        clearLongPress();
        if (e.touches.length !== 1 || isSelectMode) { swipe = null; return; }
        const target = e.target;
        if (target.closest('a, button, input, textarea, select, video, audio, .voice-message, .story-reply-bar')) { swipe = null; return; }
        const msgEl = target.closest('.msg');
        if (!msgEl) { swipe = null; return; }
        const startX = e.touches[0].clientX;
        const startY = e.touches[0].clientY;
        swipe = { el: msgEl, id: msgEl.dataset.id, x: startX, y: startY, dx: 0, dy: 0, active: false };

        // Долгое нажатие по сообщению открывает меню действий, как в Telegram.
        clearLongPress();
        longPressTimer = setTimeout(() => {
          longPressTimer = null;
          if (!swipe || swipe.active) return;
          if (Math.abs(swipe.dx) > 8 || Math.abs(swipe.dy) > 8) return;
          const el = swipe.el;
          swipe = null;
          try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { }
          openMessageContextMenu(el, startX, startY);
        }, 480);
      }, { passive: true });

      messagesEl.addEventListener('touchmove', e => {
        if (!swipe) return;
        const t = e.touches[0];
        const dx = t.clientX - swipe.x;
        const dy = t.clientY - swipe.y;
        swipe.dx = dx; swipe.dy = dy;
        if (longPressTimer && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) clearLongPress();
        if (!swipe.active) {
          // Ждём явного горизонтального свайпа вправо, чтобы не мешать прокрутке.
          if (dx > 8 && Math.abs(dx) > Math.abs(dy) * 1.3) {
            swipe.active = true;
            swipe.el.style.transition = 'none';
            swipe.el.classList.add('swiping-reply');
          } else if (Math.abs(dy) > 8 || Math.abs(dx) > 8) {
            swipe = null;
          }
          return;
        }
        if (dx <= 0) {
          swipe.el.style.transform = '';
          return;
        }
        // Небольшое сопротивление после предела, чтобы свайп ощущался живым.
        const shift = Math.min(SWIPE_MAX_SHIFT, dx);
        swipe.el.style.transform = `translateX(${shift}px)`;
      }, { passive: true });

      const finishSwipe = (e, cancelled) => {
        clearLongPress();
        if (!swipe) return;
        const s = swipe; swipe = null;
        s.el.classList.remove('swiping-reply');
        const dx = s.dx, dy = s.dy;
        const touch = e && e.changedTouches && e.changedTouches[0];
        const finalDx = touch ? touch.clientX - s.x : dx;
        const finalDy = touch ? touch.clientY - s.y : dy;
        resetSwipeEl(s, true);
        if (cancelled) return;
        if (s.active && finalDx >= SWIPE_TRIGGER && Math.abs(finalDy) < 60 && Math.abs(finalDx) > Math.abs(finalDy) * 1.2) {
          replyToMessageById(s.id);
        }
      };
      messagesEl.addEventListener('touchend', e => finishSwipe(e, false), { passive: true });
      messagesEl.addEventListener('touchcancel', e => finishSwipe(e, true), { passive: true });
    })();

    function cancelReply() {replyToMsg = null; document.getElementById('replyBanner').classList.remove('active'); playClick();}

    function actionForward() {
      if (!contextTargetMsg) return; playClick(); contextMenu.classList.remove('active');
      const list = document.getElementById('forward-contact-list'); list.innerHTML = '';
      contacts.forEach(c => {
        const div = document.createElement('div'); div.style.cssText = 'padding:10px;cursor:pointer;border-bottom:1px solid var(--border-dark);display:flex;align-items:center;gap:10px;transition:background .15s;';
        div.innerHTML = `<div class="contact-avatar-container">${renderAvatar(c.avatar)}</div><div style="font-weight:bold;">${c.name}</div>`;
        div.onmouseover = () => div.style.background = 'var(--tg-hover)';
        div.onmouseout = () => div.style.background = '';
        div.onclick = () => forwardTo(c.id); list.appendChild(div);
      });
      document.getElementById('modal-forward').classList.add('active');
    }
    function forwardTo(contactId) {
      if (!contextTargetMsg) return; playClick(); if (!threads[contactId]) threads[contactId] = [];
      const forwardedMsg = JSON.parse(JSON.stringify(contextTargetMsg));
      forwardedMsg.id = liveBackend.newId(); forwardedMsg.time = getNowTime(); forwardedMsg.who = 'me';
      forwardedMsg.forwardedFrom = contextTargetMsg.author || contacts.find(x => x.id === activeId).name;
      closeModal('modal-forward');
      liveBackend.enqueueMessage(contactId, forwardedMsg);
      if (typeof showToast === 'function') showToast('Сообщение переслано');
    }

    async function actionCopy() {
      if (!contextTargetMsg) return;
      let text = contextTargetMsg.text || '';
      if (contextTargetMsg.type === 'poll') text = contextTargetMsg.question || '';
      if (!text) return;
      playClick();
      contextMenu.classList.remove('active');
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          throw new Error('no clipboard api');
        }
      } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (err) { }
        document.body.removeChild(ta);
      }
      if (typeof showToast === 'function') showToast('Сообщение скопировано');
    }

    function actionEdit() {
      if (!contextTargetMsg) return;
      if (contextTargetMsg.who !== 'me') {
        showToast('Можно редактировать только свои сообщения.');
        contextMenu.classList.remove('active');
        return;
      }
      if (contextTargetMsg.type && contextTargetMsg.type !== 'text') {
        showToast('Можно редактировать только текстовые сообщения.');
        contextMenu.classList.remove('active');
        return;
      }
      playClick();
      editingMsg = contextTargetMsg;
      document.getElementById('edit-message-text').value = contextTargetMsg.text || '';
      contextMenu.classList.remove('active');
      document.getElementById('modal-edit-message').classList.add('active');
      setTimeout(() => document.getElementById('edit-message-text').focus(), 60);
    }

    async function saveEditedMessage() {
      const ta = document.getElementById('edit-message-text');
      const text = ta.value.trim();
      if (!text || !editingMsg) return;
      const msg = editingMsg;
      if (text === msg.text) { closeModal('modal-edit-message'); editingMsg = null; return; }
      msg.text = text;
      msg.editedAt = new Date().toISOString();
      closeModal('modal-edit-message');
      renderChat();
      if (activeId === 'saved_messages' && typeof persistSavedMessages === 'function') persistSavedMessages();
      const target = msg;
      editingMsg = null;
      if (liveBackend.isReady()) {
        const res = await liveBackend.editMessage(target.id, text);
        if (res && res.ok && res.message) {
          target.editedAt = res.message.editedAt || target.editedAt;
        }
      }
      if (typeof showToast === 'function') showToast('Сообщение изменено');
    }

    function actionSelect() {
      if (!contextTargetMsg) return; playClick(); isSelectMode = true; selectedMsgs.clear();
      selectedMsgs.add(contextTargetMsg.id); document.getElementById('selectToolbar').classList.add('active');
      document.getElementById('selectedCount').textContent = `Выбрано: ${selectedMsgs.size}`;
      contextMenu.classList.remove('active'); renderChat();
    }
    function closeSelectMode() {playClick(); isSelectMode = false; selectedMsgs.clear(); document.getElementById('selectToolbar').classList.remove('active'); renderChat();}
    function toggleSelectMsg(msgId) {
      if (!isSelectMode) return; if (selectedMsgs.has(msgId)) selectedMsgs.delete(msgId); else selectedMsgs.add(msgId);
      document.getElementById('selectedCount').textContent = `Выбрано: ${selectedMsgs.size}`; renderChat();
    }
    async function deleteSelected() {
      if (selectedMsgs.size === 0) return;
      const c = contacts.find(x => x.id === activeId); if (!c) return;
      const isAdmin = (c.isGroup && c.admin === myProfile.name) || !!c.channelOwner;
      const ids = Array.from(selectedMsgs);
      const list = (threads[activeId] || []).slice();
      // «Удалить у всех» доступно, если среди выбранных только свои сообщения
      // (или вы администратор группы/канала). Иначе — только «Удалить у меня».
      const canAll = ids.every(id => {
        const m = list.find(x => x.id === id);
        return m && (m.who === 'me' || isAdmin);
      });
      let choice;
      if (canAll) {
        choice = typeof tgConfirm === 'function'
          ? await tgConfirm(`Удалить выбранные сообщения (${ids.length})?`, { okText: 'Удалить у всех', altText: 'Удалить у меня', altDanger: false, danger: true })
          : (window.confirm(`Удалить ${ids.length} сообщений?`) ? true : false);
        if (!choice) return;
      } else {
        choice = (typeof tgConfirm === 'function'
          ? await tgConfirm(`Удалить выбранные сообщения (${ids.length}) только у себя? У других участников они останутся.`, { okText: 'Удалить у меня', danger: true })
          : window.confirm(`Удалить ${ids.length} сообщений у себя?`)) ? 'alt' : false;
        if (!choice) return;
      }
      playTrashSound();
      if (choice === 'alt') {
        for (const id of ids) {
          if (typeof hiddenMessages !== 'undefined') hiddenMessages.add(id);
          if (liveBackend.isReady() && liveBackend.hideMessageForMe) {
            const r = await liveBackend.hideMessageForMe(id);
            if (r && r.ok === false) showToast('Не удалось скрыть часть сообщений: ' + (r.error || 'ошибка'));
          }
        }
        threads[activeId] = list.filter(m => !selectedMsgs.has(m.id));
        if (activeId === 'saved_messages' && typeof persistSavedMessages === 'function') persistSavedMessages();
        closeSelectMode(); renderContacts();
        if (typeof showToast === 'function') showToast('Сообщения удалены у вас');
        return;
      }
      ids.forEach(id => liveBackend.deleteMessage(id));
      threads[activeId] = list.filter(m => !selectedMsgs.has(m.id));
      if (typeof pinnedMessages !== 'undefined' && ids.includes(pinnedMessages[activeId])) {
        delete pinnedMessages[activeId];
        if (c.pinned) { c.pinned = null; liveBackend.updateContact(c); }
      }
      closeSelectMode(); renderContacts();
      if (typeof showToast === 'function') showToast('Сообщения удалены у всех');
    }
    function forwardSelected() {
      if (selectedMsgs.size === 0) return; playClick();
      const list = document.getElementById('forward-contact-list'); list.innerHTML = '';
      contacts.forEach(c => {
        const div = document.createElement('div'); div.style.cssText = 'padding:10px;cursor:pointer;border-bottom:1px solid var(--border-dark);display:flex;align-items:center;gap:10px;';
        div.innerHTML = `<div class="contact-avatar-container">${renderAvatar(c.avatar)}</div><div style="font-weight:bold;">${c.name}</div>`;
        div.onclick = () => {
          if (!threads[c.id]) threads[c.id] = [];
          selectedMsgs.forEach(id => {
            const msg = threads[activeId].find(m => m.id === id);
            if (msg) {
              const fwd = JSON.parse(JSON.stringify(msg));
              fwd.id = liveBackend.newId(); fwd.time = getNowTime(); fwd.who = 'me';
              liveBackend.enqueueMessage(c.id, fwd);
            }
          });
          closeModal('modal-forward'); closeSelectMode();
        };
        list.appendChild(div);
      });
      document.getElementById('modal-forward').classList.add('active');
    }
    async function actionDelete() {
      if (!contextTargetMsg) return; playClick();
      const c = contacts.find(x => x.id === activeId); if (!c) return;
      const msg = contextTargetMsg;
      contextMenu.classList.remove('active');
      const isAdmin = (c.isGroup && c.admin === myProfile.name) || !!c.channelOwner;
      const canDeleteAll = msg.who === 'me' || isAdmin;
      let choice;
      if (canDeleteAll) {
        // Как в Telegram: своё (или любое для админа) сообщение можно удалить
        // у всех или только у себя.
        choice = typeof tgConfirm === 'function'
          ? await tgConfirm('Удалить это сообщение?', { okText: 'Удалить у всех', altText: 'Удалить у меня', altDanger: false, danger: true })
          : (window.confirm('Удалить это сообщение?') ? true : false);
        if (!choice) return;
      } else {
        // Чужое сообщение — только «Удалить у меня», без вреда для собеседника.
        const ok = typeof tgConfirm === 'function'
          ? await tgConfirm('Удалить это сообщение только у себя? У других участников оно останется.', { okText: 'Удалить у меня', danger: true })
          : window.confirm('Удалить это сообщение у себя?');
        if (!ok) return;
        choice = 'alt';
      }
      playTrashSound();
      if (choice === 'alt') {
        await hideMessageForMe(msg.id);
        if (typeof showToast === 'function') showToast('Сообщение удалено у вас');
        return;
      }
      liveBackend.deleteMessage(msg.id);
      threads[activeId] = (threads[activeId] || []).filter(m => m.id !== msg.id);
      if (typeof pinnedMessages !== 'undefined' && pinnedMessages[activeId] === msg.id) {
        delete pinnedMessages[activeId];
        if (c.pinned) { c.pinned = null; liveBackend.updateContact(c); }
      }
      renderChat(); renderContacts();
      if (activeId === 'saved_messages' && typeof persistSavedMessages === 'function') persistSavedMessages();
      if (typeof showToast === 'function') showToast('Сообщение удалено у всех');
    }

    function promoteMember(groupId, memberName) {
      playClick(); const g = contacts.find(x => x.id === groupId); if (!g) return;
      g.admin = memberName; liveBackend.updateContact(g);
      showToast(`${memberName} теперь администратор группы.`); toggleContactProfile({stopPropagation: () => { }});
    }
    async function kickMember(groupId, memberName) {
      const ok = typeof tgConfirm === 'function'
        ? await tgConfirm(`Исключить ${memberName} из группы?`, { okText: 'Исключить', danger: true })
        : window.confirm(`Исключить ${memberName} из группы?`);
      if (!ok) return;
      playTrashSound();
      const g = contacts.find(x => x.id === groupId); if (!g) return;
      g.members = g.members.filter(name => name !== memberName); liveBackend.updateContact(g);
      renderChat(); toggleContactProfile({stopPropagation: () => { }});
      if (typeof showToast === 'function') showToast('Участник исключён из группы');
    }

    inputEl.addEventListener('keydown', e => {if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) playTypeSound();});

    // === NEW: RENDER CONTACTS WITH UNREAD BADGE ===
