    function renderChat() {
      const c = contacts.find(x => x.id === activeId);
      if (!c) {
        chatTitleEl.innerHTML = translations[currentLang].select_chat; viewContactProfileBtn.style.display = 'none';
        if (callBtn) callBtn.style.display = 'none';
        messagesEl.innerHTML = `<div style="text-align:center; color:var(--text-muted); margin-top:50px;">${translations[currentLang].select_chat_desc}</div>`;
        pinnedBanner.classList.remove('active');
        return;
      }
      let st = c.isGroup ? 'Group' : (c.status === 'court' ? 'In Court' : translations[currentLang].online);
      let ah = renderAvatar(c.avatar); if (privacySettings.avatar === 'nobody') ah = `<div style="font-size:16px;color:#ccc;">👤</div>`;

      chatTitleEl.innerHTML = `<div class="contact-avatar-container" style="width:28px;height:28px;font-size:16px;cursor:pointer;" onclick="event.stopPropagation(); openDetailedProfile('${c.id}')" title="Открыть профиль">${ah}</div><span style="cursor:pointer;" onclick="toggleContactProfile(event)">${c.name}</span> <span>[${st}]</span>`;

      viewContactProfileBtn.style.display = 'flex';
      if (callBtn) callBtn.style.display = 'flex';

      // Check Blocked
      const isBlocked = blockedContacts.has(activeId);
      document.getElementById('inputArea').style.display = isBlocked ? 'none' : 'flex';
      blockedNotice.style.display = isBlocked ? 'block' : 'none';

      // Update Profile Mute/Block Buttons
      document.getElementById('mute-btn').innerHTML = mutedContacts.has(activeId) ? '🔊 Включить звук' : '🔇 Заглушить';
      document.getElementById('block-btn').innerHTML = blockedContacts.has(activeId) ? '✅ Разблокировать' : '🚫 Заблокировать';
      if (blockedContacts.has(activeId)) {
        document.getElementById('block-btn').style.background = 'rgba(0,150,0,.1)';
        document.getElementById('block-btn').style.color = '#009000';
      } else {
        document.getElementById('block-btn').style.background = 'rgba(255,0,0,.1)';
        document.getElementById('block-btn').style.color = '#c00';
      }

      // Render Pinned Message
      renderPinnedBanner();

      messagesEl.innerHTML = '';
      if (threads[activeId]) threads[activeId].forEach(m => {
        const div = document.createElement('div');
        div.className = `msg ${m.who === 'me' ? 'msg-me' : 'msg-them'}`;
        div.dataset.id = m.id;
        if (isSelectMode && selectedMsgs.has(m.id)) div.classList.add('selected');
        const an = m.who === 'me' ? myProfile.name : (m.author || c.name);
        let bubbleContent = '';
        if (m.forwardedFrom) bubbleContent += `<div style="font-size:10px; color:#888; margin-bottom:4px;">Переслано от ${m.forwardedFrom}</div>`;
        if (m.replyTo) bubbleContent += `<div class="reply-quote"><b>${m.replyTo.name}</b>${m.replyTo.text}</div>`;

        if (m.type === 'image') bubbleContent += `<img src="${m.media}" alt="image" onclick="openImageViewer(this.src)">`;
        else if (m.type === 'video') bubbleContent += `<video src="${m.media}" controls></video>`;
        else if (m.type === 'audio') bubbleContent += `<audio src="${m.media}" controls></audio>`;
        else if (m.type === 'file') bubbleContent += `<a href="${m.media}" download="${m.filename || 'file'}" class="file-attachment">📄 ${m.filename || 'Файл'}</a>`;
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
        if (m.who === 'me') {
          readIcon = m.read ? '<span class="read-status read">✓✓</span>' : '<span class="read-status unread">✓</span>';
        }

        div.innerHTML = `<div class="msg-checkbox"></div><div class="msg-meta">${an} • ${m.time} ${readIcon}</div><div class="msg-bubble">${bubbleContent}</div>`;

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
      messagesEl.scrollTop = messagesEl.scrollHeight;
      const savedSize = document.getElementById('chat-text-size').value;
      if (savedSize) document.querySelectorAll('.msg-bubble').forEach(b => b.style.fontSize = savedSize);
    }

    function sendMessage() {
      const text = inputEl.value.trim(); if (!text || !activeId) return;
      if (blockedContacts.has(activeId)) return;
      playClick();
      if (!threads[activeId]) threads[activeId] = [];
      const msgObj = {who: 'me', text, time: getNowTime(), id: liveBackend.newId(), read: false};
      if (replyToMsg) {msgObj.replyTo = {name: replyToMsg.author || contacts.find(x => x.id === activeId).name, text: replyToMsg.text || 'Медиа'}; cancelReply();}
      inputEl.value = '';
      liveBackend.enqueueMessage(activeId, msgObj);
    }
    document.getElementById('send-btn').onclick = sendMessage;
    inputEl.addEventListener('keydown', e => {if (e.key === 'Enter' && !e.shiftKey) {e.preventDefault(); sendMessage();} });
    document.getElementById('search-input').addEventListener('input', renderContacts);

