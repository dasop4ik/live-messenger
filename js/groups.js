    async function addNewContact() {
      const phone = document.getElementById('new-contact-phone').value.trim();
      const errEl = document.getElementById('add-contact-error');
      errEl.classList.remove('show');
      if (!phone) {errEl.textContent = 'Введите номер телефона или @username'; errEl.classList.add('show'); return;}

      if (liveBackend.isConfigured()) {
        const res = await liveBackend.addContact(phone);
        if (!res.ok) {
          errEl.textContent = res.error;
          errEl.classList.add('show');
          return;
        }
        const c = res.contact;
        if (!contacts.find(x => x.id === c.id)) contacts.push(c);
        playClick(); closeModal('modal-add-contact');
        activeId = c.id;
        if (!threads[c.id]) threads[c.id] = [];
        renderContacts(); renderChat();
        document.getElementById('new-contact-phone').value = '';
        if (typeof showToast === 'function') showToast('Контакт добавлен');
        return;
      }

      const db = getMessengerDB();
      if (!db[phone]) {errEl.textContent = 'Пользователь с таким номером не найден в мессенджере!'; errEl.classList.add('show'); return;}
      const userData = db[phone];
      const nid = 'contact_' + Date.now();
      contacts.push({id: nid, name: userData.name, phone: phone, status: 'online', mood: 'User', avatar: userData.avatar, username: userData.username || '', role: 'User', bio: 'Привет!'});
      playClick(); closeModal('modal-add-contact'); activeId = nid; renderContacts(); renderChat();
      document.getElementById('new-contact-phone').value = '';
      if (typeof showToast === 'function') showToast('Контакт добавлен');
    }

    function renderGroupCheckboxes() {
      const container = document.getElementById('group-members-list'); container.innerHTML = '';
      contacts.filter(c => !c.isGroup && c.id !== botId && (c.peerId || !liveBackend.isConfigured())).forEach(c => {
        const label = document.createElement('label');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = c.peerId || c.name;
        cb.dataset.name = c.name;
        label.appendChild(cb);
        label.appendChild(document.createTextNode(' ' + c.name));
        container.appendChild(label);
      });
    }
    async function createGroup() {
      const name = document.getElementById('new-group-name').value.trim(); if (!name) {showToast('Enter group name!'); return;}
      const cbs = document.querySelectorAll('#group-members-list input[type="checkbox"]:checked');
      const values = Array.from(cbs).map(cb => cb.value);
      const names = Array.from(cbs).map(cb => cb.dataset.name || cb.value);
      if (values.length === 0) {showToast('Select at least one member!'); return;}

      if (liveBackend.isConfigured()) {
        const res = await liveBackend.createGroup(name, values, names);
        if (!res.ok) {showToast(res.error); return;}
        const c = res.contact;
        contacts.push(c);
        threads[c.id] = [];
        playClick(); closeModal('modal-add-group'); activeId = c.id; renderContacts(); renderChat();
        document.getElementById('new-group-name').value = '';
        if (typeof showToast === 'function') showToast('Группа создана');
        return;
      }

      const nid = 'group_' + Date.now(); names.push(myProfile.name);
      contacts.push({id: nid, name, avatar: defaultGroupAvatar, isGroup: true, members: names, admin: myProfile.name, status: 'online', phone: 'Group Chat'});
      threads[nid] = [{who: 'them', text: `Группа "${name}" создана.`, time: getNowTime(), author: 'System'}];
      playClick(); closeModal('modal-add-group'); activeId = nid; renderContacts(); renderChat();
      document.getElementById('new-group-name').value = '';
      if (typeof showToast === 'function') showToast('Группа создана');
    }
