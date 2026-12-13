    function toggleMic() {
      isMicMuted = !isMicMuted; const btn = document.getElementById('mic-btn');
      if (isMicMuted) {btn.className = 'call-control-btn black'; btn.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;}
      else {btn.className = 'call-control-btn white'; btn.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>`;}
      playClick();
    }

    async function toggleScreenShare() {
      const btn = document.getElementById('share-btn');
      const screenVideo = document.getElementById('screen-share-video');
      const screenContainer = document.getElementById('call-screen-share');
      const avatar = document.getElementById('call-center-avatar');

      if (!isScreenSharing) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
          alert('Демонстрация экрана не поддерживается вашим браузером.');
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getDisplayMedia({video: true});
          screenStream = stream;
          isScreenSharing = true;
          screenVideo.srcObject = stream;

          avatar.style.display = 'none';
          screenContainer.style.display = 'block';

          btn.className = 'call-control-btn white';
          playClick();

          stream.getVideoTracks()[0].onended = () => {
            stopScreenShare();
          };
        } catch (err) {
          console.error('Ошибка при захвате экрана:', err);
        }
      } else {
        stopScreenShare();
      }
    }

    function stopScreenShare() {
      if (screenStream) {
        screenStream.getTracks().forEach(t => t.stop());
        screenStream = null;
      }
      isScreenSharing = false;
      const screenContainer = document.getElementById('call-screen-share');
      const screenVideo = document.getElementById('screen-share-video');
      const avatar = document.getElementById('call-center-avatar');
      const btn = document.getElementById('share-btn');

      screenVideo.srcObject = null;
      screenContainer.style.display = 'none';
      avatar.style.display = 'flex';

      if (btn) {
        btn.className = 'call-control-btn black';
      }
      playClick();
    }

    function startCall() {
      const c = contacts.find(x => x.id === activeId); if (!c || callState.active) return;
      callState.active = true; callState.contactId = activeId; callState.seconds = 0;
      isHolding = false; isScreenSharing = false; isMicMuted = false;

      document.getElementById('call-name').textContent = c.name;
      document.getElementById('call-status').textContent = translations[currentLang].connecting;
      document.getElementById('call-top-avatar').innerHTML = renderAvatar(c.avatar);
      document.getElementById('call-center-avatar').innerHTML = renderAvatar(c.avatar);

      const overlay = document.getElementById('call-overlay');
      overlay.className = 'call-overlay active ringing';

      playRingSound();
      callState.ringInterval = setInterval(playRingSound, 2500);

      callState.connectTimeout = setTimeout(() => {
        clearInterval(callState.ringInterval);
        playConnectSound();

        overlay.classList.remove('ringing');
        overlay.classList.add('connected');

        if (activeId === botId) {
          document.getElementById('call-status').textContent = 'Приготовьтесь говорить...';
          setTimeout(() => {
            document.getElementById('call-status').textContent = 'Запись вашего голоса (10 сек)...';
            playBeep();
            navigator.mediaDevices.getUserMedia({audio: true}).then(stream => {
              botAudioChunks = [];
              botMediaRecorder = new MediaRecorder(stream);
              botMediaRecorder.ondataavailable = e => {if (e.data.size > 0) botAudioChunks.push(e.data);};
              botMediaRecorder.onstop = () => {
                stream.getTracks().forEach(track => track.stop());
                const audioBlob = new Blob(botAudioChunks, {type: 'audio/webm'});
                const audioUrl = URL.createObjectURL(audioBlob);
                const audio = new Audio(audioUrl);
                document.getElementById('call-status').textContent = 'Воспроизведение записи...';
                audio.play();
                audio.onended = () => {document.getElementById('call-status').textContent = 'Запись завершена. Завершите звонок.';};
              };
              botMediaRecorder.start();
              setTimeout(() => {if (botMediaRecorder && botMediaRecorder.state === 'recording') botMediaRecorder.stop();}, 10000);
            }).catch(err => {alert('Не удалось получить доступ к микрофону: ' + err.message); endCall();});
          }, 1000);
        } else {
          document.getElementById('call-status').textContent = '00:00';
          callState.timerInterval = setInterval(() => {
            if (isHolding) return; callState.seconds++;
            const m = String(Math.floor(callState.seconds / 60)).padStart(2, '0');
            const s = String(callState.seconds % 60).padStart(2, '0');
            document.getElementById('call-status').textContent = `${m}:${s}`;
          }, 1000);
        }
      }, 2000);
    }

    function endCall() {
      if (!callState.active) return;
      clearTimeout(callState.connectTimeout); clearInterval(callState.timerInterval); clearInterval(callState.ringInterval);
      playHangupSound(); stopCamera(); stopScreenShare();

      callState.active = false; callState.contactId = null; callState.seconds = 0;
      const overlay = document.getElementById('call-overlay');
      overlay.className = 'call-overlay';

      if (botMediaRecorder && botMediaRecorder.state === 'recording') {botMediaRecorder.stop();}
    }

    async function toggleCamera() {
      const btn = document.getElementById('cam-toggle-btn');
      if (cameraOn) {stopCamera(); playClick(); return;}
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {alert('Camera not supported.'); return;}
      try {
        const stream = await navigator.mediaDevices.getUserMedia({video: true, audio: false});
        cameraStream = stream; cameraOn = true; document.getElementById('self-video').srcObject = stream;
        document.getElementById('call-self-video').style.display = 'block'; btn.className = 'call-control-btn white';
        btn.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14v-4z"/><rect x="3" y="6" width="12" height="12" rx="2"/></svg>`;
        playClick();
      } catch (err) {alert('Camera error.');}
    }
    function stopCamera() {
      if (cameraStream) {cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null;}
      cameraOn = false; document.getElementById('self-video').srcObject = null;
      document.getElementById('call-self-video').style.display = 'none';
      const btn = document.getElementById('cam-toggle-btn');
      if (btn) {btn.className = 'call-control-btn black'; btn.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14v-4z"/><rect x="3" y="6" width="12" height="12" rx="2"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;}
    }

