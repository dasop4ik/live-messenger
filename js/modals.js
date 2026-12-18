    function openModal(id) {
      playClick();
      ['info-cloud', 'archive-popup', 'contact-profile-popup', 'status-menu'].forEach(pid => {
        const p = document.getElementById(pid);
        if (p) p.classList.remove('active');
      });
      const dot = document.getElementById('my-status-dot');
      if (dot) dot.classList.remove('menu-open');
      document.getElementById(id).classList.add('active');
      if (id === 'modal-add-group') renderGroupCheckboxes();
      if (id === 'modal-settings') {
        if (typeof syncSettingsControls === 'function') syncSettingsControls();
        if (typeof renderBlockedUsersList === 'function') renderBlockedUsersList();
      }
      if (id === 'modal-add-channel' && typeof searchChannelsUI === 'function') { /* поиск запускает openChannelModal */ }
    }
    function closeModal(id) {playClick(); document.getElementById(id).classList.remove('active'); if (id === 'modal-add-contact') document.getElementById('add-contact-error').classList.remove('show');}
        function toggleArchive(event) {
      if (event) event.stopPropagation();
      playClick();
      const popup = document.getElementById('archive-popup');
      const isActive = popup.classList.toggle('active');
      if (isActive) {
        renderArchive();
        infoCloud.classList.remove('active');
        contactProfilePopup.classList.remove('active');
        statusMenu.classList.remove('active');
      }
    }

    function renderArchive() {
      const list = document.getElementById('archive-list');
      list.innerHTML = '';
      const archived = contacts.filter(c => archivedContacts.has(c.id));
      
      if (archived.length === 0) {
        list.innerHTML = '<div style="text-align:center; color:var(--text-muted); padding:20px 0; font-size:12px;">Архив пуст</div>';
        return;
      }
      
      archived.forEach(c => {
        const div = document.createElement('div');
        div.className = 'contact';
        div.style.margin = '0';
        div.style.padding = '6px 10px';
        div.innerHTML = `<div class="contact-avatar-container" style="width:28px;height:28px;">${renderAvatar(c.avatar)}</div><div class="contact-info"><div class="contact-name" style="font-size:12px;">${c.name}</div></div>`;
        div.onclick = () => {
          toggleArchive();
          selectContact(c.id);
        };
        list.appendChild(div);
      });
    }

   function toggleArchiveContact() {
      if (!activeId) return;
      playClick();
      if (archivedContacts.has(activeId)) {
        archivedContacts.delete(activeId);
        document.getElementById('archive-contact-btn').innerHTML = `${ic('folder')} В архив`;
        document.getElementById('archive-contact-btn').style.background = 'rgba(74,144,226,.1)';
        document.getElementById('archive-contact-btn').style.color = '#4a90e2';
      } else {
        archivedContacts.add(activeId);
        document.getElementById('archive-contact-btn').innerHTML = `${ic('folderOpen')} Из архива`;
        document.getElementById('archive-contact-btn').style.background = 'rgba(255,150,0,.1)';
        document.getElementById('archive-contact-btn').style.color = '#ff9800';
      }
      const archiveContact = contacts.find(x => x.id === activeId);
      if (archiveContact) {
        archiveContact.archived = archivedContacts.has(activeId);
        liveBackend.updateContact(archiveContact);
      }
      renderContacts();
      if (document.getElementById('archive-popup').classList.contains('active')) {
        renderArchive();
      }
      if (typeof showToast === 'function') {
        showToast(archivedContacts.has(activeId) ? 'Чат добавлен в архив' : 'Чат возвращён из архива');
      }
    }
