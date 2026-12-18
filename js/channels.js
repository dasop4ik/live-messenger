// Каналы (как в Telegram): создание публичных и приватных каналов,
// поиск и подписка, публикация только администраторами, очистка истории
// и удаление сообщений «у себя». Работает с Supabase, а без него — локально.
(function () {
  'use strict';

  let editingChannelConvId = null;
  let channelSearchTimer = null;
  let channelSearchSeq = 0;

  function channelEsc(v) {
    if (typeof escapeProfileText === 'function') return escapeProfileText(v);
    return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function channelPlural(n) {
    if (typeof pluralRu === 'function') return pluralRu(n, ['подписчик', 'подписчика', 'подписчиков']);
    return 'подписчиков';
  }

  function resetChannelForm() {
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    set('new-channel-name', '');
    set('new-channel-username', '');
    set('new-channel-description', '');
    const pub = document.getElementById('new-channel-public');
    if (pub) pub.checked = true;
    const err = document.getElementById('add-channel-error');
    if (err) { err.textContent = ''; err.classList.remove('show'); }
  }

  function openChannelModal() {
    editingChannelConvId = null;
    resetChannelForm();
    const title = document.getElementById('channel-modal-title');
    if (title) title.innerHTML = `${ic('megaphone')} Новый канал`;
    const submit = document.getElementById('channel-submit-btn');
    if (submit) submit.textContent = 'Создать канал';
    const uname = document.getElementById('new-channel-username');
    if (uname) uname.disabled = false;
    const search = document.getElementById('channel-search-section');
    if (search) search.style.display = '';
    const results = document.getElementById('channel-search-results');
    if (results) results.innerHTML = '';
    const searchInput = document.getElementById('channel-search-input');
    if (searchInput) searchInput.value = '';
    openModal('modal-add-channel');
    searchChannelsUI();
  }

  function openEditChannel() {
    const c = contacts.find(x => x.id === activeId);
    if (!c || !c.isChannel) return;
    if (!c.channelOwner) { showToast('Изменять канал может только его владелец.'); return; }
    playClick();
    editingChannelConvId = c.conversationId;
    resetChannelForm();
    document.getElementById('new-channel-name').value = c.name || '';
    const uname = document.getElementById('new-channel-username');
    if (uname) { uname.value = c.username ? '@' + c.username : ''; uname.disabled = true; }
    document.getElementById('new-channel-description').value = c.bio || '';
    const pub = document.getElementById('new-channel-public');
    if (pub) pub.checked = c.channelPublic !== false;
    const title = document.getElementById('channel-modal-title');
    if (title) title.innerHTML = `${ic('edit')} Изменить канал`;
    const submit = document.getElementById('channel-submit-btn');
    if (submit) submit.textContent = 'Сохранить';
    const search = document.getElementById('channel-search-section');
    if (search) search.style.display = 'none';
    if (typeof contactProfilePopup !== 'undefined' && contactProfilePopup) contactProfilePopup.classList.remove('active');
    openModal('modal-add-channel');
  }

  async function submitChannelModal() {
    const nameEl = document.getElementById('new-channel-name');
    const unameEl = document.getElementById('new-channel-username');
    const descEl = document.getElementById('new-channel-description');
    const pubEl = document.getElementById('new-channel-public');
    const errEl = document.getElementById('add-channel-error');
    const title = nameEl ? nameEl.value.trim() : '';
    let username = unameEl ? unameEl.value.trim().replace(/^@+/, '').toLowerCase() : '';
    const description = descEl ? descEl.value.trim() : '';
    const isPublic = pubEl ? !!pubEl.checked : true;
    errEl.classList.remove('show');
    if (!title) { errEl.textContent = 'Введите название канала'; errEl.classList.add('show'); return; }
    if (username && !/^[a-z0-9_]{3,32}$/.test(username)) {
      errEl.textContent = 'Username канала: 3–32 символа (латинские буквы, цифры, _)';
      errEl.classList.add('show'); return;
    }

    if (editingChannelConvId) {
      const c = contacts.find(x => x.id === activeId);
      if (!c) return;
      if (liveBackend.isReady()) {
        const res = await liveBackend.updateChannel(editingChannelConvId, title, description, isPublic);
        if (!res.ok) { errEl.textContent = res.error || 'Не удалось сохранить канал'; errEl.classList.add('show'); return; }
      }
      c.name = title;
      c.bio = description;
      c.channelPublic = isPublic;
      if (liveBackend.isReady()) await liveBackend.updateContact(c);
      editingChannelConvId = null;
      closeModal('modal-add-channel');
      renderContacts(); renderChat();
      showToast('Канал обновлён');
      return;
    }

    if (liveBackend.isReady()) {
      const res = await liveBackend.createChannel(title, username, description, isPublic, null);
      if (!res.ok) { errEl.textContent = res.error || 'Не удалось создать канал'; errEl.classList.add('show'); return; }
      const c = res.contact;
      if (!contacts.find(x => x.id === c.id)) contacts.push(c);
      if (!threads[c.id]) threads[c.id] = [];
      closeModal('modal-add-channel');
      selectContact(c.id);
      showToast('Канал создан');
      return;
    }

    // Локальный режим (без Supabase).
    const localId = 'channel_' + Date.now();
    if (username && contacts.some(c => c.isChannel && (c.username || '').toLowerCase() === username)) {
      errEl.textContent = 'Канал с таким username уже существует';
      errEl.classList.add('show'); return;
    }
    const contact = {
      id: localId,
      conversationId: localId,
      peerId: null,
      name: title,
      phone: 'Channel',
      username: username,
      avatar: defaultGroupAvatar,
      status: 'online',
      role: 'Channel',
      bio: description,
      isGroup: true,
      isChannel: true,
      channelOwner: true,
      channelPublic: isPublic,
      subscribers: 1,
      members: [myProfile.name],
      admin: myProfile.name
    };
    contacts.push(contact);
    threads[localId] = [];
    closeModal('modal-add-channel');
    selectContact(localId);
    showToast('Канал создан');
  }

  async function searchChannelsUI() {
    const input = document.getElementById('channel-search-input');
    const resultsEl = document.getElementById('channel-search-results');
    if (!resultsEl) return;
    const q = (input ? input.value : '').trim();
    const seq = ++channelSearchSeq;
    if (channelSearchTimer) clearTimeout(channelSearchTimer);

    const doSearch = async () => {
      let list = [];
      if (liveBackend.isReady()) {
        const res = await liveBackend.searchChannels(q);
        if (seq !== channelSearchSeq) return;
        if (res && res.ok) {
          list = res.channels.map(ch => ({
            conversationId: ch.id,
            title: ch.title,
            username: ch.channel_username || '',
            description: ch.channel_description || '',
            avatar: ch.avatar,
            subscribers: Number(ch.subscribers || 0),
            isMember: Boolean(ch.is_member)
          }));
        }
      } else {
        const lower = q.toLowerCase().replace(/^@+/, '');
        list = contacts.filter(c => c.isChannel).filter(c => {
          if (!lower) return true;
          return (c.name || '').toLowerCase().includes(lower) || (c.username || '').toLowerCase().includes(lower);
        }).map(c => ({
          conversationId: c.conversationId || c.id,
          title: c.name,
          username: c.username || '',
          description: c.bio || '',
          avatar: c.avatar,
          subscribers: c.subscribers || 1,
          isMember: true
        }));
      }
      if (seq !== channelSearchSeq) return;
      if (!list.length) {
        resultsEl.innerHTML = '<div class="channel-search-empty">' + (q ? 'Каналы не найдены' : 'Пока нет публичных каналов — создайте первый!') + '</div>';
        return;
      }
      resultsEl.innerHTML = '';
      list.forEach(ch => {
        const row = document.createElement('div');
        row.className = 'channel-search-item';
        const av = ch.avatar ? renderAvatar(ch.avatar) : renderAvatar(defaultAvatarUrl);
        row.innerHTML = `<div class="contact-avatar-container channel-search-avatar">${av}</div>` +
          `<div class="channel-search-info"><div class="channel-search-name">${channelEsc(ch.title)}</div>` +
          `<div class="channel-search-sub">${ch.username ? '@' + channelEsc(ch.username) + ' · ' : ''}${ch.subscribers} ${channelPlural(ch.subscribers)}</div>` +
          (ch.description ? `<div class="channel-search-desc">${channelEsc(ch.description)}</div>` : '') +
          `</div>`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'edit-btn channel-join-btn';
        btn.innerHTML = ch.isMember ? `${ic('chat')} Открыть` : `${ic('plus')} Подписаться`;
        btn.onclick = () => {
          if (ch.isMember) openChannelFromSearch(ch.conversationId);
          else joinChannelById(ch.conversationId);
        };
        row.appendChild(btn);
        resultsEl.appendChild(row);
      });
    };

    channelSearchTimer = setTimeout(doSearch, q ? 250 : 0);
  }

  async function joinChannelById(convId) {
    if (!convId) return;
    playClick();
    if (!liveBackend.isReady()) {
      openChannelFromSearch(convId);
      return;
    }
    const res = await liveBackend.joinChannel(convId);
    if (!res.ok) { showToast('Не удалось подписаться: ' + (res.error || 'ошибка')); return; }
    await liveBackend.loadAppData();
    const c = contacts.find(x => x.conversationId === convId);
    closeModal('modal-add-channel');
    if (c) { selectContact(c.id); showToast('Вы подписались на канал «' + c.name + '»'); }
    else { renderContacts(); showToast('Вы подписались на канал'); }
  }

  async function openChannelFromSearch(convId) {
    let c = contacts.find(x => x.conversationId === convId);
    if (!c && liveBackend.isReady()) {
      try { await liveBackend.loadAppData(); } catch (e) { }
      c = contacts.find(x => x.conversationId === convId);
    }
    if (!c) { showToast('Канал пока недоступен'); return; }
    closeModal('modal-add-channel');
    selectContact(c.id);
  }

  async function leaveOrDeleteChannel() {
    const c = contacts.find(x => x.id === activeId);
    if (!c || !c.isChannel) return;
    playClick();
    const isOwner = !!c.channelOwner;
    const ok = typeof tgConfirm === 'function'
      ? await tgConfirm(
          isOwner
            ? 'Удалить канал «' + c.name + '»? Он исчезнет у всех подписчиков вместе с историей.'
            : 'Покинуть канал «' + c.name + '»? Вы перестанете получать его сообщения.',
          { okText: isOwner ? 'Удалить канал' : 'Покинуть', danger: true })
      : window.confirm(isOwner ? 'Удалить канал?' : 'Покинуть канал?');
    if (!ok) return;
    playTrashSound();

    if (liveBackend.isReady() && c.conversationId) {
      const res = isOwner
        ? await liveBackend.deleteChannel(c.conversationId)
        : await liveBackend.leaveChannel(c.conversationId);
      if (!res.ok) { showToast('Не удалось выполнить действие: ' + (res.error || 'ошибка')); return; }
      if (liveBackend.isClientReady && liveBackend.isClientReady() === false) { /* no-op */ }
    }

    if (typeof contactProfilePopup !== 'undefined' && contactProfilePopup) contactProfilePopup.classList.remove('active');
    contacts = contacts.filter(x => x.id !== c.id);
    delete threads[c.id];
    archivedContacts.delete(c.id);
    mutedContacts.delete(c.id);
    window.pinnedChats && window.pinnedChats.delete && window.pinnedChats.delete(c.id);
    if (activeId === c.id) {
      activeId = null;
      document.body.classList.remove('mobile-chat-open');
    }
    if (liveBackend.isReady()) {
      try { await liveBackend.loadAppData(); } catch (e) { }
    } else {
      renderContacts(); renderChat();
    }
    showToast(isOwner ? 'Канал удалён' : 'Вы покинули канал');
  }

  // Скрыть одно сообщение только у себя (не затрагивая других участников).
  async function hideMessageForMe(messageId) {
    if (!messageId || typeof activeId === 'undefined' || !activeId) return;
    if (typeof hiddenMessages !== 'undefined') hiddenMessages.add(messageId);
    if (typeof threads !== 'undefined' && Array.isArray(threads[activeId])) {
      threads[activeId] = threads[activeId].filter(m => m.id !== messageId);
    }
    if (typeof pinnedMessages !== 'undefined' && pinnedMessages[activeId] === messageId) {
      delete pinnedMessages[activeId];
      const pc = contacts.find(x => x.id === activeId);
      if (pc) { pc.pinned = null; liveBackend.updateContact(pc); }
    }
    if (activeId === 'saved_messages' && typeof persistSavedMessages === 'function') persistSavedMessages();
    if (typeof selectedMsgs !== 'undefined') selectedMsgs.delete(messageId);
    if (liveBackend.isReady() && liveBackend.hideMessageForMe) {
      const res = await liveBackend.hideMessageForMe(messageId);
      if (res && res.ok === false) showToast('Не удалось скрыть сообщение: ' + (res.error || 'ошибка'));
    }
    renderChat(); renderContacts();
    if (window.chatSearchOpen && typeof refreshChatSearchHighlights === 'function') refreshChatSearchHighlights();
  }

  // Очистить историю чата только у себя.
  async function clearChatHistory() {
    if (typeof activeId === 'undefined' || !activeId) return;
    const c = contacts.find(x => x.id === activeId);
    if (!c) return;
    playClick();
    const ok = typeof tgConfirm === 'function'
      ? await tgConfirm(
          'Очистить историю чата' + (c.name ? ' «' + c.name + '»' : '') +
          '? Сообщения будут удалены только у вас — у других участников они останутся.',
          { okText: 'Очистить', danger: true })
      : window.confirm('Очистить историю чата?');
    if (!ok) return;
    playTrashSound();

    const list = threads[activeId] || [];
    if (typeof hiddenMessages !== 'undefined') list.forEach(m => hiddenMessages.add(m.id));
    threads[activeId] = [];
    if (typeof pinnedMessages !== 'undefined') {
      if (pinnedMessages[activeId] || c.pinned) {
        delete pinnedMessages[activeId];
        if (c.pinned) { c.pinned = null; liveBackend.updateContact(c); }
      }
    }
    if (activeId === 'saved_messages' && typeof persistSavedMessages === 'function') persistSavedMessages();
    if (liveBackend.isReady() && c.conversationId && liveBackend.hideConversationMessages) {
      const res = await liveBackend.hideConversationMessages(c.conversationId);
      if (res && res.ok === false) showToast('Не удалось очистить историю на сервере: ' + (res.error || 'ошибка'));
    }
    if (typeof contactProfilePopup !== 'undefined' && contactProfilePopup) contactProfilePopup.classList.remove('active');
    if (typeof closeChatSearch === 'function') closeChatSearch(true);
    closeModal('modal-settings');
    renderChat(); renderContacts();
    showToast('История чата очищена');
  }

  window.openChannelModal = openChannelModal;
  window.openEditChannel = openEditChannel;
  window.submitChannelModal = submitChannelModal;
  window.searchChannelsUI = searchChannelsUI;
  window.joinChannelById = joinChannelById;
  window.leaveOrDeleteChannel = leaveOrDeleteChannel;
  window.hideMessageForMe = hideMessageForMe;
  window.clearChatHistory = clearChatHistory;
})();
