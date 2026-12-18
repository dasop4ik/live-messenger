    function toggleCloud(event) {
      event.stopPropagation(); playClick(); infoCloud.classList.toggle('active');
      contactProfilePopup.classList.remove('active'); statusMenu.classList.remove('active');
      const dot = document.getElementById('my-status-dot'); if (dot) dot.classList.remove('menu-open');
      closeModal('modal-settings');
    }
    function toggleEditProfile(event, targetType) {
      event.stopPropagation(); playClick();
      if (targetType === 'me') {
        const vm = document.getElementById('profile-view-mode'), em = document.getElementById('profile-edit-mode');
        if (vm.style.display !== 'none') {
          vm.style.display = 'none'; em.style.display = 'block';
          document.getElementById('edit-name').value = myProfile.name;
          document.getElementById('edit-username').value = myProfile.username;
          document.getElementById('edit-phone').value = myProfile.phone;
          const stSel = document.getElementById('edit-status');
          if (stSel) stSel.value = myProfile.status || 'online';
          const csEl = document.getElementById('edit-custom-status');
          if (csEl) csEl.value = myProfile.customStatus || '';
          const bdEl = document.getElementById('edit-birthday');
          if (bdEl) bdEl.value = myProfile.birthday || '';
          document.getElementById('edit-bio').value = myProfile.bio;
        } else {vm.style.display = 'block'; em.style.display = 'none';}
      } else {
        const c = contacts.find(x => x.id === activeId); if (!c) return;
        const vm = document.getElementById('contact-view-mode'), em = document.getElementById('contact-edit-mode');
        if (vm.style.display !== 'none') {
          vm.style.display = 'none'; em.style.display = 'block';
          document.getElementById('edit-c-phone-container').style.display = 'none';
          document.getElementById('edit-c-bio-container').style.display = 'none';
          document.getElementById('edit-c-name').value = c.name || '';
        } else {vm.style.display = 'block'; em.style.display = 'none';}
      }
    }
    async function saveProfile(event, targetType) {
      event.stopPropagation(); playClick();

      if (targetType === 'me') {
        const _euEl = document.getElementById('edit-username');
        const newUsername = _euEl ? _euEl.value.trim() : myProfile.username;

        if (newUsername !== myProfile.username) {
          if (!isValidUsername(newUsername)) {showToast('Username: только буквы, цифры, _ и -'); return;}
          if (isUsernameTaken(newUsername, myProfile.loginKey, myProfile.phone)) {showToast('Этот username уже занят'); return;}

          const lastChange = myProfile.lastUsernameChange || 0;
          const weekMs = 7 * 24 * 60 * 60 * 1000;
          if (Date.now() - lastChange < weekMs) {
            const daysLeft = Math.ceil((weekMs - (Date.now() - lastChange)) / (24 * 60 * 60 * 1000));
            showToast(`Вы можете менять username только раз в неделю.\nСледующая попытка через ${daysLeft} дн.`);
            return;
          }

          myProfile.username = newUsername;
          myProfile.lastUsernameChange = Date.now();
          const udb = JSON.parse(localStorage.getItem('Live_users_db') || '{}');
          const fullAccount = getUserDatabase()[myProfile.loginKey] || {};
          fullAccount.lastUsernameChange = myProfile.lastUsernameChange;
          fullAccount.username = newUsername;
          udb[myProfile.loginKey] = fullAccount;
          localStorage.setItem('Live_users_db', JSON.stringify(udb));

          const mdb = JSON.parse(localStorage.getItem('Live_messenger_db') || '{}');
          if (myProfile.phone && mdb[myProfile.phone]) {
            mdb[myProfile.phone].username = newUsername;
            localStorage.setItem('Live_messenger_db', JSON.stringify(mdb));
          }
        }

        myProfile.name = document.getElementById('edit-name').value || myProfile.name;
        myProfile.phone = document.getElementById('edit-phone').value;
        const statusSelect = document.getElementById('edit-status');
        if (statusSelect) myProfile.status = statusSelect.value;
        const csInput = document.getElementById('edit-custom-status');
        myProfile.customStatus = csInput ? csInput.value.trim().slice(0, 70) : (myProfile.customStatus || '');
        const bdInput = document.getElementById('edit-birthday');
        myProfile.birthday = bdInput ? (bdInput.value || '') : (myProfile.birthday || '');
        myProfile.bio = document.getElementById('edit-bio').value;

        if (liveBackend.isReady()) {
          const res = await liveBackend.updateProfile({
            name: myProfile.name,
            username: myProfile.username,
            phone: myProfile.phone,
            bio: myProfile.bio,
            status: myProfile.status,
            customStatus: myProfile.customStatus,
            birthday: myProfile.birthday,
            lastUsernameChange: myProfile.lastUsernameChange
          });
          if (!res.ok) { showToast('' + res.error); return; }
          liveBackend.applyProfile(res.profile);
        }

        updateProfileDisplay(); renderStories();

        document.getElementById('view-name').textContent = myProfile.name;
        document.getElementById('display-my-name').textContent = myProfile.name;

        const _vu = document.getElementById('view-username');
        if (_vu) _vu.textContent = '@' + myProfile.username;

        const viewStatus = document.getElementById('view-status');
        if (viewStatus) viewStatus.textContent = getStatusText(myProfile.status);
        const moodEl = document.getElementById('display-my-mood');
        if (moodEl) moodEl.textContent = (myProfile.customStatus || '').trim() || getStatusText(myProfile.status);
        const dotNow = document.getElementById('my-status-dot');
        if (dotNow) dotNow.className = `my-status-dot ${myProfile.status}`;
        const viewCustom = document.getElementById('view-custom-status');
        if (viewCustom) viewCustom.textContent = myProfile.customStatus || '—';
        const viewBirthday = document.getElementById('view-birthday');
        if (viewBirthday) viewBirthday.textContent = myProfile.birthday ? formatBirthday(myProfile.birthday) : '—';
        document.getElementById('view-bio').textContent = myProfile.bio;
        document.getElementById('profile-view-mode').style.display = 'block';
        document.getElementById('profile-edit-mode').style.display = 'none';
        if (typeof showToast === 'function') showToast('Профиль сохранён');

      } else {
        const c = contacts.find(x => x.id === activeId); if (!c) return;
        c.name = document.getElementById('edit-c-name').value || c.name;
        liveBackend.updateContact(c);
        if (c.isChannel && c.channelOwner && c.conversationId && liveBackend.isReady() && liveBackend.updateChannel) {
          const chRes = await liveBackend.updateChannel(c.conversationId, c.name, c.bio || '', c.channelPublic !== false);
          if (chRes && chRes.ok === false) showToast('Не удалось сохранить канал: ' + (chRes.error || 'ошибка'));
        }
        document.getElementById('contact-view-mode').style.display = 'block';
        document.getElementById('contact-edit-mode').style.display = 'none';
        renderContacts(); renderChat();
        if (typeof showToast === 'function') showToast('Контакт сохранён');
        setTimeout(() => {if (!contactProfilePopup.classList.contains('active')) toggleContactProfile(event);}, 50);
      }
    }
    function toggleContactProfile(event) {
      if (event && event.stopPropagation) event.stopPropagation(); playClick();
      if (contactProfilePopup.classList.contains('active')) {contactProfilePopup.classList.remove('active'); return;}
      const c = contacts.find(x => x.id === activeId); if (!c) return;
      document.getElementById('contact-popup-title').innerHTML = `${ic('user')} ${c.name}`;
      const popupEditBtn = document.querySelector('#contact-profile-popup h3 .edit-btn');
      if (popupEditBtn) popupEditBtn.style.display = (c.isSaved || c.isChannel) ? 'none' : '';
      const popupBlockBtn = document.getElementById('block-btn');
      if (popupBlockBtn) popupBlockBtn.style.display = (c.isChannel || c.isSaved) ? 'none' : '';
      document.getElementById('contact-view-mode').style.display = 'block';
      document.getElementById('contact-edit-mode').style.display = 'none';
      const isCh = !!c.isChannel;
      const cpCustom = document.getElementById('cp-custom-container');
      const cpBirthday = document.getElementById('cp-birthday-container');
      if (cpCustom) cpCustom.style.display = 'none';
      if (cpBirthday) cpBirthday.style.display = 'none';
      document.getElementById('contact-popup-title').innerHTML = `${ic(isCh ? 'megaphone' : 'user')} ${escapeProfileText(c.name)}`;
      if (c.isGroup) {
        document.getElementById('cp-phone').parentElement.style.display = 'none';
        document.getElementById('cp-username').parentElement.style.display = isCh ? 'block' : 'none';
        document.getElementById('cp-status').parentElement.style.display = isCh ? 'block' : 'none';
        document.getElementById('cp-bio-container').style.display = isCh ? 'block' : 'none';
        if (isCh) {
          document.getElementById('cp-username').textContent = c.username ? '@' + c.username : 'не указан';
          const subs = c.subscribers || (c.members || []).length || 0;
          document.getElementById('cp-status').textContent = `Канал · ${subs} ${pluralRu(subs, ['подписчик', 'подписчика', 'подписчиков'])}`;
          document.getElementById('cp-bio').textContent = c.bio || 'Описание не указано';
        }
        document.getElementById('cp-members-container').style.display = (isCh && !c.channelOwner) ? 'none' : 'block';
        const membersLabel = document.getElementById('cp-members-label');
        if (membersLabel) membersLabel.textContent = isCh ? 'Подписчики:' : 'Участники:';
        const listEl = document.getElementById('cp-members-list'); listEl.innerHTML = '';
        (c.members || []).forEach(memberName => {
          if (!memberName) return;
          const isAdmin = c.admin === memberName; const amIAdmin = c.admin === myProfile.name;
          let actionsHtml = '';
          if (amIAdmin && !isCh && !isAdmin && memberName !== myProfile.name) {
            actionsHtml = `<button class="icon-only" onclick="promoteMember('${c.id}', '${memberName}')" title="Сделать администратором">${ic('crown')}</button><button class="icon-only" onclick="kickMember('${c.id}', '${memberName}')" style="color:red;" title="Исключить">${ic('close')}</button>`;
          }
          const row = document.createElement('div'); row.className = 'member-row';
          row.innerHTML = `<span>${escapeProfileText(memberName)} ${isAdmin ? ic('crown') : ''}</span> <div class="actions">${actionsHtml}</div>`;
          listEl.appendChild(row);
        });
      } else {
        const pt = c.phone || 'Не указан';
        document.getElementById('cp-phone').textContent = pt;
        document.getElementById('cp-username').textContent = c.username ? '@' + c.username : 'не указан';
        document.getElementById('cp-phone').parentElement.style.display = 'block';
        document.getElementById('cp-username').parentElement.style.display = 'block';
        document.getElementById('cp-status').textContent = c.isSaved ? 'Заметки' : getStatusText(c.status, true, c.lastSeen, c.lastSeenVisibility);
        document.getElementById('cp-status').parentElement.style.display = 'block';
        document.getElementById('cp-bio-container').style.display = 'block';
        document.getElementById('cp-bio').textContent = c.bio || 'Hidden.';
        if (cpCustom) {
          cpCustom.style.display = (c.isSaved ? 'none' : 'block');
          document.getElementById('cp-custom').textContent = (c.customStatus || '').trim() || '—';
        }
        if (cpBirthday) {
          cpBirthday.style.display = (c.isSaved ? 'none' : 'block');
          document.getElementById('cp-birthday').textContent = c.birthday ? formatBirthday(c.birthday) : '—';
        }
        document.getElementById('cp-members-container').style.display = 'none';
        if (archivedContacts.has(activeId)) {
          document.getElementById('archive-contact-btn').innerHTML = `${ic('folderOpen')} Из архива`;
          document.getElementById('archive-contact-btn').style.background = 'rgba(255,150,0,.1)';
          document.getElementById('archive-contact-btn').style.color = '#ff9800';
        } else {
          document.getElementById('archive-contact-btn').innerHTML = `${ic('folder')} В архив`;
          document.getElementById('archive-contact-btn').style.background = 'rgba(74,144,226,.1)';
          document.getElementById('archive-contact-btn').style.color = '#4a90e2';
        }
      }
      contactProfilePopup.classList.add('active');
      infoCloud.classList.remove('active'); statusMenu.classList.remove('active');
      const dot = document.getElementById('my-status-dot'); if (dot) dot.classList.remove('menu-open');
      const archBtn = document.getElementById('archive-contact-btn');
      const actBtns = document.getElementById('contact-actions-buttons');
      const clearBtn = document.getElementById('clear-history-btn');
      const chEditBtn = document.getElementById('channel-edit-btn');
      const chLeaveBtn = document.getElementById('channel-leave-btn');
      if (c.isSaved) {
        if (archBtn) archBtn.style.display = 'none';
        if (actBtns) actBtns.style.display = 'none';
        if (clearBtn) clearBtn.style.display = '';
      } else {
        if (archBtn) archBtn.style.display = '';
        if (actBtns) actBtns.style.display = 'flex';
        if (clearBtn) clearBtn.style.display = '';
      }
      if (chEditBtn) chEditBtn.style.display = (isCh && c.channelOwner) ? '' : 'none';
      if (chLeaveBtn) {
        chLeaveBtn.style.display = isCh ? '' : 'none';
        if (isCh) chLeaveBtn.innerHTML = c.channelOwner
          ? `${ic('trash')} Удалить канал`
          : `${ic('logout')} Покинуть канал`;
      }
    }
    // Список заблокированных пользователей в Настройки → Приватность.
    function renderBlockedUsersList() {
      const list = document.getElementById('blocked-users-list');
      if (!list) return;
      const blocked = contacts.filter(c => blockedContacts.has(c.id));
      if (!blocked.length) {
        list.innerHTML = '<div class="blocked-users-empty">Заблокированных пользователей нет</div>';
        return;
      }
      list.innerHTML = '';
      blocked.forEach(c => {
        const row = document.createElement('div');
        row.className = 'blocked-user-row';
        row.innerHTML = `<div class="contact-avatar-container blocked-user-avatar">${renderAvatar(c.avatar)}</div>` +
          `<div class="blocked-user-info"><div class="blocked-user-name">${escapeProfileText(c.name)}</div>` +
          `<div class="blocked-user-sub">${c.username ? '@' + escapeProfileText(c.username) : escapeProfileText(c.phone || '')}</div></div>`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'edit-btn blocked-unblock-btn';
        btn.innerHTML = `${ic('checkCircle')} Разблокировать`;
        btn.onclick = () => unblockUserFromSettings(c.id);
        row.appendChild(btn);
        list.appendChild(row);
      });
    }

    async function unblockUserFromSettings(contactId) {
      const c = contacts.find(x => x.id === contactId);
      if (!c || !blockedContacts.has(contactId)) return;
      playClick();
      blockedContacts.delete(contactId);
      c.blocked = false;
      if (liveBackend.isReady()) {
        const res = await liveBackend.updateContact(c);
        if (res && res.ok === false) {
          blockedContacts.add(contactId);
          c.blocked = true;
          renderBlockedUsersList();
          if (typeof showToast === 'function') showToast('Не удалось разблокировать: ' + (res.error || 'ошибка сети'));
          return;
        }
      }
      renderBlockedUsersList(); renderContacts();
      if (typeof renderChat === 'function') renderChat();
      if (typeof showToast === 'function') showToast('Пользователь разблокирован');
    }

    document.addEventListener('click', e => {
      if (!infoCloud.contains(e.target) && !e.target.closest('.cloud-btn')) infoCloud.classList.remove('active');
      if (!contactProfilePopup.contains(e.target) && !e.target.closest('.header-btn') && !e.target.closest('.chat-title') && !e.target.closest('.contact-avatar-container')) contactProfilePopup.classList.remove('active');
      if (!statusMenu.contains(e.target) && !e.target.closest('.my-status-dot')) {
        statusMenu.classList.remove('active');
        const dot = document.getElementById('my-status-dot'); if (dot) dot.classList.remove('menu-open');
      }
    });

