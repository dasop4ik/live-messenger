    // ===== Звонки =====
    // Аудио/видеозвонки через WebRTC: звук и видео идут напрямую между
    // браузерами (P2P), а сигналинг (offer/answer/ICE) — через Supabase
    // Realtime Broadcast. Для бота и локального демо-режима остаётся
    // упрощённая имитация звонка.

    const CALL_SIGNAL_CHANNEL = 'live-messenger-calls';
    let callSignalChannel = null;
    let callSignalReady = null;
    let callSignalSubscribed = false;
    let callDbChannel = null;
    const seenCallSignals = new Set();

    const CALL_ICONS = {
      micOn: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>`,
      micOff: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`,
      camOn: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14v-4z"/><rect x="3" y="6" width="12" height="12" rx="2"/></svg>`,
      camOff: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14v-4z"/><rect x="3" y="6" width="12" height="12" rx="2"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`
    };

    function isRealCallAvailable(c) {
      return !!(c && c.peerId && c.id !== botId && liveBackend && liveBackend.isReady && liveBackend.isReady());
    }

    function initCallSignaling() {
      ensureCallChannel();
      ensureCallDbChannel();
      cleanupOldCallSignals();
    }

    // Резервный канал сигналинга через таблицу call_signals + Realtime
    // postgres_changes. Broadcast быстрый, но может не дойти (например, если
    // подписка на общий broadcast-канал не успела установиться) — тогда
    // сигнал придёт из базы. Дубликаты отсекаются по sid.
    function ensureCallDbChannel() {
      if (!liveBackend || !liveBackend.isReady || !liveBackend.isReady()) return;
      if (callDbChannel) return;
      const client = liveBackend.client();
      if (!client || !myProfile.id) return;
      callDbChannel = client
        .channel('live-messenger-call-db-' + myProfile.id)
        .on('postgres_changes', {
          event: 'INSERT', schema: 'public', table: 'call_signals',
          filter: 'to_id=eq.' + myProfile.id
        }, payload => {
          const row = payload && payload.new;
          if (!row) return;
          handleCallSignal({
            sid: row.id,
            from: row.from_id,
            to: row.to_id,
            kind: row.kind,
            callId: row.call_id,
            sdp: row.sdp || undefined,
            candidate: row.candidate || undefined
          });
        })
        .subscribe();
    }

    function cleanupOldCallSignals() {
      try {
        const client = liveBackend.client && liveBackend.client();
        if (!client) return;
        const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
        client.from('call_signals').delete().lt('created_at', cutoff).then(() => { }).catch(() => { });
      } catch (e) { }
    }

    function scheduleCallSignalCleanup(callId) {
      if (!callId) return;
      setTimeout(() => {
        try {
          const client = liveBackend.client && liveBackend.client();
          if (client && liveBackend.isReady && liveBackend.isReady()) {
            client.from('call_signals').delete().eq('call_id', callId).then(() => { }).catch(() => { });
          }
        } catch (e) { }
      }, 60000);
    }

    function ensureCallChannel() {
      if (!liveBackend || !liveBackend.isReady || !liveBackend.isReady()) return Promise.resolve(false);
      if (callSignalChannel && callSignalSubscribed) return Promise.resolve(true);
      if (callSignalChannel && callSignalReady) return callSignalReady;
      const client = liveBackend.client();
      if (!client) return Promise.resolve(false);
      const ch = client.channel(CALL_SIGNAL_CHANNEL, { config: { broadcast: { self: false } } });
      ch.on('broadcast', { event: 'call-signal' }, message => {
        const payload = message && message.payload;
        if (!payload || !payload.from || !myProfile.id) return;
        if (payload.to !== myProfile.id) return;
        handleCallSignal(payload);
      });
      callSignalChannel = ch;
      callSignalSubscribed = false;
      callSignalReady = new Promise(resolve => {
        let settled = false;
        const finish = ok => { if (settled) return; settled = true; resolve(ok); };
        const drop = () => {
          // Сначала отвязываем канал, иначе removeChannel вызовет status-колбэк
          // CLOSED, и drop() уйдёт в бесконечную рекурсию.
          if (callSignalChannel === ch) {
            callSignalChannel = null;
            callSignalReady = null;
            callSignalSubscribed = false;
          }
          try { client.removeChannel(ch); } catch (e) { }
        };
        const timer = setTimeout(() => {
          if (callSignalChannel === ch && !callSignalSubscribed) { finish(false); drop(); }
        }, 7000);
        ch.subscribe(status => {
          if (callSignalChannel !== ch) return;
          if (status === 'SUBSCRIBED') {
            clearTimeout(timer);
            callSignalSubscribed = true;
            finish(true);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            clearTimeout(timer);
            callSignalSubscribed = false;
            finish(false);
            drop();
          }
        });
      });
      return callSignalReady;
    }

    async function sendCallSignal(to, kind, data) {
      if (!to || !liveBackend || !liveBackend.isReady || !liveBackend.isReady()) return;
      const payload = Object.assign({
        sid: liveBackend.newId(),
        from: myProfile.id,
        to: to,
        kind: kind,
        callId: callState.callId
      }, data || {});
      // Резервная запись в базу: дойдёт через postgres_changes, даже если
      // broadcast-сообщение потерялось.
      try {
        const client = liveBackend.client && liveBackend.client();
        if (client && payload.callId) {
          client.from('call_signals').insert({
            id: payload.sid,
            from_id: payload.from,
            to_id: payload.to,
            call_id: payload.callId,
            kind: payload.kind,
            sdp: payload.sdp || null,
            candidate: payload.candidate || null
          }).then(res => {
            if (res && res.error) console.warn('call_signals insert', res.error.message);
          }).catch(() => { });
        }
      } catch (e) { }
      try {
        const ready = await ensureCallChannel();
        if (ready && callSignalChannel) {
          await callSignalChannel.send({ type: 'broadcast', event: 'call-signal', payload: payload });
        }
      } catch (e) {
        console.warn('sendCallSignal', e);
      }
    }

    function cleanupCalls() {
      if (callState.active || callState.ending) finishCall(null, {});
      if (callSignalChannel) {
        const ch = callSignalChannel;
        callSignalChannel = null;
        callSignalReady = null;
        callSignalSubscribed = false;
        try { liveBackend.client().removeChannel(ch); } catch (e) { }
      }
      if (callDbChannel) {
        const dbCh = callDbChannel;
        callDbChannel = null;
        try { liveBackend.client().removeChannel(dbCh); } catch (e) { }
      }
      seenCallSignals.clear();
    }

    function baseCallState() {
      return {
        active: false,
        ending: false,
        contactId: null,
        peerId: null,
        callId: null,
        role: null,
        seconds: 0,
        connected: false,
        remoteDescSet: false,
        pendingOffer: null,
        pendingCandidates: [],
        pc: null,
        localStream: null,
        remoteStream: null,
        connectTimeout: null,
        timerInterval: null,
        ringInterval: null,
        closeTimer: null
      };
    }

    function resetCallState() {
      Object.assign(callState, baseCallState());
    }

    function setCallControls(mode) {
      const show = (id, visible) => {
        const el = document.getElementById(id);
        if (el) el.style.display = visible ? 'flex' : 'none';
      };
      show('call-accept-btn', mode === 'incoming');
      show('call-decline-btn', mode === 'incoming');
      show('mic-btn', mode === 'active');
      show('cam-toggle-btn', mode === 'active');
      show('share-btn', mode === 'active');
      show('call-hangup-btn', mode !== 'incoming' && mode !== 'none');
    }

    function setCallStatus(text) {
      const el = document.getElementById('call-status');
      if (el) el.textContent = text;
    }

    function resetCallMediaElements() {
      const audio = document.getElementById('call-remote-audio');
      if (audio) { try { audio.pause(); } catch (e) { } audio.srcObject = null; }
      const rv = document.getElementById('call-remote-video');
      if (rv) { try { rv.pause(); } catch (e) { } rv.srcObject = null; rv.style.display = 'none'; }
      const sv = document.getElementById('self-video');
      if (sv) sv.srcObject = null;
      const selfBox = document.getElementById('call-self-video');
      if (selfBox) selfBox.style.display = 'none';
      const shareBox = document.getElementById('call-screen-share');
      if (shareBox) shareBox.style.display = 'none';
      const shareVid = document.getElementById('screen-share-video');
      if (shareVid) shareVid.srcObject = null;
      const avatar = document.getElementById('call-center-avatar');
      if (avatar) avatar.style.display = 'flex';
    }

    function showCallOverlay(c, status, cls) {
      document.getElementById('call-name').textContent = c.name || 'Звонок';
      setCallStatus(status || '');
      document.getElementById('call-top-avatar').innerHTML = renderAvatar(c.avatar);
      document.getElementById('call-center-avatar').innerHTML = renderAvatar(c.avatar);
      resetCallMediaElements();
      const overlay = document.getElementById('call-overlay');
      overlay.className = 'call-overlay active' + (cls ? ' ' + cls : '');
      const rec = document.getElementById('record-indicator');
      if (rec) rec.classList.remove('active');
      const micBtn = document.getElementById('mic-btn');
      if (micBtn) { micBtn.className = 'call-control-btn white'; micBtn.innerHTML = CALL_ICONS.micOn; }
      const camBtn = document.getElementById('cam-toggle-btn');
      if (camBtn) { camBtn.className = 'call-control-btn black'; camBtn.innerHTML = CALL_ICONS.camOff; }
      const shareBtn = document.getElementById('share-btn');
      if (shareBtn) shareBtn.className = 'call-control-btn black';
    }

    function clearCallTimers() {
      if (callState.connectTimeout) clearTimeout(callState.connectTimeout);
      if (callState.timerInterval) clearInterval(callState.timerInterval);
      if (callState.ringInterval) clearInterval(callState.ringInterval);
      if (callState.closeTimer) clearTimeout(callState.closeTimer);
      callState.connectTimeout = null;
      callState.timerInterval = null;
      callState.ringInterval = null;
      callState.closeTimer = null;
    }

    function stopAllCallMedia() {
      if (callState.pc) {
        const pc = callState.pc;
        callState.pc = null;
        try { pc.onicecandidate = null; pc.ontrack = null; pc.onconnectionstatechange = null; pc.close(); } catch (e) { }
      }
      if (callState.localStream) {
        callState.localStream.getTracks().forEach(t => { try { t.stop(); } catch (e) { } });
        callState.localStream = null;
      }
      if (cameraStream) {
        cameraStream.getTracks().forEach(t => { try { t.stop(); } catch (e) { } });
        cameraStream = null;
      }
      if (screenStream) {
        screenStream.getTracks().forEach(t => { try { t.stop(); } catch (e) { } });
        screenStream = null;
      }
      cameraOn = false;
      isScreenSharing = false;
      isMicMuted = false;
      isHolding = false;
      if (botMediaRecorder) {
        try { botMediaRecorder.onstop = null; if (botMediaRecorder.state === 'recording') botMediaRecorder.stop(); } catch (e) { }
        botMediaRecorder = null;
      }
      botAudioChunks = [];
      callState.remoteStream = null;
      resetCallMediaElements();
      const micBtn = document.getElementById('mic-btn');
      if (micBtn) { micBtn.className = 'call-control-btn white'; micBtn.innerHTML = CALL_ICONS.micOn; }
      const camBtn = document.getElementById('cam-toggle-btn');
      if (camBtn) { camBtn.className = 'call-control-btn black'; camBtn.innerHTML = CALL_ICONS.camOff; }
      const shareBtn = document.getElementById('share-btn');
      if (shareBtn) shareBtn.className = 'call-control-btn black';
    }

    function finishCall(statusText, opts) {
      if (!callState.active && !callState.ending) return;
      opts = opts || {};
      const peerId = callState.peerId;
      const callId = callState.callId;
      const role = callState.role;
      if (opts.notify && peerId && callId && role !== 'demo') {
        sendCallSignal(peerId, opts.signalKind || 'hangup', { callId: callId });
      }
      clearCallTimers();
      stopAllCallMedia();
      scheduleCallSignalCleanup(callId);
      const overlay = document.getElementById('call-overlay');
      if (statusText && opts.delay) {
        setCallStatus(statusText);
        if (overlay) overlay.className = 'call-overlay active connected';
        setCallControls('none');
        callState.ending = true;
        callState.active = false;
        callState.closeTimer = setTimeout(() => {
          if (overlay) overlay.className = 'call-overlay';
          resetCallState();
        }, opts.delay);
      } else {
        if (overlay) overlay.className = 'call-overlay';
        resetCallState();
      }
    }

    function startCallTimer() {
      if (callState.timerInterval) clearInterval(callState.timerInterval);
      callState.seconds = 0;
      setCallStatus('00:00');
      callState.timerInterval = setInterval(() => {
        if (!callState.active || isHolding) return;
        callState.seconds++;
        const m = String(Math.floor(callState.seconds / 60)).padStart(2, '0');
        const s = String(callState.seconds % 60).padStart(2, '0');
        setCallStatus(`${m}:${s}`);
      }, 1000);
    }

    function markCallConnected() {
      if (!callState.active || callState.connected) return;
      callState.connected = true;
      if (callState.connectTimeout) { clearTimeout(callState.connectTimeout); callState.connectTimeout = null; }
      if (callState.ringInterval) { clearInterval(callState.ringInterval); callState.ringInterval = null; }
      playConnectSound();
      const overlay = document.getElementById('call-overlay');
      if (overlay) { overlay.classList.remove('ringing'); overlay.classList.add('connected'); }
      setCallControls('active');
      startCallTimer();
    }

    function updateRemoteMedia() {
      const remote = callState.remoteStream;
      const audioEl = document.getElementById('call-remote-audio');
      const videoEl = document.getElementById('call-remote-video');
      const avatar = document.getElementById('call-center-avatar');
      if (!remote) {
        if (videoEl) { videoEl.srcObject = null; videoEl.style.display = 'none'; }
        if (avatar) avatar.style.display = 'flex';
        return;
      }
      if (audioEl) {
        if (audioEl.srcObject !== remote) audioEl.srcObject = remote;
        const p = audioEl.play();
        if (p && p.catch) p.catch(() => { });
      }
      const videoTracks = remote.getVideoTracks().filter(t => t.readyState === 'live');
      const showVideo = videoTracks.some(t => !t.muted && t.enabled !== false);
      if (videoEl) {
        if (videoTracks.length) {
          // Видеоэлемент всегда подключён к потоку, пока есть видеодорожка:
          // так браузер быстрее декодирует первые кадры и снимает mute с трека.
          if (videoEl.srcObject !== remote) videoEl.srcObject = remote;
          videoEl.muted = true;
          const p = videoEl.play();
          if (p && p.catch) p.catch(() => { });
          videoEl.style.display = showVideo ? 'block' : 'none';
        } else {
          videoEl.style.display = 'none';
          if (videoEl.srcObject) videoEl.srcObject = null;
        }
      }
      if (avatar) avatar.style.display = showVideo ? 'none' : 'flex';
    }

    function flushPendingCandidates() {
      const pc = callState.pc;
      if (!pc || !callState.remoteDescSet) return;
      const queue = callState.pendingCandidates || [];
      callState.pendingCandidates = [];
      queue.forEach(c => {
        try { pc.addIceCandidate(c).catch(() => { }); } catch (e) { }
      });
    }

    function setupPeerConnection(peerId, callId) {
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun.cloudflare.com:3478' }
        ]
      });
      callState.pc = pc;
      callState.remoteStream = new MediaStream();
      pc.onicecandidate = event => {
        if (!event.candidate) return;
        const candidate = event.candidate.toJSON ? event.candidate.toJSON() : event.candidate;
        sendCallSignal(peerId, 'ice', { candidate: candidate, callId: callId });
      };
      pc.ontrack = event => {
        if (callState.pc !== pc) return;
        if (event.streams && event.streams[0]) {
          callState.remoteStream = event.streams[0];
        } else if (!callState.remoteStream.getTracks().includes(event.track)) {
          callState.remoteStream.addTrack(event.track);
        }
        const track = event.track;
        track.onmute = () => { if (callState.pc === pc) updateRemoteMedia(); };
        track.onunmute = () => { if (callState.pc === pc) updateRemoteMedia(); };
        track.onended = () => { if (callState.pc === pc) updateRemoteMedia(); };
        updateRemoteMedia();
      };
      pc.onconnectionstatechange = () => {
        if (callState.pc !== pc) return;
        if (pc.connectionState === 'connected') {
          markCallConnected();
        } else if (pc.connectionState === 'failed') {
          finishCall('Не удалось соединиться', { notify: true, delay: 1600 });
        }
      };
    }

    async function renegotiateCall() {
      const pc = callState.pc;
      if (!pc || !callState.active || !callState.connected || callState.ending) return;
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendCallSignal(callState.peerId, 'offer', { sdp: pc.localDescription.sdp, callId: callState.callId });
      } catch (err) {
        console.warn('renegotiateCall', err);
      }
    }

    async function handleRenegotiationOffer(p) {
      const pc = callState.pc;
      if (!pc) return;
      try {
        await pc.setRemoteDescription({ type: 'offer', sdp: p.sdp });
        callState.remoteDescSet = true;
        flushPendingCandidates();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendCallSignal(p.from, 'answer', { sdp: pc.localDescription.sdp, callId: callState.callId });
      } catch (err) {
        console.warn('handleRenegotiationOffer', err);
      }
    }

    async function handleAnswer(p) {
      const pc = callState.pc;
      if (!pc || callState.callId !== p.callId) return;
      try {
        await pc.setRemoteDescription({ type: 'answer', sdp: p.sdp });
        callState.remoteDescSet = true;
        flushPendingCandidates();
      } catch (err) {
        console.warn('handleAnswer', err);
      }
    }

    async function handleRemoteIce(p) {
      if (callState.callId !== p.callId || !p.candidate) return;
      if (callState.pc && callState.remoteDescSet) {
        try { await callState.pc.addIceCandidate(p.candidate); } catch (e) { }
      } else {
        callState.pendingCandidates.push(p.candidate);
      }
    }

    async function handleIncomingOffer(p) {
      if (callState.ending) return;
      if (callState.active) {
        if (callState.callId === p.callId) {
          if (callState.pc && callState.remoteDescSet && callState.connected) await handleRenegotiationOffer(p);
          return;
        }
        sendCallSignal(p.from, 'busy', { callId: p.callId });
        return;
      }
      const known = contacts.find(x => !x.isGroup && x.peerId === p.from);
      // Заблокированный пользователь не может дозвониться: отклоняем вызов.
      if (known && blockedContacts.has(known.id)) {
        sendCallSignal(p.from, 'decline', { callId: p.callId });
        return;
      }
      // Если звонящий ещё не добавлен в контакты получателя, всё равно
      // принимаем звонок и подгружаем его профиль для отображения имени.
      const c = known || {
        id: 'peer-' + p.from,
        peerId: p.from,
        name: 'Входящий звонок',
        avatar: typeof defaultAvatarUrl !== 'undefined' ? defaultAvatarUrl : '',
        username: ''
      };
      resetCallState();
      callState.active = true;
      callState.role = 'callee';
      callState.contactId = c.id;
      callState.peerId = p.from;
      callState.callId = p.callId;
      callState.pendingOffer = { sdp: p.sdp };
      callState.pendingCandidates = [];
      showCallOverlay(c, 'Входящий звонок…', 'ringing');
      if (!known) {
        (async () => {
          try {
            const client = liveBackend.client && liveBackend.client();
            if (!client) return;
            const { data: prof } = await client.from('profiles')
              .select('id,display_name,username,avatar').eq('id', p.from).maybeSingle();
            if (!prof || !callState.active || callState.callId !== p.callId) return;
            const nameEl = document.getElementById('call-name');
            if (nameEl) nameEl.textContent = prof.display_name || prof.username || 'Звонок';
            const av = prof.avatar || (typeof defaultAvatarUrl !== 'undefined' ? defaultAvatarUrl : '');
            const topAv = document.getElementById('call-top-avatar');
            if (topAv) topAv.innerHTML = renderAvatar(av);
            const centerAv = document.getElementById('call-center-avatar');
            if (centerAv) centerAv.innerHTML = renderAvatar(av);
          } catch (e) { }
        })();
      }
      setCallControls('incoming');
      // Сообщаем звонящему, что входящий звонок реально дошёл до собеседника.
      sendCallSignal(p.from, 'ringing', { callId: p.callId });
      playRingSound();
      callState.ringInterval = setInterval(playRingSound, 2500);
      callState.connectTimeout = setTimeout(() => {
        if (callState.active && callState.role === 'callee' && !callState.connected) {
          finishCall('Пропущенный звонок', { notify: true, signalKind: 'decline', delay: 1000 });
        }
      }, 45000);
    }

    function handleCallSignal(p) {
      if (!p || !p.from || p.from === myProfile.id) return;
      // Один и тот же сигнал может прийти и через Broadcast, и из базы.
      if (p.sid) {
        if (seenCallSignals.has(p.sid)) return;
        seenCallSignals.add(p.sid);
        if (seenCallSignals.size > 500) {
          const first = seenCallSignals.values().next();
          if (!first.done) seenCallSignals.delete(first.value);
        }
      }
      if (p.kind === 'offer') { handleIncomingOffer(p); return; }
      if (callState.ending) return;
      if (p.kind === 'ringing') {
        if (callState.active && callState.role === 'caller' && callState.callId === p.callId && !callState.connected) {
          setCallStatus('Идёт вызов…');
        }
        return;
      }
      if (p.kind === 'answer') { handleAnswer(p); return; }
      if (p.kind === 'ice') { handleRemoteIce(p); return; }
      if (p.kind === 'hangup') {
        if (!callState.active) return;
        if (callState.callId === p.callId || (!p.callId && callState.peerId === p.from)) {
          if (callState.role === 'callee' && !callState.connected) {
            finishCall('Вызов отменён', { delay: 1000 });
          } else {
            finishCall(null, {});
          }
        }
        return;
      }
      if (p.kind === 'decline' && callState.active && callState.role === 'caller' && callState.callId === p.callId) {
        finishCall('Вызов отклонён', { delay: 1300 });
        return;
      }
      if (p.kind === 'busy' && callState.active && callState.role === 'caller' && callState.callId === p.callId) {
        finishCall('Собеседник занят', { delay: 1300 });
        return;
      }
    }

    async function startCall() {
      const c = contacts.find(x => x.id === activeId);
      if (!c || callState.active || callState.ending) return;
      playClick();
      const cloudMode = !!(liveBackend && liveBackend.isConfigured && liveBackend.isConfigured());
      if (c.id === botId || !cloudMode) {
        startDemoCall(c);
        return;
      }
      if (c.isChannel) {
        showToast('В каналах звонки недоступны.');
        return;
      }
      if (c.isGroup) {
        showToast('Групповые звонки пока не поддерживаются — позвоните собеседнику в личном чате.');
        return;
      }
      if (blockedContacts.has(c.id)) {
        showToast('Вы заблокировали этого пользователя. Разблокируйте его в профиле, чтобы позвонить.');
        return;
      }
      if (!isRealCallAvailable(c)) {
        showToast('Не удалось определить аккаунт собеседника для звонка. Удалите контакт и добавьте его заново (или попросите собеседника открыть чат с вами).');
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('Ваш браузер не поддерживает звонки: нет доступа к микрофону.');
        return;
      }
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } catch (err) {
        showToast('Не удалось получить доступ к микрофону: ' + (err && err.message ? err.message : err));
        return;
      }
      if (callState.active || callState.ending) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      // Сигналинг идёт двумя путями (Broadcast + таблица call_signals),
      // поэтому не требуем, чтобы broadcast-канал был готов прямо сейчас.
      ensureCallChannel();
      ensureCallDbChannel();
      resetCallState();
      const callId = liveBackend.newId();
      callState.active = true;
      callState.role = 'caller';
      callState.contactId = c.id;
      callState.peerId = c.peerId;
      callState.callId = callId;
      callState.localStream = stream;
      showCallOverlay(c, 'Вызов…', 'ringing');
      setCallControls('caller-ringing');
      playRingSound();
      callState.ringInterval = setInterval(playRingSound, 2500);
      callState.connectTimeout = setTimeout(() => {
        if (callState.active && callState.callId === callId && !callState.connected) {
          finishCall('Нет ответа', { notify: true, delay: 1400 });
        }
      }, 45000);
      try {
        setupPeerConnection(c.peerId, callId);
        stream.getTracks().forEach(track => callState.pc.addTrack(track, stream));
        const offer = await callState.pc.createOffer();
        await callState.pc.setLocalDescription(offer);
        if (callState.active && callState.callId === callId) {
          await sendCallSignal(c.peerId, 'offer', { sdp: callState.pc.localDescription.sdp, callId: callId });
        }
      } catch (err) {
        console.warn('startCall offer', err);
        if (callState.active && callState.callId === callId) {
          finishCall('Не удалось начать звонок', { notify: true, delay: 1400 });
        }
      }
    }

    function startDemoCall(c) {
      resetCallState();
      stopAllCallMedia();
      callState.active = true;
      callState.role = 'demo';
      callState.contactId = c.id;
      callState.seconds = 0;
      isHolding = false;
      isScreenSharing = false;
      isMicMuted = false;
      showCallOverlay(c, translations[currentLang].connecting || 'Соединение...', 'ringing');
      setCallControls('caller-ringing');
      playRingSound();
      callState.ringInterval = setInterval(playRingSound, 2500);
      callState.connectTimeout = setTimeout(() => {
        if (!callState.active) return;
        clearInterval(callState.ringInterval);
        callState.ringInterval = null;
        playConnectSound();
        const overlay = document.getElementById('call-overlay');
        overlay.classList.remove('ringing');
        overlay.classList.add('connected');
        setCallControls('active');
        if (c.id === botId) {
          setCallStatus('Приготовьтесь говорить...');
          setTimeout(() => {
            if (!callState.active) return;
            setCallStatus('Запись вашего голоса (10 сек)...');
            playBeep();
            navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
              if (!callState.active) { stream.getTracks().forEach(t => t.stop()); return; }
              botAudioChunks = [];
              botMediaRecorder = new MediaRecorder(stream);
              botMediaRecorder.ondataavailable = e => { if (e.data.size > 0) botAudioChunks.push(e.data); };
              botMediaRecorder.onstop = () => {
                stream.getTracks().forEach(track => track.stop());
                if (!callState.active) return;
                const audioBlob = new Blob(botAudioChunks, { type: 'audio/webm' });
                const audioUrl = URL.createObjectURL(audioBlob);
                const audio = new Audio(audioUrl);
                setCallStatus('Воспроизведение записи...');
                audio.play();
                audio.onended = () => { if (callState.active) setCallStatus('Запись завершена. Завершите звонок.'); };
              };
              botMediaRecorder.start();
              setTimeout(() => {
                if (botMediaRecorder && botMediaRecorder.state === 'recording') botMediaRecorder.stop();
              }, 10000);
            }).catch(err => {
              showToast('Не удалось получить доступ к микрофону: ' + err.message);
              endCall();
            });
          }, 1000);
        } else {
          startCallTimer();
        }
      }, 2000);
    }

    function acceptCall() {
      if (!callState.active || callState.role !== 'callee' || !callState.pendingOffer || callState.ending) return;
      playClick();
      const offer = callState.pendingOffer;
      callState.pendingOffer = null;
      const callId = callState.callId;
      const peerId = callState.peerId;
      if (callState.ringInterval) { clearInterval(callState.ringInterval); callState.ringInterval = null; }
      (async () => {
        let stream;
        try {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Микрофон недоступен');
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        } catch (err) {
          showToast('Не удалось получить доступ к микрофону: ' + (err && err.message ? err.message : err));
          if (callState.active && callState.callId === callId) declineCall();
          return;
        }
        if (!callState.active || callState.callId !== callId) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        callState.localStream = stream;
        isMicMuted = false;
        const overlay = document.getElementById('call-overlay');
        if (overlay) overlay.className = 'call-overlay active connected';
        setCallStatus('Соединение…');
        setCallControls('callee-connecting');
        try {
          setupPeerConnection(peerId, callId);
          stream.getTracks().forEach(track => callState.pc.addTrack(track, stream));
          await callState.pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
          callState.remoteDescSet = true;
          flushPendingCandidates();
          const answer = await callState.pc.createAnswer();
          await callState.pc.setLocalDescription(answer);
          await sendCallSignal(peerId, 'answer', { sdp: callState.pc.localDescription.sdp, callId: callId });
        } catch (err) {
          console.warn('acceptCall', err);
          if (callState.active && callState.callId === callId) {
            finishCall('Ошибка соединения', { notify: true, delay: 1600 });
          }
        }
      })();
    }

    function declineCall() {
      if (!callState.active) { finishCall(null, {}); return; }
      playClick();
      playHangupSound();
      const ringing = callState.role === 'callee' && !callState.connected;
      finishCall(null, { notify: true, signalKind: ringing ? 'decline' : 'hangup' });
    }

    function endCall() {
      if (!callState.active) return;
      playHangupSound();
      finishCall(null, { notify: true, signalKind: 'hangup' });
    }

    function toggleMic() {
      playClick();
      isMicMuted = !isMicMuted;
      if (callState.localStream) {
        callState.localStream.getAudioTracks().forEach(t => { t.enabled = !isMicMuted; });
      }
      const btn = document.getElementById('mic-btn');
      if (btn) {
        btn.className = isMicMuted ? 'call-control-btn black' : 'call-control-btn white';
        btn.innerHTML = isMicMuted ? CALL_ICONS.micOff : CALL_ICONS.micOn;
      }
    }

    async function toggleCamera() {
      if (cameraOn) { stopCamera(); playClick(); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('Камера не поддерживается вашим браузером.');
        return;
      }
      if (callState.pc && (!callState.connected || callState.ending)) return;
      playClick();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (!callState.active) { stream.getTracks().forEach(t => t.stop()); return; }
        cameraStream = stream;
        cameraOn = true;
        const selfVideo = document.getElementById('self-video');
        if (selfVideo) selfVideo.srcObject = stream;
        const box = document.getElementById('call-self-video');
        if (box) box.style.display = 'block';
        const btn = document.getElementById('cam-toggle-btn');
        if (btn) { btn.className = 'call-control-btn white'; btn.innerHTML = CALL_ICONS.camOn; }
        if (callState.pc) {
          const track = stream.getVideoTracks()[0];
          if (track) {
            const sender = callState.pc.getSenders().find(s => s.track && s.track.kind === 'video');
            if (sender) {
              await sender.replaceTrack(track);
            } else {
              callState.pc.addTrack(track, stream);
              await renegotiateCall();
            }
          }
        }
      } catch (err) {
        console.warn('toggleCamera', err);
        showToast('Не удалось включить камеру: ' + (err && err.message ? err.message : err));
      }
    }

    async function stopCamera() {
      const pc = callState.pc;
      if (cameraStream) {
        cameraStream.getTracks().forEach(t => { try { t.stop(); } catch (e) { } });
        cameraStream = null;
      }
      cameraOn = false;
      const selfVideo = document.getElementById('self-video');
      if (selfVideo) selfVideo.srcObject = null;
      const box = document.getElementById('call-self-video');
      if (box) box.style.display = 'none';
      const btn = document.getElementById('cam-toggle-btn');
      if (btn) { btn.className = 'call-control-btn black'; btn.innerHTML = CALL_ICONS.camOff; }
      if (pc && callState.pc === pc && !isScreenSharing) {
        const sender = pc.getSenders().find(s => s.track && s.track.kind === 'video');
        if (sender) {
          try { pc.removeTrack(sender); } catch (e) { }
          await renegotiateCall();
        }
      }
    }

    async function toggleScreenShare() {
      if (!callState.active) return;
      playClick();
      if (isScreenSharing) { stopScreenShare(); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        showToast('Демонстрация экрана не поддерживается вашим браузером.');
        return;
      }
      if (callState.pc && (!callState.connected || callState.ending)) return;
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        if (!callState.active) { stream.getTracks().forEach(t => t.stop()); return; }
        screenStream = stream;
        isScreenSharing = true;
        const screenVideo = document.getElementById('screen-share-video');
        if (screenVideo) screenVideo.srcObject = stream;
        const screenContainer = document.getElementById('call-screen-share');
        if (screenContainer) screenContainer.style.display = 'block';
        const btn = document.getElementById('share-btn');
        if (btn) btn.className = 'call-control-btn white';
        const screenTrack = stream.getVideoTracks()[0];
        if (screenTrack) screenTrack.onended = () => { if (isScreenSharing) stopScreenShare(); };
        if (callState.pc && screenTrack) {
          const sender = callState.pc.getSenders().find(s => s.track && s.track.kind === 'video');
          if (sender) {
            await sender.replaceTrack(screenTrack);
          } else {
            callState.pc.addTrack(screenTrack, stream);
            await renegotiateCall();
          }
        }
      } catch (err) {
        console.warn('toggleScreenShare', err);
      }
    }

    async function stopScreenShare() {
      const pc = callState.pc;
      const stream = screenStream;
      if (pc && callState.pc === pc) {
        const screenTrack = stream ? stream.getVideoTracks()[0] : null;
        const sender = pc.getSenders().find(s => s.track && s.track.kind === 'video');
        if (sender && (!screenTrack || sender.track === screenTrack)) {
          const camTrack = cameraOn && cameraStream ? cameraStream.getVideoTracks()[0] : null;
          if (camTrack && camTrack.readyState === 'live') {
            try { await sender.replaceTrack(camTrack); } catch (e) { }
          } else {
            try { pc.removeTrack(sender); } catch (e) { }
            await renegotiateCall();
          }
        }
      }
      if (stream) stream.getTracks().forEach(t => { try { t.stop(); } catch (e) { } });
      screenStream = null;
      isScreenSharing = false;
      const screenVideo = document.getElementById('screen-share-video');
      if (screenVideo) screenVideo.srcObject = null;
      const screenContainer = document.getElementById('call-screen-share');
      if (screenContainer) screenContainer.style.display = 'none';
      const btn = document.getElementById('share-btn');
      if (btn) btn.className = 'call-control-btn black';
      playClick();
    }

    window.addEventListener('beforeunload', () => {
      if (callState.active && callState.peerId && callState.callId && callState.role !== 'demo' && callSignalChannel) {
        try {
          callSignalChannel.send({
            type: 'broadcast',
            event: 'call-signal',
            payload: { from: myProfile.id, to: callState.peerId, kind: 'hangup', callId: callState.callId }
          });
        } catch (e) { }
      }
    });
