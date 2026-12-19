    function renderAvatar(avatarStr) {
      if (avatarStr && (avatarStr.startsWith('data:image') || avatarStr.startsWith('http'))) {
        return `<img src="${avatarStr}" alt="avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
      }
      return avatarStr || `<img src="${defaultAvatarUrl}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
    }
    function getNowTime() {
      const d = new Date();
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
    function updateProfileDisplay() {
      // Имя и основные данные профиля всегда синхронизируем с myProfile,
      // чтобы ник не пропадал и не устаревал после смены статуса/профиля.
      const myNameEl = document.getElementById('display-my-name');
      if (myNameEl && myProfile.name) myNameEl.textContent = myProfile.name;
      const viewName = document.getElementById('view-name');
      if (viewName && myProfile.name) viewName.textContent = myProfile.name;
      const viewUsername = document.getElementById('view-username');
      if (viewUsername && myProfile.username) viewUsername.textContent = '@' + myProfile.username;
      const viewPhone = document.getElementById('view-phone');
      if (viewPhone) viewPhone.textContent = myProfile.phone || '';
      const viewBio = document.getElementById('view-bio');
      if (viewBio) viewBio.textContent = myProfile.bio || '';
      const ac = document.getElementById('my-avatar-display');
      if (ac) ac.innerHTML = `${renderAvatar(myProfile.avatar)}<div class="my-status-dot ${myProfile.status}" id="my-status-dot" onclick="toggleStatusMenu(event)" title="${getStatusText(myProfile.status)}"></div>`;
      const accPhone = document.getElementById('tg-acc-phone');
      if (accPhone) accPhone.textContent = myProfile.phone;
      const accUser = document.getElementById('tg-acc-username');
      if (accUser) accUser.textContent = '@' + myProfile.username;
      const accCustom = document.getElementById('tg-acc-custom');
      if (accCustom) accCustom.textContent = (myProfile.customStatus || '').trim() || '—';
      const accBirthday = document.getElementById('tg-acc-birthday');
      if (accBirthday) accBirthday.textContent = myProfile.birthday && typeof formatBirthday === 'function' ? formatBirthday(myProfile.birthday) : '—';
      const myStory = document.getElementById('my-story-avatar');
      if (myStory) myStory.innerHTML = renderAvatar(myProfile.avatar);
      const viewStatus = document.getElementById('view-status');
      if (viewStatus && typeof getStatusText === 'function') viewStatus.textContent = getStatusText(myProfile.status);
      const moodEl = document.getElementById('display-my-mood');
      if (moodEl) {
        const cs = (myProfile.customStatus || '').trim();
        moodEl.textContent = cs || (typeof getStatusText === 'function' ? getStatusText(myProfile.status) : '');
        moodEl.title = 'Нажмите на точку статуса, чтобы сменить статус';
      }
      const viewCustom = document.getElementById('view-custom-status');
      if (viewCustom) viewCustom.textContent = (myProfile.customStatus || '').trim() || '—';
      const viewBirthday = document.getElementById('view-birthday');
      if (viewBirthday) viewBirthday.textContent = myProfile.birthday && typeof formatBirthday === 'function' ? formatBirthday(myProfile.birthday) : '—';
      const editCustom = document.getElementById('edit-custom-status');
      if (editCustom && document.activeElement !== editCustom) editCustom.value = myProfile.customStatus || '';
      const editBirthday = document.getElementById('edit-birthday');
      if (editBirthday && document.activeElement !== editBirthday) editBirthday.value = myProfile.birthday || '';
    }

    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    function playClick() {if (!soundsEnabled) return; if (audioCtx.state === 'suspended') audioCtx.resume(); const o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(800, audioCtx.currentTime); o.frequency.exponentialRampToValueAtTime(300, audioCtx.currentTime + .05); g.gain.setValueAtTime(.05, audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + .05); o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + .05);}
    function playTypeSound() {if (!soundsEnabled) return; if (audioCtx.state === 'suspended') audioCtx.resume(); const o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.type = 'square'; o.frequency.setValueAtTime(1200, audioCtx.currentTime); o.frequency.exponentialRampToValueAtTime(600, audioCtx.currentTime + .02); g.gain.setValueAtTime(.02, audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + .02); o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + .02);}
    function playTrashSound() {if (!soundsEnabled) return; if (audioCtx.state === 'suspended') audioCtx.resume(); const bs = audioCtx.sampleRate * .4, buf = audioCtx.createBuffer(1, bs, audioCtx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < bs; i++) d[i] = Math.random() * 2 - 1; const n = audioCtx.createBufferSource(); n.buffer = buf; const f = audioCtx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(800, audioCtx.currentTime); f.frequency.exponentialRampToValueAtTime(100, audioCtx.currentTime + .4); const g = audioCtx.createGain(); g.gain.setValueAtTime(.2, audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(.01, audioCtx.currentTime + .4); n.connect(f); f.connect(g); g.connect(audioCtx.destination); n.start();}
    function playRingSound() {if (!soundsEnabled) return; if (audioCtx.state === 'suspended') audioCtx.resume(); const t = audioCtx.currentTime;[0, .45].forEach(off => {const o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(620, t + off); o.frequency.setValueAtTime(780, t + off + .18); g.gain.setValueAtTime(.001, t + off); g.gain.exponentialRampToValueAtTime(.12, t + off + .02); g.gain.setValueAtTime(.12, t + off + .18); g.gain.exponentialRampToValueAtTime(.001, t + off + .25); o.connect(g); g.connect(audioCtx.destination); o.start(t + off); o.stop(t + off + .3);});}
    function playConnectSound() {if (!soundsEnabled) return; if (audioCtx.state === 'suspended') audioCtx.resume(); const t = audioCtx.currentTime;[523.25, 659.25, 783.99].forEach((fr, i) => {const o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(fr, t + i * .1); g.gain.setValueAtTime(.001, t + i * .1); g.gain.exponentialRampToValueAtTime(.09, t + i * .1 + .02); g.gain.exponentialRampToValueAtTime(.001, t + i * .1 + .18); o.connect(g); g.connect(audioCtx.destination); o.start(t + i * .1); o.stop(t + i * .1 + .2);});}
    function playHangupSound() {if (!soundsEnabled) return; if (audioCtx.state === 'suspended') audioCtx.resume(); const t = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(140, t + .35); g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + .35); o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + .35);}
    function playIncomingSound() {if (!soundsEnabled) return; if (audioCtx.state === 'suspended') audioCtx.resume(); const t = audioCtx.currentTime; const note = (freq, start, dur, vol) => {const o = audioCtx.createOscillator(); const g = audioCtx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(freq, t + start); g.gain.setValueAtTime(0.001, t + start); g.gain.exponentialRampToValueAtTime(vol, t + start + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + start + dur); o.connect(g); g.connect(audioCtx.destination); o.start(t + start); o.stop(t + start + dur + 0.05);}; note(880, 0, 0.15, 0.1); note(1046.50, 0.12, 0.3, 0.1);}

    function toggleStatusMenu(event) {
      event.stopPropagation(); playClick();
      const isActive = statusMenu.classList.toggle('active');
      const dot = document.getElementById('my-status-dot');
      if (dot) isActive ? dot.classList.add('menu-open') : dot.classList.remove('menu-open');
      infoCloud.classList.remove('active'); contactProfilePopup.classList.remove('active');
    }
    function setMyStatus(status) {
      playClick(); myProfile.status = status;
      liveBackend.updateProfile({status: status});
      const dot = document.getElementById('my-status-dot');
      if (dot) {dot.className = `my-status-dot ${status}`; dot.title = getStatusText(status); void dot.offsetWidth; dot.classList.add('pop'); setTimeout(() => dot.classList.remove('pop'), 500);}
      const moodNow = document.getElementById('display-my-mood');
      if (moodNow) moodNow.textContent = (myProfile.customStatus || '').trim() || getStatusText(status);
      const viewStatus = document.getElementById('view-status');
      if (viewStatus) viewStatus.textContent = getStatusText(status);
      const statusSelect = document.getElementById('edit-status');
      if (statusSelect) statusSelect.value = status;
      statusMenu.classList.remove('active'); if (dot) dot.classList.remove('menu-open');
      if (typeof showToast === 'function') showToast('Статус изменён: ' + getStatusText(status));
    }

