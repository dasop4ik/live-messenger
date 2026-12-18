    function renderContacts() {
      contactListEl.innerHTML = '';
      const rawQ = document.getElementById('search-input').value.toLowerCase().trim();
      const q = rawQ.startsWith('@') ? rawQ.slice(1) : rawQ;
      const folder = (typeof activeFolder !== 'undefined' && activeFolder) ? activeFolder : 'all';

      const filtered = contacts.filter(c => {
        const isArchived = archivedContacts.has(c.id);
        if (folder === 'archive') { if (!isArchived) return false; }
        else if (isArchived) return false;
        if (folder === 'groups' && (!c.isGroup || c.isChannel)) return false;
        if (folder === 'channels' && !c.isChannel) return false;
        if (folder === 'private' && c.isGroup) return false;
        if (folder === 'unread' && !(unreadCounts[c.id] > 0)) return false;
        if (folder === 'channels' && q) {
          const matchCh = (c.name || '').toLowerCase().includes(q) || (c.username || '').toLowerCase().includes(q);
          if (!matchCh) return false;
        }
        if (!q) return true;
        if (c.isSaved) return 'избранное сохранённые заметки saved'.includes(q);
        const matchName = (c.name || '').toLowerCase().includes(q);
        const matchPhone = c.phone && c.phone.toLowerCase().includes(q);
        const matchUsername = c.username && c.username.toLowerCase().includes(q);
        return matchName || matchPhone || matchUsername;
      });

      const isPinnedChat = c => typeof pinnedChats !== 'undefined' && pinnedChats.has(c.id);
      filtered.sort((a, b) => {
        const pa = isPinnedChat(a) ? 1 : 0, pb = isPinnedChat(b) ? 1 : 0;
        if (pa !== pb) return pb - pa;
        const sa = a.isSaved ? 1 : 0, sb = b.isSaved ? 1 : 0;
        return sb - sa;
      });

      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'contacts-empty';
        empty.textContent = folder === 'archive' ? 'Архив пуст'
          : folder === 'unread' ? 'Нет непрочитанных чатов'
          : folder === 'groups' ? 'Нет групповых чатов'
          : folder === 'channels' ? 'Вы ещё не подписаны на каналы. Нажмите «Канал», чтобы создать или найти публичный канал.'
          : folder === 'private' ? 'Нет личных чатов'
          : 'Ничего не найдено';
        contactListEl.appendChild(empty);
        return;
      }

      filtered.forEach(c => {
        const div = document.createElement('div'); div.className = 'contact' + (c.id === activeId ? ' active' : '');
        let pt = c.phone || 'Hidden';
        let ah = renderAvatar(c.avatar);
        // Кружок статуса — маленький, на аватаре (как в Telegram).
        // Показывает реальное присутствие: в сети / отошёл / был(а) в сети …
        const presence = (!c.isGroup && !c.isSaved) ? getPresenceDotHtml(c.status, true, c.lastSeen, c.lastSeenVisibility) : '';

        let badgeHtml = '';
        if (unreadCounts[c.id] > 0) {
          badgeHtml = `<span class="unread-badge">${unreadCounts[c.id]}</span>`;
        }
        const pinned = isPinnedChat(c);

        let subline;
        if (c.isSaved) subline = 'Заметки и сохранённые сообщения';
        else if (c.isChannel) {
          const subs = c.subscribers || (c.members || []).length || 0;
          subline = `Канал · ${subs} ${pluralRu(subs, ['подписчик', 'подписчика', 'подписчиков'])}`;
        } else if (c.isGroup) {
          const cnt = (c.members || []).length;
          subline = `Группа · ${cnt} ${pluralRu(cnt, ['участник', 'участника', 'участников'])}`;
        } else {
          const stText = getStatusText(c.status, true, c.lastSeen, c.lastSeenVisibility);
          subline = (c.customStatus || '').trim() || stText;
        }

        const pinBtnHtml = `<div class="pin-contact-btn${pinned ? ' active' : ''}" title="${pinned ? 'Открепить чат' : 'Закрепить чат'}">${ic('pin')}</div>`;
        const actionsHtml = c.isSaved
          ? `<div class="contact-actions">${pinBtnHtml}</div>`
          : `<div class="contact-actions">${pinBtnHtml}<div class="edit-contact-btn" title="Изменить">${ic('edit')}</div><div class="delete-btn" title="Удалить">${ic('trash')}</div></div>`;
        const namePrefix = c.isSaved
          ? `${ic('bookmarkFill')} `
          : `${c.isChannel ? ic('megaphone') + ' ' : ''}${pinned ? `${ic('pin')} ` : ''}`;

        div.innerHTML = `<div class="contact-avatar-wrap"><div class="contact-avatar-container" onclick="event.stopPropagation(); openFullProfile('${c.id}')">${ah}</div>${presence}</div><div class="contact-info" onclick="event.stopPropagation(); selectContact('${c.id}')"><div class="contact-name">${namePrefix}${c.name} ${badgeHtml}</div><div class="contact-phone">${subline}</div></div>${actionsHtml}`;

        const pinEl = div.querySelector('.pin-contact-btn');
        if (pinEl) pinEl.onclick = e => {e.stopPropagation(); togglePinChat(c.id);};
        if (!c.isSaved) {
          const editEl = div.querySelector('.edit-contact-btn');
          if (editEl) editEl.onclick = e => {e.stopPropagation(); editContactFromList(c.id);};
          const delEl = div.querySelector('.delete-btn');
          if (delEl) delEl.onclick = e => {e.stopPropagation(); deleteContact(c.id);};
        }
        contactListEl.appendChild(div);
      });
    }

    function selectContact(id) {
      // Сохраняем черновик текущего чата и восстанавливаем черновик нового.
      if (typeof saveDraft === 'function') saveDraft();
      if (typeof hideTypingIndicator === 'function') hideTypingIndicator();
      if (typeof closeChatSearch === 'function') closeChatSearch(true);
      activeId = id;
      unreadCounts[id] = 0; // Reset unread
      contactProfilePopup.classList.remove('active');
      if (typeof restoreDraft === 'function') restoreDraft(id);
      const c = contacts.find(x => x.id === id);
      const canSendReceipts = typeof appSettings === 'undefined' || !appSettings || appSettings.readReceipts !== false;
      if (c && threads[id] && canSendReceipts) threads[id].forEach(m => { if (m.who === 'them') m.read = true; });
      if (c) liveBackend.markRead(c);
      renderContacts();
      renderChat();
      // На телефоне открываем область чата поверх списка контактов.
      document.body.classList.add('mobile-chat-open');
    }

    function mobileBackToList() {
      playClick();
      document.body.classList.remove('mobile-chat-open');
      if (typeof contactProfilePopup !== 'undefined' && contactProfilePopup) contactProfilePopup.classList.remove('active');
    }

    function editContactFromList(id) {
      playClick(); activeId = id; unreadCounts[id] = 0; renderContacts(); renderChat();
      const c = contacts.find(x => x.id === id); if (!c) return;
      document.getElementById('contact-popup-title').innerHTML = `${ic('user')} ${c.name}`;
      document.getElementById('contact-view-mode').style.display = 'none'; document.getElementById('contact-edit-mode').style.display = 'block';
      document.getElementById('edit-c-phone-container').style.display = 'none';
      document.getElementById('edit-c-bio-container').style.display = 'none';
      document.getElementById('edit-c-name').value = c.name || '';
      document.getElementById('edit-c-phone').value = c.phone || '';
      document.getElementById('edit-c-bio').value = c.bio || '';
      contactProfilePopup.classList.add('active'); infoCloud.classList.remove('active');
      document.body.classList.add('mobile-chat-open');
    }
    async function deleteContact(id) {
      const target = contacts.find(x => x.id === id);
      const ok = typeof tgConfirm === 'function'
        ? await tgConfirm('Удалить контакт' + (target && target.name ? ' «' + target.name + '»' : '') + '? Это действие нельзя отменить.', { okText: 'Удалить', danger: true })
        : window.confirm('Удалить контакт?');
      if (!ok) return; playTrashSound(); contactProfilePopup.classList.remove('active');
      if (callState.active && callState.contactId === id) endCall();
      archivedContacts.delete(id);
      if (liveBackend.isReady()) liveBackend.deleteContact(id);
      contacts = contacts.filter(c => c.id !== id); delete threads[id];
      if (activeId === id) activeId = contacts.length > 0 ? contacts[0].id : null;
      renderContacts(); renderChat();
      if (typeof showToast === 'function') showToast('Контакт удалён');
    }

    function openDetailedProfile(id) {
      activeId = id;
      unreadCounts[id] = 0;
      renderContacts();
      renderChat();
      if (contactProfilePopup.classList.contains('active')) {
        contactProfilePopup.classList.remove('active');
      }
      setTimeout(() => {
        toggleContactProfile({stopPropagation: () => { }});
      }, 50);
    }

    // Карточка профиля в стиле Telegram: большое фото, имя, @username,
    // статус и данные. Открывается по клику на любой аватар.
    let fullProfileContactId = null;

    function escapeProfileText(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function openFullProfile(id) {
      const c = contacts.find(x => x.id === id);
      if (!c) return;
      playClick();
      fullProfileContactId = id;

      const avatarEl = document.getElementById('up-avatar');
      avatarEl.innerHTML = c.avatar
        ? renderAvatar(c.avatar)
        : `<img src="${defaultAvatarUrl}" alt="avatar">`;
      avatarEl.classList.add('clickable');
      avatarEl.title = 'Открыть фото';
      avatarEl.onclick = () => openAvatarViewer(id);
      document.getElementById('up-name').textContent = c.name || 'Без имени';

      const usernameEl = document.getElementById('up-username');
      if (c.isChannel) {
        usernameEl.textContent = c.username ? '@' + c.username + ' · канал' : 'Канал';
      } else if (c.isGroup) {
        usernameEl.textContent = 'Групповой чат';
      } else {
        usernameEl.textContent = c.username ? '@' + c.username : '';
      }

      const statusEl = document.getElementById('up-status');
      const chanSubs = c.subscribers || (c.members || []).length || 0;
      if (c.isChannel) {
        statusEl.textContent = `Канал · ${chanSubs} ${pluralRu(chanSubs, ['подписчик', 'подписчика', 'подписчиков'])}`;
      } else if (c.isGroup) {
        statusEl.textContent = `Участников: ${(c.members || []).length}`;
      } else if (c.isSaved) {
        statusEl.textContent = 'Заметки';
      } else {
        statusEl.textContent = getStatusText(c.status, true, c.lastSeen, c.lastSeenVisibility);
      }

      const rows = [];
      if (c.isChannel) {
        rows.push(['Тип', c.channelPublic === false ? 'Частный канал' : 'Публичный канал']);
        if (c.username) rows.push(['Username', '@' + c.username]);
        rows.push(['Подписчики', String(chanSubs)]);
        rows.push(['Владелец', c.admin || '—']);
        if (c.bio) rows.push(['Описание', c.bio]);
      } else if (c.isGroup) {
        rows.push(['Тип', 'Групповой чат']);
        rows.push(['Админ', c.admin || '—']);
        rows.push(['Участники', (c.members || []).join(', ') || '—']);
      } else {
        if (c.phone) rows.push(['Телефон', c.phone]);
        if (c.username) rows.push(['Username', '@' + c.username]);
        if (c.isSaved) rows.push(['Статус', 'Заметки']);
        else rows.push(['Статус', getStatusText(c.status, true, c.lastSeen, c.lastSeenVisibility)]);
        if (c.customStatus) rows.push(['Свой статус', c.customStatus]);
        if (c.birthday) rows.push(['День рождения', formatBirthday(c.birthday)]);
        if (c.bio) rows.push(['О себе', c.bio]);
      }
      document.getElementById('up-rows').innerHTML = rows.map(([label, value]) =>
        `<div class="up-row"><span class="up-label">${escapeProfileText(label)}</span>` +
        `<span class="up-value">${escapeProfileText(value)}</span></div>`
      ).join('');

      const msgBtn = document.getElementById('up-message-btn');
      msgBtn.innerHTML = c.isGroup ? `${ic('chat')} Открыть чат` : `${ic('message')} Написать`;

      openModal('modal-user-profile');
    }

    function messageProfileTarget() {
      const id = fullProfileContactId;
      closeModal('modal-user-profile');
      if (id) selectContact(id);
    }

    // Полноэкранный просмотр аватара и его скачивание.
    let avatarViewerUrl = '';
    let avatarViewerName = 'avatar';

    function openAvatarViewer(id) {
      const c = contacts.find(x => x.id === id);
      if (!c) return;
      playClick();
      avatarViewerUrl = c.avatar || defaultAvatarUrl;
      avatarViewerName = c.name || c.username || 'avatar';
      const img = document.getElementById('avatar-view-img');
      img.src = avatarViewerUrl;
      img.alt = avatarViewerName;
      document.getElementById('avatar-view-title').textContent = avatarViewerName;
      openModal('modal-avatar-viewer');
    }

    function triggerAvatarDownload(url, filename) {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }

    async function downloadAvatar() {
      if (!avatarViewerUrl) return;
      playClick();
      const safeName = String(avatarViewerName || 'avatar')
        .replace(/[\\/:*?"<>|]+/g, '_').trim() || 'avatar';
      try {
        const res = await fetch(avatarViewerUrl);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const blob = await res.blob();
        const type = (blob.type || '').split(';')[0];
        let ext = 'png';
        if (type.includes('jpeg')) ext = 'jpg';
        else if (type.includes('webp')) ext = 'webp';
        else if (type.includes('gif')) ext = 'gif';
        else if (type.includes('svg')) ext = 'svg';
        const objectUrl = URL.createObjectURL(blob);
        triggerAvatarDownload(objectUrl, safeName + '.' + ext);
        setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
      } catch (e) {
        // Если браузер не дал прочитать файл (CORS), пробуем обычную ссылку.
        triggerAvatarDownload(avatarViewerUrl, safeName + '.png');
      }
    }

    function triggerBotResponse() {
      setTimeout(() => {
        if (!threads[botId]) return;
        if (blockedContacts.has(botId)) return; // Bot won't reply if blocked

        const myMsgs = threads[botId].filter(m => m.who === 'me');
        const lastMsg = myMsgs[myMsgs.length - 1];
        if (lastMsg) {
          if (!lastMsg.reactions) lastMsg.reactions = {};
          const randomReaction = ['👍', '❤️', '😂', '🔥', '🤖'][Math.floor(Math.random() * 5)];
          if (!lastMsg.reactions[randomReaction]) lastMsg.reactions[randomReaction] = [];
          if (!lastMsg.reactions[randomReaction].includes('Live Bot')) {
            lastMsg.reactions[randomReaction].push('Live Bot');
          }
        }
        const botReplies = [
          'Я получил ваше сообщение! Бип-буп.',
          'Интересная мысль. Записал в свою базу данных.',
          'Я всего лишь бот, но мне нравится с вами болтать!',
          'Вы отлично справляетесь!',
          'Может быть, проверим звук? Позвоните мне!',
          'Кря-кря! (Ой, это из другой программы).'
        ];
        const newMsg = {
          who: 'them', author: 'Live Bot',
          text: botReplies[Math.floor(Math.random() * botReplies.length)],
          time: getNowTime(), id: Date.now(), read: false
        };
        threads[botId].push(newMsg);

        // Mute logic for sound
        if (!mutedContacts.has(botId)) {
          playIncomingSound();
        }

        // Unread count logic
        if (activeId !== botId) {
          unreadCounts[botId] = (unreadCounts[botId] || 0) + 1;
          renderContacts();
        }

        if (activeId === botId) renderChat();
      }, 1500);
    }

