/**
 * Live Messenger — Supabase backend adapter.
 *
 * Работает в двух режимах:
 *   1. Supabase настроен (js/config.js) — аккаунты, профили, контакты, чаты,
 *      сообщения и истории хранятся в Postgres, сообщения приходят по Realtime.
 *   2. Supabase не настроен — приложение полностью работает на localStorage,
 *      как и раньше (удобно для демо и офлайн-разработки).
 */
window.liveBackend = (function () {
  'use strict';

  const cfg = window.LIVE_SUPABASE || {};
  const configured = Boolean(
    cfg.url && cfg.anonKey &&
    !String(cfg.url).includes('YOUR-PROJECT') &&
    !String(cfg.anonKey).includes('YOUR-ANON')
  );

  let client = null;
  let authSession = null;
  let currentProfile = null;
  let channel = null;
  let reloadTimer = null;
  let typingChannel = null;
  let lastTypingAt = 0;

  if (configured && window.supabase && window.supabase.createClient) {
    client = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }

  function isConfigured() { return configured; }
  function isReady() { return Boolean(client && authSession); }
  function uid() { return authSession && authSession.user ? authSession.user.id : null; }

  function newId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function normalizePhoneKey(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (!/^[+\d][\d\s()\-]+$/.test(trimmed)) return trimmed;
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) return '+7' + digits.slice(1);
    if (digits.length === 10) return '+7' + digits;
    if (digits.length >= 7) return '+' + digits;
    return trimmed;
  }

  function loginKeyToEmail(loginKey) {
    const bytes = new TextEncoder().encode(String(loginKey).trim().toLowerCase());
    let hex = '';
    bytes.forEach(b => { hex += b.toString(16).padStart(2, '0'); });
    return hex + '@live-messenger.local';
  }

  function timeFromTs(ts) {
    const d = ts ? new Date(ts) : new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function translateError(message) {
    if (!message) return 'Неизвестная ошибка Supabase';
    const m = message.toLowerCase();
    if (m.includes('invalid login credentials')) return 'Неверный логин или пароль';
    if (m.includes('user already registered')) return 'Аккаунт с таким логином уже существует';
    if (m.includes('duplicate key') && m.includes('username')) return 'Этот username уже занят';
    if (m.includes('duplicate key') && m.includes('login_key')) return 'Аккаунт с таким логином уже существует';
    if (m.includes('email not confirmed')) return 'Email не подтверждён. Отключите подтверждение email в Supabase → Authentication → Providers → Email.';
    if (m.includes('password should be at least')) return 'Пароль должен быть не менее 6 символов';
    if (m.includes('failed to fetch') || m.includes('networkerror') || m.includes('load failed') || m.includes('network request failed')) return 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.';
    if (m.includes('rate limit') || m.includes('too many requests') || m.includes('security purposes')) return 'Слишком много попыток. Подождите минуту и попробуйте снова.';
    return message;
  }

  function mapProfile(row) {
    if (!row) return null;
    return {
      id: row.id,
      loginKey: row.login_key,
      username: row.username,
      name: row.display_name,
      displayName: row.display_name,
      phone: row.phone || '+7 (000) 000-00-00',
      avatar: row.avatar || (typeof defaultAvatarUrl !== 'undefined' ? defaultAvatarUrl : ''),
      role: row.role || 'User',
      bio: row.bio || '',
      status: row.status || 'online',
      phoneVisibility: row.phone_visibility || 'all',
      avatarVisibility: row.avatar_visibility || 'all',
      lastSeenVisibility: row.last_seen_visibility || 'all',
      whoCanMessage: row.who_can_message || 'all',
      customStatus: row.custom_status || '',
      birthday: row.birthday || '',
      lastSeen: row.last_seen ? new Date(row.last_seen).getTime() : 0,
      lastUsernameChange: Number(row.last_username_change || 0)
    };
  }

  function profileRow(profile, userId) {
    return {
      id: userId,
      login_key: profile.loginKey,
      username: profile.username,
      display_name: profile.name || profile.displayName || profile.username,
      phone: profile.phone || null,
      avatar: profile.avatar || null,
      role: profile.role || 'User',
      bio: profile.bio || '',
      status: profile.status || 'online',
      last_username_change: Number(profile.lastUsernameChange || 0)
    };
  }

  function mapContact(row) {
    const pinned = row.pinned_message_id || null;
    return {
      id: row.id,
      conversationId: row.conversation_id,
      peerId: row.peer_id,
      name: row.name,
      phone: row.phone || '',
      username: row.username || '',
      avatar: row.avatar || (typeof defaultAvatarUrl !== 'undefined' ? defaultAvatarUrl : ''),
      status: row.status || 'online',
      role: row.role || 'User',
      bio: row.bio || '',
      isGroup: Boolean(row.is_group),
      members: Array.isArray(row.members) ? row.members : [],
      admin: row.admin || '',
      archived: Boolean(row.archived),
      muted: Boolean(row.muted),
      blocked: Boolean(row.blocked),
      pinned: pinned,
      isChannel: Boolean(row.is_channel || row._isChannelConv),
      channelOwner: Boolean(row._channelOwner),
      channelPublic: row._channelPublic !== false,
      subscribers: Number(row._subscribers || (Array.isArray(row.members) ? row.members.length : 0)),
      lastSeen: row._lastSeen || 0,
      lastSeenVisibility: row._lastSeenVisibility || 'all',
      customStatus: row._customStatus || '',
      birthday: row._birthday || ''
    };
  }

  function mapMessage(row) {
    // Владелец сообщения определяется только по sender_id: колонка who
    // записывается относительно отправителя и в общем чате не годится.
    const mine = row.sender_id === uid();
    const poll = row.poll && typeof row.poll === 'object' ? row.poll : null;
    const msg = {
      id: row.id,
      who: mine ? 'me' : 'them',
      author: row.author || '',
      text: row.body || '',
      time: timeFromTs(row.created_at),
      type: row.type || 'text',
      media: row.media || undefined,
      filename: row.filename || undefined,
      locationData: row.location_data || undefined,
      replyTo: row.reply_to || undefined,
      forwardedFrom: row.forwarded_from || undefined,
      reactions: row.reactions && typeof row.reactions === 'object' ? row.reactions : {},
      read: Boolean(row.read),
      editedAt: row.edited_at || null,
      duration: row.duration || null,
      createdAt: row.created_at
    };
    if (poll) {
      msg.question = poll.question;
      msg.options = poll.options || [];
      msg.isAnonymous = Boolean(poll.isAnonymous);
      msg.voted = Boolean(poll.voted);
      msg.myVote = poll.myVote == null ? null : poll.myVote;
      // Голос хранится в общем сообщении, поэтому для неанонимных опросов
      // вычисляем выбор текущего пользователя по списку проголосовавших.
      if (!msg.isAnonymous && typeof myProfile !== 'undefined' && myProfile.name) {
        const idx = msg.options.findIndex(o => Array.isArray(o.voters) &&
          o.voters.some(v => v && v.name === myProfile.name));
        msg.voted = idx >= 0;
        msg.myVote = idx >= 0 ? idx : null;
      }
    }
    return msg;
  }

  function messageRow(convId, msg, myName) {
    return {
      id: msg.id,
      conversation_id: convId,
      sender_id: uid(),
      author: myName,
      who: 'me',
      body: msg.text || '',
      type: msg.type || 'text',
      media: msg.media || null,
      filename: msg.filename || null,
      duration: msg.duration || null,
      location_data: msg.locationData || null,
      poll: msg.type === 'poll' ? {
        question: msg.question,
        options: msg.options || [],
        isAnonymous: Boolean(msg.isAnonymous),
        voted: Boolean(msg.voted),
        myVote: msg.myVote == null ? null : msg.myVote
      } : null,
      reply_to: msg.replyTo || null,
      forwarded_from: msg.forwardedFrom || null,
      reactions: msg.reactions || {},
      read: Boolean(msg.read)
    };
  }

  // applyProfile вызывают и с «сырой» строкой из таблицы profiles, и с уже
  // преобразованным объектом из mapProfile()/updateProfile()/signIn()/signUp().
  // Приводим оба варианта к формату строки БД, иначе поля (имя, loginKey,
  // приватность) затирались бы undefined — из-за этого пропадал ник.
  function normalizeProfileRow(row) {
    if (!row || typeof row !== 'object') return null;
    if (Object.prototype.hasOwnProperty.call(row, 'display_name') ||
        Object.prototype.hasOwnProperty.call(row, 'login_key')) {
      return row;
    }
    return {
      id: row.id,
      login_key: row.loginKey !== undefined ? row.loginKey : row.login_key,
      username: row.username,
      display_name: row.name || row.displayName || row.display_name || row.username,
      phone: row.phone,
      avatar: row.avatar,
      role: row.role,
      bio: row.bio,
      status: row.status,
      phone_visibility: row.phoneVisibility,
      avatar_visibility: row.avatarVisibility,
      last_seen_visibility: row.lastSeenVisibility,
      who_can_message: row.whoCanMessage,
      custom_status: row.customStatus,
      birthday: row.birthday,
      last_seen: row.lastSeen ? new Date(row.lastSeen).toISOString() : null,
      last_username_change: row.lastUsernameChange
    };
  }

  function applyProfile(row) {
    currentProfile = normalizeProfileRow(row);
    const p = mapProfile(currentProfile);
    if (!p || typeof myProfile === 'undefined') return p;
    myProfile.id = p.id || myProfile.id;
    if (p.loginKey !== undefined) myProfile.loginKey = p.loginKey;
    if (p.username) myProfile.username = p.username;
    if (p.name) myProfile.name = p.name;
    if (p.phone) myProfile.phone = p.phone;
    if (p.avatar) myProfile.avatar = p.avatar;
    if (p.role) myProfile.role = p.role;
    if (p.bio !== undefined) myProfile.bio = p.bio;
    if (p.status) myProfile.status = p.status;
    if (p.phoneVisibility !== undefined) myProfile.phoneVisibility = p.phoneVisibility;
    if (p.avatarVisibility !== undefined) myProfile.avatarVisibility = p.avatarVisibility;
    if (p.lastSeenVisibility !== undefined) myProfile.lastSeenVisibility = p.lastSeenVisibility;
    if (p.whoCanMessage !== undefined) myProfile.whoCanMessage = p.whoCanMessage;
    if (p.customStatus !== undefined) myProfile.customStatus = p.customStatus;
    if (p.birthday !== undefined) myProfile.birthday = p.birthday;
    myProfile.lastSeen = p.lastSeen || Date.now();
    if (p.lastUsernameChange !== undefined) myProfile.lastUsernameChange = p.lastUsernameChange;
    return p;
  }

  async function ensureProfile(user, extra) {
    if (!client || !user) return null;
    const { data: existing, error } = await client
      .from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (error && error.code !== 'PGRST116') console.warn('profiles select', error);
    if (existing) return existing;
    const meta = Object.assign({}, user.user_metadata || {}, extra || {});
    const row = {
      id: user.id,
      login_key: meta.login_key || user.email || user.id,
      username: meta.username || String(user.email || 'user').split('@')[0],
      display_name: meta.display_name || meta.name || meta.username || 'User',
      phone: meta.phone || null,
      avatar: meta.avatar || null,
      role: meta.role || 'User',
      bio: meta.bio || '',
      status: meta.status || 'online',
      last_username_change: Number(meta.last_username_change || 0)
    };
    const { data, error: upsertError } = await client
      .from('profiles').upsert(row, { onConflict: 'id' }).select().single();
    if (upsertError) {
      // Профиль мог уже создать триггер on_auth_user_created — тогда просто
      // перечитываем строку вместо падения регистрации.
      if (upsertError.code === '23505' || upsertError.status === 409) {
        const { data: again } = await client
          .from('profiles').select('*').eq('id', user.id).maybeSingle();
        if (again) return again;
      }
      throw upsertError;
    }
    return data;
  }

  async function signUp(info) {
    if (!client) return { ok: false, error: 'Supabase не настроен' };
    const loginKey = normalizePhoneKey(info.loginKey);
    const phone = info.phone ? normalizePhoneKey(info.phone) : null;
    const email = loginKeyToEmail(loginKey);
    let data, error;
    try {
      ({ data, error } = await client.auth.signUp({
        email,
        password: info.password,
        options: {
          data: {
            login_key: loginKey,
            username: info.username,
            display_name: info.displayName || info.name || info.username,
            phone: phone || null,
            avatar: info.avatar || null,
            role: info.role || 'User',
            bio: info.bio || '',
            status: info.status || 'online',
            last_username_change: Number(info.lastUsernameChange || Date.now())
          }
        }
      }));
    } catch (e) {
      return { ok: false, error: translateError(e && e.message ? e.message : String(e)) };
    }
    if (error) return { ok: false, error: translateError(error.message) };
    if (!data.session) {
      // При включённом autoconfirm Supabase для уже занятого логина возвращает
      // пользователя без identities и без сессии. Не путаем это с подтверждением email.
      const identities = data.user && Array.isArray(data.user.identities) ? data.user.identities : [];
      if (data.user && identities.length === 0) {
        return {
          ok: false,
          error: 'Аккаунт с таким логином уже существует. Войдите в него или восстановите пароль.'
        };
      }
      return {
        ok: false,
        error: 'Supabase требует подтверждение email. Отключите Confirm email в Authentication → Providers → Email и попробуйте снова.'
      };
    }
    authSession = data.session;
    if (client.realtime && client.realtime.setAuth) client.realtime.setAuth(authSession.access_token);
    const extraMeta = {
      login_key: loginKey,
      username: info.username,
      display_name: info.displayName || info.name || info.username,
      phone: phone,
      avatar: info.avatar,
      role: info.role,
      bio: info.bio,
      status: info.status,
      last_username_change: info.lastUsernameChange || Date.now()
    };
    let profile = null;
    try {
      profile = await ensureProfile(data.user, extraMeta);
    } catch (e) {
      // Аккаунт уже создан и сессия есть — не показываем ошибку регистрации
      // из-за сбоя загрузки профиля, входим с данными из метаданных.
      console.warn('ensureProfile after signUp', e);
      profile = {
        id: data.user.id,
        login_key: extraMeta.login_key,
        username: extraMeta.username,
        display_name: extraMeta.display_name,
        phone: extraMeta.phone || null,
        avatar: extraMeta.avatar || null,
        role: extraMeta.role || 'User',
        bio: extraMeta.bio || '',
        status: extraMeta.status || 'online',
        last_username_change: Number(extraMeta.last_username_change || Date.now())
      };
    }
    applyProfile(profile);
    try {
      await loadAppData();
    } catch (e) {
      console.warn('loadAppData after signUp', e);
    }
    try { subscribe(); } catch (e) { console.warn('subscribe', e); }
    try { subscribeTyping(); } catch (e) { console.warn('subscribeTyping', e); }
    return { ok: true, profile: mapProfile(profile) };
  }

  async function signIn(loginKey, password) {
    if (!client) return { ok: false, error: 'Supabase не настроен' };
    let email = loginKeyToEmail(loginKey);
    let resolvedKey = null;

    // Аккаунт мог быть создан по телефону или через GitHub, а вход выполняется
    // по username. Сначала находим сохранённый login_key, чтобы не делать
    // заведомо неудачную попытку входа.
    try {
      const { data: resolved } = await client.rpc('resolve_login_key', { login: loginKey });
      const normLogin = normalizePhoneKey(loginKey);
      if (resolved) {
        resolvedKey = resolved;
        email = loginKeyToEmail(resolved);
      } else if (normLogin && normLogin !== loginKey) {
        // Номер мог быть сохранён в старом формате — пробуем нормализованный вариант.
        const { data: resolved2 } = await client.rpc('resolve_login_key', { login: normLogin });
        if (resolved2) {
          resolvedKey = resolved2;
          email = loginKeyToEmail(resolved2);
        }
      }
    } catch (e) {
      console.warn('resolve_login_key', e);
    }

    let data, error;
    try {
      ({ data, error } = await client.auth.signInWithPassword({ email, password }));
    } catch (e) {
      return { ok: false, error: translateError(e && e.message ? e.message : String(e)) };
    }

    // На случай, если RPC недоступен — пробуем исходный вариант.
    if (error && resolvedKey && /invalid login credentials/i.test(error.message || '')) {
      const rawEmail = loginKeyToEmail(loginKey);
      if (rawEmail !== email) {
        ({ data, error } = await client.auth.signInWithPassword({ email: rawEmail, password }));
      }
    }
    if (error) return { ok: false, error: translateError(error.message) };
    authSession = data.session;
    if (client.realtime && client.realtime.setAuth) client.realtime.setAuth(authSession.access_token);
    let profile = null;
    try {
      profile = await ensureProfile(data.user);
    } catch (e) {
      console.warn('ensureProfile after signIn', e);
      const meta = Object.assign({}, data.user.user_metadata || {});
      profile = {
        id: data.user.id,
        login_key: meta.login_key || data.user.email || data.user.id,
        username: meta.username || 'user',
        display_name: meta.display_name || meta.name || meta.username || 'User',
        phone: meta.phone || null,
        avatar: meta.avatar || null,
        role: meta.role || 'User',
        bio: meta.bio || '',
        status: meta.status || 'online',
        last_username_change: Number(meta.last_username_change || 0)
      };
    }
    applyProfile(profile);
    try {
      await loadAppData();
    } catch (e) {
      console.warn('loadAppData after signIn', e);
    }
    // Подписка на Realtime сразу после входа по паролю (а не только после
    // восстановления сессии), иначе новые сообщения и профили не приходят.
    try { subscribe(); } catch (e) { console.warn('subscribe', e); }
    try { subscribeTyping(); } catch (e) { console.warn('subscribeTyping', e); }
    return { ok: true, profile: mapProfile(profile) };
  }

  async function afterLogin() {
    if (!client) return null;
    const { data } = await client.auth.getSession();
    authSession = data && data.session ? data.session : null;
    if (!authSession) return null;
    if (client.realtime && client.realtime.setAuth) client.realtime.setAuth(authSession.access_token);
    let row = null;
    try {
      row = await ensureProfile(authSession.user);
    } catch (e) {
      console.warn('ensureProfile after login', e);
      row = currentProfile || null;
    }
    if (!row) {
      // Сессия есть, а профиль не загрузился — собираем минимальный из
      // метаданных пользователя, чтобы вход/регистрация не зависали.
      const meta = Object.assign({}, authSession.user.user_metadata || {});
      row = {
        id: authSession.user.id,
        login_key: meta.login_key || authSession.user.email || authSession.user.id,
        username: meta.username || 'user',
        display_name: meta.display_name || meta.name || meta.username || 'User',
        phone: meta.phone || null,
        avatar: meta.avatar || null,
        role: meta.role || 'User',
        bio: meta.bio || '',
        status: meta.status || 'online',
        last_username_change: Number(meta.last_username_change || 0)
      };
    }
    // Синхронизируем профиль ДО загрузки данных: от myProfile.name зависит
    // разметка опросов и реакций.
    applyProfile(row);
    try { await loadAppData(); } catch (e) { console.warn('loadAppData after login', e); }
    try { subscribe(); } catch (e) { console.warn('subscribe', e); }
    try { subscribeTyping(); } catch (e) { console.warn('subscribeTyping', e); }
    return mapProfile(row);
  }

  async function restoreSession() {
    if (!client) return null;
    try {
      const { data } = await client.auth.getSession();
      authSession = data && data.session ? data.session : null;
      if (!authSession) return null;
      const p = await afterLogin();
      return p;
    } catch (e) {
      console.warn('restoreSession', e);
      return null;
    }
  }

  async function signOut() {
    if (subscribeRetryTimer) { clearTimeout(subscribeRetryTimer); subscribeRetryTimer = null; }
    if (channel && client) { const oldCh = channel; channel = null; try { client.removeChannel(oldCh); } catch (e) { } }
    if (typingChannel && client) { const oldTyping = typingChannel; typingChannel = null; try { client.removeChannel(oldTyping); } catch (e) { } }
    lastTypingAt = 0;
    authSession = null;
    currentProfile = null;
    if (client) await client.auth.signOut().catch(() => { });
  }

  async function signOutOtherSessions() {
    if (!client) return { ok: false, error: 'Supabase не подключён' };
    const { error } = await client.auth.signOut({ scope: 'others' });
    if (error) return { ok: false, error: translateError(error.message) };
    return { ok: true };
  }

  async function updateProfile(patch) {
    if (!isReady()) return { ok: false, error: 'Supabase не подключён' };
    const row = {};
    if (patch.name !== undefined) row.display_name = patch.name;
    if (patch.username !== undefined) row.username = patch.username;
    if (patch.phone !== undefined) row.phone = patch.phone;
    if (patch.avatar !== undefined) row.avatar = patch.avatar;
    if (patch.role !== undefined) row.role = patch.role;
    if (patch.bio !== undefined) row.bio = patch.bio;
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.phoneVisibility !== undefined) row.phone_visibility = patch.phoneVisibility;
    if (patch.avatarVisibility !== undefined) row.avatar_visibility = patch.avatarVisibility;
    if (patch.lastSeenVisibility !== undefined) row.last_seen_visibility = patch.lastSeenVisibility;
    if (patch.whoCanMessage !== undefined) row.who_can_message = patch.whoCanMessage;
    if (patch.customStatus !== undefined) row.custom_status = patch.customStatus || '';
    if (patch.birthday !== undefined) row.birthday = patch.birthday || null;
    if (patch.lastUsernameChange !== undefined) row.last_username_change = patch.lastUsernameChange;
    const { data, error } = await client.from('profiles').update(row).eq('id', uid()).select().single();
    if (error) return { ok: false, error: translateError(error.message) };
    currentProfile = data;
    return { ok: true, profile: mapProfile(data) };
  }

  // Heartbeat реального присутствия: обновляет last_seen текущего пользователя.
  async function sendHeartbeat() {
    if (!isReady()) return;
    try {
      await client.from('profiles').update({ last_seen: new Date().toISOString() }).eq('id', uid());
    } catch (e) { }
  }

  async function findProfile(query) {
    if (!isReady()) return null;
    let q = String(query || '').trim();
    if (q.startsWith('@')) q = q.slice(1);
    if (!q) return null;
    const { data: byUsername } = await client.from('profiles').select('*').eq('username', q).maybeSingle();
    if (byUsername) return mapProfile(byUsername);
    const { data: byPhone } = await client.from('profiles').select('*').eq('phone', q).maybeSingle();
    if (byPhone) return mapProfile(byPhone);
    return null;
  }

  async function loadAppData() {
    if (!isReady()) return;
    const me = uid();
    const botContact = (typeof contacts !== 'undefined') ? contacts.find(c => c.id === botId) : null;
    const botThread = (typeof threads !== 'undefined') ? threads[botId] : null;
    const savedContact = (typeof contacts !== 'undefined') ? contacts.find(c => c.id === 'saved_messages') : null;
    const savedThread = (typeof threads !== 'undefined') ? threads['saved_messages'] : null;

    const { data: contactRows, error: contactsError } = await client
      .from('contacts').select('*').eq('owner_id', me).order('created_at', { ascending: true });
    if (contactsError) throw contactsError;

    const { data: memberships, error: memberError } = await client
      .from('conversation_members').select('conversation_id').eq('user_id', me);
    if (memberError) throw memberError;

    const convIds = (memberships || []).map(m => m.conversation_id);
    let conversations = [];
    let allMembers = [];
    let profilesById = {};
    if (convIds.length) {
      const { data: convRows } = await client.from('conversations').select('*').in('id', convIds);
      conversations = convRows || [];
      const { data: memberRows } = await client
        .from('conversation_members').select('conversation_id,user_id').in('conversation_id', convIds);
      allMembers = memberRows || [];
      const profileIds = Array.from(new Set(allMembers.map(m => m.user_id)));
      if (profileIds.length) {
        const { data: profileRows } = await client.from('profiles').select('*').in('id', profileIds);
        (profileRows || []).forEach(p => { profilesById[p.id] = p; });
      }
    }

    let rows = contactRows || [];
    const byConversation = {};
    rows.forEach(r => { if (r.conversation_id) byConversation[r.conversation_id] = r; });

    // Данные каналов и участников: канал — это группа с флагом is_channel,
    // публиковать в него могут только владелец/администраторы.
    const convById = {};
    conversations.forEach(conv => { convById[conv.id] = conv; });
    const membersByConv = {};
    allMembers.forEach(m => {
      if (!membersByConv[m.conversation_id]) membersByConv[m.conversation_id] = [];
      membersByConv[m.conversation_id].push(m);
    });
    const enrichChannelRow = r => {
      const conv = r && r.conversation_id ? convById[r.conversation_id] : null;
      if (!conv || !conv.is_channel) return;
      const mem = membersByConv[conv.id] || [];
      const ownerProfile = conv.admin_id ? profilesById[conv.admin_id] : null;
      r.is_group = true;
      r.is_channel = true;
      r._isChannelConv = true;
      r._channelOwner = conv.admin_id === me;
      r._channelPublic = conv.is_public !== false;
      r._subscribers = mem.length;
      r.name = conv.title || r.name || 'Канал';
      r.avatar = conv.avatar || r.avatar || (typeof defaultGroupAvatar !== 'undefined' ? defaultGroupAvatar : null);
      r.username = conv.channel_username || '';
      r.bio = conv.channel_description || '';
      r.phone = 'Channel';
      r.role = 'Channel';
      r.status = 'online';
      r.admin = ownerProfile ? (ownerProfile.display_name || ownerProfile.username || '') : (r.admin || '');
      // Список подписчиков всегда берём из conversation_members: он меняется
      // при вступлении/выходе из канала, а снимок в contacts устаревает.
      r.members = mem.map(m => (profilesById[m.user_id] || {}).display_name || (profilesById[m.user_id] || {}).username || 'User');
    };

    // Скрытые «удалить у меня» сообщения (таблица message_deletions).
    const hiddenSet = new Set();
    try {
      const { data: delRows } = await client.from('message_deletions').select('message_id').eq('user_id', me);
      (delRows || []).forEach(d => { if (d.message_id) hiddenSet.add(d.message_id); });
    } catch (e) { }
    if (typeof hiddenMessages !== 'undefined') {
      hiddenMessages.clear();
      hiddenSet.forEach(id => hiddenMessages.add(id));
    }

    // Восстанавливаем peer_id для личных диалогов, если в старой записи
    // контакта он оказался пустым: без него не работают звонки и live-синхронизация.
    const peerByConv = {};
    allMembers.forEach(m => {
      if (m.user_id !== me && !peerByConv[m.conversation_id]) peerByConv[m.conversation_id] = m.user_id;
    });
    const peerFixes = [];
    rows.forEach(r => {
      if (r.is_group || !r.conversation_id) return;
      const resolvedPeer = peerByConv[r.conversation_id];
      if (resolvedPeer && r.peer_id !== resolvedPeer) {
        r.peer_id = resolvedPeer;
        peerFixes.push({ id: r.id, peer_id: resolvedPeer });
      }
    });
    if (peerFixes.length) {
      peerFixes.forEach(fix => {
        client.from('contacts').update({ peer_id: fix.peer_id }).eq('id', fix.id)
          .then(() => { }).catch(() => { });
      });
    }

    // Для каждого диалога, в котором мы состоим, но которого ещё нет в адресной
    // книге (например, собеседник написал первым), создаём контакт.
    const missing = [];
    conversations.forEach(conv => {
      if (byConversation[conv.id]) return;
      const members = allMembers.filter(m => m.conversation_id === conv.id);
      const peerMember = members.find(m => m.user_id !== me);
      const peer = peerMember ? profilesById[peerMember.user_id] : null;
      const admin = conv.admin_id ? profilesById[conv.admin_id] : null;
      if (conv.is_group) {
        const isCh = Boolean(conv.is_channel);
        missing.push({
          id: newId(),
          owner_id: me,
          conversation_id: conv.id,
          peer_id: null,
          name: conv.title || (isCh ? 'Канал' : 'Группа'),
          phone: isCh ? 'Channel' : 'Group Chat',
          username: isCh ? (conv.channel_username || '') : '',
          avatar: conv.avatar || (typeof defaultGroupAvatar !== 'undefined' ? defaultGroupAvatar : null),
          status: 'online',
          role: isCh ? 'Channel' : 'Group Chat',
          bio: isCh ? (conv.channel_description || '') : '',
          is_group: true,
          is_channel: isCh,
          members: members.map(m => (profilesById[m.user_id] || {}).display_name || 'User'),
          admin: admin ? (admin.display_name || admin.username || '') : '',
          archived: false, muted: false, blocked: false
        });
      } else if (peer) {
        missing.push({
          id: newId(),
          owner_id: me,
          conversation_id: conv.id,
          peer_id: peer.id,
          name: peer.display_name || peer.username || 'User',
          phone: peer.phone_visibility === 'nobody' ? '' : (peer.phone || ''),
          username: peer.username || '',
          avatar: peer.avatar_visibility === 'nobody'
            ? (typeof defaultAvatarUrl !== 'undefined' ? defaultAvatarUrl : null)
            : (peer.avatar || (typeof defaultAvatarUrl !== 'undefined' ? defaultAvatarUrl : null)),
          status: peer.status || 'online',
          role: peer.role || 'User',
          bio: peer.bio || '',
          is_group: false,
          members: [],
          admin: '',
          archived: false, muted: false, blocked: false
        });
      }
    });
    if (missing.length) {
      const { data: inserted, error } = await client.from('contacts').insert(missing).select();
      if (error) {
        // Параллельные realtime-события могут одновременно создать один и тот
        // же контакт. При конфликте перечитываем адресную книгу, иначе контакт
        // потеряется до следующей перезагрузки/события.
        if (error.code === '23505' || error.status === 409) {
          const { data: refreshed } = await client
            .from('contacts').select('*').eq('owner_id', me).order('created_at', { ascending: true });
          if (refreshed) rows = refreshed;
        } else {
          console.warn('contacts auto-create', error);
        }
      } else {
        rows = rows.concat(inserted || []);
      }
    }

    const { data: messageRows } = await client
      .from('messages').select('*').in('conversation_id', convIds.length ? convIds : ['00000000-0000-0000-0000-000000000000'])
      .order('created_at', { ascending: true });

    // В таблице contacts хранится снимок профиля на момент добавления.
    // Подставляем актуальные имя/аватар/статус из profiles, иначе смена
    // аватара собеседником не видна до повторного добавления в контакты.
    rows.forEach(r => {
      enrichChannelRow(r);
      if (r.is_group || !r.peer_id) return;
      const p = profilesById[r.peer_id];
      if (!p) return;
      r.name = p.display_name || p.username || r.name;
      r.phone = p.phone_visibility === 'nobody' ? '' : (p.phone || '');
      r.username = p.username || '';
      r.avatar = p.avatar_visibility === 'nobody'
        ? (typeof defaultAvatarUrl !== 'undefined' ? defaultAvatarUrl : r.avatar)
        : (p.avatar || (typeof defaultAvatarUrl !== 'undefined' ? defaultAvatarUrl : r.avatar));
      r.status = p.status || r.status || 'online';
      r.bio = p.bio || '';
      // Реальное присутствие: время последней активности и кто его видит.
      r._lastSeen = p.last_seen ? new Date(p.last_seen).getTime() : 0;
      r._lastSeenVisibility = p.last_seen_visibility || 'all';
      r._customStatus = p.custom_status || '';
      r._birthday = p.birthday || '';
    });

    const newContacts = rows.map(mapContact);
    const newThreads = {};
    newContacts.forEach(c => { newThreads[c.id] = []; });
    const convIdByContactId = {};
    newContacts.forEach(c => { if (c.conversationId) convIdByContactId[c.conversationId] = c.id; });
    (messageRows || []).forEach(row => {
      if (hiddenSet.has(row.id)) return;
      const cid = convIdByContactId[row.conversation_id];
      if (cid) newThreads[cid].push(mapMessage(row));
    });

    if (savedContact) {
      if (!newContacts.find(c => c.id === 'saved_messages')) newContacts.unshift(savedContact);
      newThreads['saved_messages'] = savedThread || [];
    }
    if (botContact) {
      if (!newContacts.find(c => c.id === botId)) newContacts.unshift(botContact);
      newThreads[botId] = botThread || [];
    }

    if (typeof contacts !== 'undefined') {
      contacts.length = 0;
      newContacts.forEach(c => contacts.push(c));
    }
    if (typeof threads !== 'undefined') {
      Object.keys(threads).forEach(k => delete threads[k]);
      Object.keys(newThreads).forEach(k => { threads[k] = newThreads[k]; });
    }

    if (typeof mutedContacts !== 'undefined') {
      mutedContacts.clear();
      newContacts.forEach(c => { if (c.muted) mutedContacts.add(c.id); });
    }
    if (typeof blockedContacts !== 'undefined') {
      blockedContacts.clear();
      newContacts.forEach(c => { if (c.blocked) blockedContacts.add(c.id); });
    }
    if (typeof archivedContacts !== 'undefined') {
      archivedContacts.clear();
      newContacts.forEach(c => { if (c.archived) archivedContacts.add(c.id); });
    }
    if (typeof pinnedMessages !== 'undefined') {
      Object.keys(pinnedMessages).forEach(k => delete pinnedMessages[k]);
      newContacts.forEach(c => { if (c.pinned) pinnedMessages[c.id] = c.pinned; });
    }

    await loadStories();
    if (typeof renderContacts === 'function') renderContacts();
    if (typeof renderChat === 'function') renderChat();
    if (typeof renderStories === 'function') renderStories();
  }

  async function loadStories() {
    if (!isReady() || typeof stories === 'undefined') return;
    const { data } = await client.from('stories').select('*')
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });
    const rows = data || [];
    const authorIds = Array.from(new Set(rows.map(s => s.user_id).filter(Boolean)));
    const byId = {};
    if (authorIds.length) {
      const { data: profileRows } = await client
        .from('profiles').select('id,display_name,username,avatar').in('id', authorIds);
      (profileRows || []).forEach(p => { byId[p.id] = p; });
    }
    stories.length = 0;
    rows.forEach(s => {
      const p = byId[s.user_id] || null;
      stories.push({
        id: s.id,
        mine: s.user_id === myProfile.id,
        username: (p && p.username) || s.username || s.author,
        author: (p && p.display_name) || s.author,
        avatar: (p && p.avatar) || s.avatar,
        content: s.content || '',
        image: s.image || null,
        timestamp: new Date(s.created_at).getTime()
      });
    });
  }

  // Обновление чужого профиля (аватар, имя, статус) в реальном времени.
  function applyPeerProfile(p) {
    if (!p || !p.id || typeof contacts === 'undefined') return;
    let changed = false;
    let profileChanged = false;
    let storiesChanged = false;
    let presenceChanged = false;
    contacts.forEach(c => {
      if (c.isGroup || c.peerId !== p.id) return;
      const assign = (key, val, isProfileField) => {
        if (val === undefined || c[key] === val) return;
        c[key] = val; changed = true;
        if (isProfileField !== false) profileChanged = true;
      };
      if (p.display_name && c.name !== p.display_name) { c.name = p.display_name; changed = true; profileChanged = true; storiesChanged = true; }
      assign('username', p.username || '');
      if (p.phone !== undefined) assign('phone', p.phone_visibility === 'nobody' ? '' : (p.phone || ''));
      if (p.avatar_visibility !== 'nobody' && p.avatar) {
        if (c.avatar !== p.avatar) { c.avatar = p.avatar; changed = true; profileChanged = true; storiesChanged = true; }
      } else {
        // Аватар скрыт приватностью или удалён — показываем стандартный.
        const def = typeof defaultAvatarUrl !== 'undefined' ? defaultAvatarUrl : c.avatar;
        if (c.avatar !== def) { c.avatar = def; changed = true; profileChanged = true; storiesChanged = true; }
      }
      if (p.status) assign('status', p.status);
      if (p.bio !== undefined) assign('bio', p.bio || '');
      // last_seen меняется при каждом heartbeat — обновляем поле, но не
      // перерисовываем весь список, если изменилось только время.
      if (p.last_seen !== undefined) {
        const ls = p.last_seen ? new Date(p.last_seen).getTime() : 0;
        if (c.lastSeen !== ls) { c.lastSeen = ls; changed = true; presenceChanged = true; }
      }
      if (p.last_seen_visibility !== undefined) assign('lastSeenVisibility', p.last_seen_visibility || 'all');
      if (p.custom_status !== undefined) assign('customStatus', p.custom_status || '');
      if (p.birthday !== undefined) assign('birthday', p.birthday || '');
    });
    if (!changed) return;
    // Открытый чат с этим пользователем: обновляем шапку (имя, аватар, статус).
    // Если изменился только heartbeat — точечно обновляем статус, не трогая сообщения.
    const cc = typeof activeId !== 'undefined' ? contacts.find(x => x.id === activeId) : null;
    const activeIsPeer = !!(cc && cc.peerId === p.id && !cc.isGroup && !cc.isSaved);
    if (activeIsPeer && profileChanged && typeof renderChat === 'function') {
      renderChat();
    } else if (activeIsPeer && presenceChanged && typeof updateChatHeaderPresence === 'function') {
      updateChatHeaderPresence();
    }
    if (typeof renderContacts === 'function') renderContacts();
    if (storiesChanged) {
      loadStories().then(() => {
        if (typeof renderStories === 'function') renderStories();
      }).catch(() => { });
    }
  }

  async function addContact(phoneOrUsername) {
    if (!isReady()) return { ok: false, error: 'Supabase не подключён' };
    const found = await findProfile(phoneOrUsername);
    if (!found) return { ok: false, error: 'Пользователь не найден' };
    if (found.id === uid()) return { ok: false, error: 'Это ваш собственный аккаунт' };

    const already = contacts.find(c => c.peerId === found.id && !c.isGroup);
    if (already) return { ok: true, contact: already, existing: true };

    const { data: convId, error: rpcError } = await client
      .rpc('get_or_create_direct_conversation', { peer: found.id });
    if (rpcError) return { ok: false, error: translateError(rpcError.message) };

    const contact = {
      id: newId(),
      conversationId: convId,
      peerId: found.id,
      name: found.name,
      phone: found.phoneVisibility === 'nobody' ? '' : (found.phone || phoneOrUsername),
      username: found.username || '',
      avatar: found.avatarVisibility === 'nobody' ? defaultAvatarUrl : (found.avatar || defaultAvatarUrl),
      status: found.status || 'online',
      role: found.role || 'User',
      bio: found.bio || '',
      isGroup: false,
      members: [],
      admin: '',
      lastSeen: found.lastSeen || 0,
      lastSeenVisibility: found.lastSeenVisibility || 'all',
      customStatus: found.customStatus || '',
      birthday: found.birthday || ''
    };
    const row = {
      id: contact.id,
      owner_id: uid(),
      conversation_id: convId,
      peer_id: found.id,
      name: contact.name,
      phone: contact.phone,
      username: contact.username,
      avatar: contact.avatar,
      status: contact.status,
      role: contact.role,
      bio: contact.bio,
      is_group: false,
      members: [],
      admin: null
    };
    const { error } = await client.from('contacts').insert(row);
    if (error) {
      // Контакт уже мог быть создан автоматически (например, собеседник
      // добавил нас первым, и realtime-событие успело создать запись).
      if (error.code === '23505' || error.status === 409) {
        try { await loadAppData(); } catch (e) { console.warn('loadAppData after duplicate contact', e); }
        const existing = contacts.find(c => c.peerId === found.id && !c.isGroup);
        if (existing) return { ok: true, contact: existing, existing: true };
      }
      return { ok: false, error: translateError(error.message) };
    }
    return { ok: true, contact };
  }

  async function createGroup(name, memberIds, memberNames) {
    if (!isReady()) return { ok: false, error: 'Supabase не подключён' };
    const ids = Array.from(new Set((memberIds || []).filter(Boolean)));
    const { data: convId, error } = await client.rpc('create_group_conversation', {
      title: name,
      member_ids: ids
    });
    if (error) return { ok: false, error: translateError(error.message) };
    const members = (memberNames || []).slice();
    if (typeof myProfile !== 'undefined' && !members.includes(myProfile.name)) members.push(myProfile.name);
    const contact = {
      id: newId(),
      conversationId: convId,
      peerId: null,
      name,
      phone: 'Group Chat',
      username: '',
      avatar: defaultGroupAvatar,
      status: 'online',
      role: 'Group Chat',
      bio: '',
      isGroup: true,
      members,
      admin: myProfile.name
    };
    const row = {
      id: contact.id,
      owner_id: uid(),
      conversation_id: convId,
      peer_id: null,
      name,
      phone: 'Group Chat',
      username: '',
      avatar: contact.avatar,
      status: 'online',
      role: 'Group Chat',
      bio: '',
      is_group: true,
      members,
      admin: myProfile.name,
      archived: false, muted: false, blocked: false
    };
    const { error: insertError } = await client.from('contacts').insert(row);
    if (insertError) return { ok: false, error: translateError(insertError.message) };
    return { ok: true, contact };
  }

  async function updateContact(contact) {
    if (!isReady() || !contact) return;
    const row = {
      name: contact.name,
      phone: contact.phone || '',
      username: contact.username || '',
      avatar: contact.avatar || null,
      status: contact.status || 'online',
      role: contact.role || 'User',
      bio: contact.bio || '',
      is_group: Boolean(contact.isGroup),
      members: contact.members || [],
      admin: contact.admin || null,
      archived: Boolean(contact.archived),
      muted: Boolean(contact.muted),
      blocked: Boolean(contact.blocked),
      is_channel: Boolean(contact.isChannel),
      pinned_message_id: contact.pinned || null
    };
    const { error } = await client.from('contacts').update(row).eq('id', contact.id).eq('owner_id', uid());
    if (error) { console.warn('updateContact', error); return { ok: false, error: translateError(error.message) }; }
    return { ok: true };
  }

  async function deleteContact(contactId) {
    if (!isReady()) return;
    const { error } = await client.from('contacts').delete().eq('id', contactId).eq('owner_id', uid());
    if (error) console.warn('deleteContact', error);
  }

  // ---------- Каналы (как в Telegram) ----------
  async function createChannel(title, username, description, isPublic, avatar) {
    if (!isReady()) return { ok: false, error: 'Supabase не подключён' };
    const { data: convId, error } = await client.rpc('create_channel', {
      p_title: title,
      p_username: username || '',
      p_description: description || '',
      p_is_public: isPublic !== false,
      p_avatar: avatar || null
    });
    if (error) return { ok: false, error: translateError(error.message) };
    const safeUser = String(username || '').replace(/^@+/, '').toLowerCase();
    const contact = {
      id: newId(),
      conversationId: convId,
      peerId: null,
      name: title,
      phone: 'Channel',
      username: safeUser,
      avatar: avatar || defaultGroupAvatar,
      status: 'online',
      role: 'Channel',
      bio: description || '',
      isGroup: true,
      isChannel: true,
      channelOwner: true,
      channelPublic: isPublic !== false,
      subscribers: 1,
      members: [myProfile.name],
      admin: myProfile.name
    };
    const row = {
      id: contact.id,
      owner_id: uid(),
      conversation_id: convId,
      peer_id: null,
      name: contact.name,
      phone: contact.phone,
      username: contact.username,
      avatar: contact.avatar,
      status: contact.status,
      role: contact.role,
      bio: contact.bio,
      is_group: true,
      is_channel: true,
      members: contact.members,
      admin: myProfile.name,
      archived: false, muted: false, blocked: false
    };
    const { error: insertError } = await client.from('contacts').insert(row);
    if (insertError) return { ok: false, error: translateError(insertError.message) };
    return { ok: true, contact, conversationId: convId };
  }

  async function updateChannel(convId, title, description, isPublic) {
    if (!isReady()) return { ok: false, error: 'Supabase не подключён' };
    const { error } = await client.rpc('update_channel', {
      p_id: convId, p_title: title, p_description: description || '', p_is_public: isPublic !== false
    });
    if (error) return { ok: false, error: translateError(error.message) };
    return { ok: true };
  }

  async function deleteChannel(convId) {
    if (!isReady()) return { ok: false, error: 'Supabase не подключён' };
    const { error } = await client.rpc('delete_channel', { p_id: convId });
    if (error) return { ok: false, error: translateError(error.message) };
    return { ok: true };
  }

  async function searchChannels(query) {
    if (!isReady()) return { ok: false, error: 'Supabase не подключён', channels: [] };
    const { data, error } = await client.rpc('search_public_channels', { p_query: query || '' });
    if (error) return { ok: false, error: translateError(error.message), channels: [] };
    return { ok: true, channels: data || [] };
  }

  async function joinChannel(convId) {
    if (!isReady()) return { ok: false, error: 'Supabase не подключён' };
    const { error } = await client.rpc('join_channel', { p_id: convId });
    if (error) return { ok: false, error: translateError(error.message) };
    return { ok: true };
  }

  async function leaveChannel(convId) {
    if (!isReady()) return { ok: false, error: 'Supabase не подключён' };
    const { error } = await client.rpc('leave_channel', { p_id: convId });
    if (error) return { ok: false, error: translateError(error.message) };
    return { ok: true };
  }

  // ---------- «Удалить у себя» и «Очистить историю» ----------
  async function hideMessageForMe(messageId) {
    if (!isReady() || !messageId) return { ok: false };
    const { error } = await client.rpc('hide_message_for_me', { p_message: messageId });
    if (error) { console.warn('hideMessageForMe', error); return { ok: false, error: translateError(error.message) }; }
    return { ok: true };
  }

  async function hideConversationMessages(convId) {
    if (!isReady() || !convId) return { ok: false };
    const { error } = await client.rpc('hide_conversation_messages', { p_conversation: convId });
    if (error) { console.warn('hideConversationMessages', error); return { ok: false, error: translateError(error.message) }; }
    return { ok: true };
  }

  function enqueueMessage(contactId, msgObj) {
    if (typeof threads === 'undefined') return;
    if (typeof blockedContacts !== 'undefined' && blockedContacts.has(contactId)) {
      showToast('Вы заблокировали этого пользователя. Разблокируйте его в профиле, чтобы писать.');
      return;
    }
    const guardContact = (typeof contacts !== 'undefined') ? contacts.find(c => c.id === contactId) : null;
    if (guardContact && guardContact.isChannel && !guardContact.channelOwner) {
      showToast('Публиковать сообщения могут только администраторы канала.');
      return;
    }
    if (!threads[contactId]) threads[contactId] = [];
    threads[contactId].push(msgObj);
    if (typeof lastSentMsgId !== 'undefined') lastSentMsgId = msgObj.id;
    if (typeof renderChat === 'function') renderChat();
    // Своё сообщение всегда показываем сразу, даже если история прокручена вверх.
    if (typeof messagesEl !== 'undefined' && messagesEl) messagesEl.scrollTop = messagesEl.scrollHeight;
    if (contactId === 'saved_messages') {
      if (typeof persistSavedMessages === 'function') persistSavedMessages();
      return;
    }
    if (contactId === botId) {
      if (typeof triggerBotResponse === 'function') triggerBotResponse();
      return;
    }
    if (!isReady()) return;
    const contact = contacts.find(c => c.id === contactId);
    if (!contact || !contact.conversationId) return;
    const row = messageRow(contact.conversationId, msgObj, myProfile.name);
    client.from('messages').insert(row).then(({ error }) => {
      if (!error) return;
      console.error('sendMessage', error);
      // Сервер мог отклонить вставку (например, собеседник заблокировал нас).
      // Убираем «оптимистичное» сообщение, чтобы оно не висело как отправленное.
      const list = threads[contactId] || [];
      const idx = list.findIndex(m => m.id === msgObj.id);
      if (idx >= 0) list.splice(idx, 1);
      if (activeId === contactId && typeof renderChat === 'function') renderChat();
      if (error.code === '42501' || /row-level security/i.test(error.message || '')) {
        showToast('Сообщение не отправлено: пользователь ограничил переписку (возможно, вы заблокированы).');
      } else {
        showToast('Сообщение не отправлено: ' + translateError(error.message));
      }
    });
  }

  async function persistMessage(contactId, msgObj) {
    if (contactId === 'saved_messages') {
      if (typeof persistSavedMessages === 'function') persistSavedMessages();
      return;
    }
    if (!isReady() || !msgObj || !msgObj.id) return;
    const row = {};
    if (msgObj.type === 'poll') {
      row.poll = {
        question: msgObj.question,
        options: msgObj.options || [],
        isAnonymous: Boolean(msgObj.isAnonymous),
        voted: Boolean(msgObj.voted),
        myVote: msgObj.myVote == null ? null : msgObj.myVote
      };
    }
    if (msgObj.reactions) row.reactions = msgObj.reactions;
    if (msgObj.read !== undefined) row.read = Boolean(msgObj.read);
    if (!Object.keys(row).length) return;
    const { error } = await client.from('messages').update(row).eq('id', msgObj.id);
    if (error) console.warn('persistMessage', error);
  }

  async function editMessage(id, text) {
    if (!isReady() || !id) return { ok: false };
    const { data, error } = await client
      .from('messages').update({ body: text, edited_at: new Date().toISOString() })
      .eq('id', id).select().single();
    if (error) return { ok: false, error: translateError(error.message) };
    return { ok: true, message: mapMessage(data) };
  }

  async function deleteMessage(id) {
    if (!isReady() || !id) return;
    const { error } = await client.from('messages').delete().eq('id', id);
    if (error) console.warn('deleteMessage', error);
  }

  async function markRead(contact) {
    if (!isReady() || !contact || !contact.conversationId) return;
    contact.messagesRead = true;
    // В режиме «Невидимка» не сообщаем собеседнику, что его сообщения
    // прочитаны: не выставляем read=true в базе. Настройка «Отчёты о прочтении»
    // работает так же.
    if (typeof myProfile !== 'undefined' && myProfile && myProfile.status === 'invisible') return;
    if (typeof appSettings !== 'undefined' && appSettings && appSettings.readReceipts === false) return;
    const { error } = await client.from('messages').update({ read: true })
      .eq('conversation_id', contact.conversationId).neq('sender_id', uid());
    if (error) console.warn('markRead', error);
  }

  async function insertStory(story) {
    if (!isReady()) return;
    const { error } = await client.from('stories').insert({
      id: story.id,
      user_id: uid(),
      username: story.username,
      author: story.author,
      avatar: story.avatar,
      content: story.content || '',
      image: story.image || null,
      created_at: new Date(story.timestamp || Date.now()).toISOString(),
      expires_at: new Date((story.timestamp || Date.now()) + 24 * 60 * 60 * 1000).toISOString()
    });
    if (error) console.warn('insertStory', error);
  }

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl).split(',');
    const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'application/octet-stream';
    const bin = atob(parts[1] || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  async function uploadBlob(blob, filename) {
    if (!isReady() || !blob) return null;
    const bucket = cfg.mediaBucket || 'media';
    const safe = String(filename || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = uid() + '/' + newId() + '-' + safe;
    const { error } = await client.storage.from(bucket).upload(path, blob, {
      cacheControl: '3600', upsert: false, contentType: blob.type || 'application/octet-stream'
    });
    if (error) { console.warn('upload', error); return null; }
    const { data } = client.storage.from(bucket).getPublicUrl(path);
    return data ? data.publicUrl : null;
  }

  async function uploadFile(file) {
    return uploadBlob(file, file && file.name);
  }

  async function uploadDataUrl(dataUrl, filename) {
    try { return await uploadBlob(dataUrlToBlob(dataUrl), filename); }
    catch (e) { console.warn('uploadDataUrl', e); return null; }
  }

  function scheduleReload() {
    if (reloadTimer) clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      loadAppData().catch(e => console.warn('reload', e));
    }, 400);
  }

  let subscribeRetryTimer = null;

  function subscribe() {
    if (!client || !isReady()) return;
    // Повторный вызов (например, после signIn → afterLogin) не должен
    // пересоздавать уже работающий канал и терять события.
    if (channel) return;
    const me = uid();
    const ch = client.channel('live-messenger-' + me);
    channel = ch;
    ch
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
        handleIncoming(payload.new, false);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, payload => {
        handleIncoming(payload.new, true);
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, payload => {
        handleDeleted(payload.old && payload.old.id);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contacts', filter: 'owner_id=eq.' + me }, () => {
        scheduleReload();
      })
      // Без фильтра по user_id: так владелец канала/участники группы узнают
      // о новых подписчиках и изменениях состава в реальном времени (RLS
      // всё равно отдаёт только участникам тех же диалогов).
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversation_members' }, () => {
        scheduleReload();
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'conversation_members' }, () => {
        scheduleReload();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations' }, () => {
        scheduleReload();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'message_deletions', filter: 'user_id=eq.' + me }, payload => {
        handleHiddenForMe(payload.new && payload.new.message_id);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stories' }, () => {
        loadStories().then(() => { if (typeof renderStories === 'function') renderStories(); }).catch(() => { });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, payload => {
        applyPeerProfile(payload.new);
      })
      .subscribe(status => {
        if (channel !== ch) return;
        if (status === 'SUBSCRIBED') return;
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          // Канал мог отвалиться при обрыве сети — переподключаемся, чтобы
          // входящие сообщения и обновления профилей не терялись навсегда.
          console.warn('Realtime channel:', status, '— переподключение');
          channel = null;
          try { client.removeChannel(ch); } catch (e) { }
          if (subscribeRetryTimer) clearTimeout(subscribeRetryTimer);
          subscribeRetryTimer = setTimeout(() => {
            subscribeRetryTimer = null;
            if (isReady()) { subscribe(); subscribeTyping(); }
          }, 2500);
        }
      });
  }

  // Индикатор «печатает…» через публичный broadcast-канал.
  function subscribeTyping() {
    if (!client || typingChannel) return;
    typingChannel = client.channel('live-messenger-typing', { config: { broadcast: { self: false } } });
    typingChannel
      .on('broadcast', { event: 'typing' }, message => {
        if (message && message.payload && typeof handleTypingBroadcast === 'function') {
          handleTypingBroadcast(message.payload);
        }
      })
      .subscribe();
  }

  function sendTyping(conversationId, name) {
    if (!client || !authSession || !conversationId) return;
    const now = Date.now();
    if (now - lastTypingAt < 1200) return;
    lastTypingAt = now;
    subscribeTyping();
    const payload = { conversationId, userId: uid(), name: name || '' };
    try { typingChannel.send({ type: 'broadcast', event: 'typing', payload }).catch(() => { }); } catch (e) { }
  }

  function handleDeleted(id) {
    if (!id || typeof threads === 'undefined') return;
    Object.keys(threads).forEach(contactId => {
      const list = threads[contactId];
      const idx = list.findIndex(m => m.id === id);
      if (idx >= 0) {
        list.splice(idx, 1);
        if (typeof pinnedMessages !== 'undefined' && pinnedMessages[contactId] === id) {
          const c = contacts.find(x => x.id === contactId);
          if (c) { c.pinned = null; updateContact(c); }
          delete pinnedMessages[contactId];
        }
        if (typeof renderChat === 'function' && typeof activeId !== 'undefined' && activeId === contactId) renderChat();
      }
    });
    if (typeof selectedMsgs !== 'undefined') selectedMsgs.delete(id);
  }

  // Сообщение скрыто у текущего пользователя (на другом устройстве или после
  // «Удалить у себя» / «Очистить историю»): убираем его из открытого чата.
  function handleHiddenForMe(messageId) {
    if (!messageId) return;
    if (typeof hiddenMessages !== 'undefined') hiddenMessages.add(messageId);
    if (typeof threads === 'undefined') return;
    Object.keys(threads).forEach(contactId => {
      const list = threads[contactId];
      if (!Array.isArray(list)) return;
      const idx = list.findIndex(m => m.id === messageId);
      if (idx >= 0) {
        list.splice(idx, 1);
        if (typeof renderChat === 'function' && typeof activeId !== 'undefined' && activeId === contactId) renderChat();
        if (typeof renderContacts === 'function') renderContacts();
      }
    });
  }

  function handleIncoming(row, isUpdate) {
    if (!row || typeof contacts === 'undefined' || typeof threads === 'undefined') return;
    if (typeof hiddenMessages !== 'undefined' && hiddenMessages.has(row.id)) return;
    const contact = contacts.find(c => c.conversationId === row.conversation_id);
    if (!contact) { scheduleReload(); return; }
    if (!threads[contact.id]) threads[contact.id] = [];
    const incoming = mapMessage(row);
    // Заблокированный собеседник не может доставить новые сообщения:
    // не показываем их, не считаем непрочитанные и не играем звук.
    if (incoming.who === 'them' && typeof blockedContacts !== 'undefined' && blockedContacts.has(contact.id)) {
      return;
    }
    const idx = threads[contact.id].findIndex(m => m.id === row.id);
    if (idx >= 0) {
      threads[contact.id][idx] = Object.assign({}, threads[contact.id][idx], incoming);
      if (typeof renderChat === 'function' && activeId === contact.id) renderChat();
      return;
    }
    threads[contact.id].push(incoming);
    if (!isUpdate) {
      if (incoming.who === 'them') {
        if (typeof mutedContacts === 'undefined' || !mutedContacts.has(contact.id)) {
          if (typeof playIncomingSound === 'function') playIncomingSound();
          try {
            if (typeof appSettings !== 'undefined' && appSettings && appSettings.notifVibration !== false && navigator.vibrate) navigator.vibrate(60);
          } catch (e) { }
        }
        if (typeof unreadCounts !== 'undefined' && activeId !== contact.id) {
          unreadCounts[contact.id] = (unreadCounts[contact.id] || 0) + 1;
          if (typeof renderContacts === 'function') renderContacts();
        }
        if (typeof notifyIncoming === 'function') notifyIncoming(contact, incoming);
      }
    }
    if (typeof activeId !== 'undefined' && activeId === contact.id) {
      if (typeof renderChat === 'function') renderChat();
      if (incoming.who === 'them' && typeof markRead === 'function') markRead(contact);
    }
  }

  return {
    isConfigured,
    isReady,
    client: () => client,
    signUp,
    signIn,
    afterLogin,
    restoreSession,
    signOut,
    signOutOtherSessions,
    applyProfile,
    mapProfile,
    updateProfile,
    sendHeartbeat,
    findProfile,
    loadAppData,
    loadStories,
    addContact,
    createGroup,
    createChannel,
    updateChannel,
    deleteChannel,
    searchChannels,
    joinChannel,
    leaveChannel,
    hideMessageForMe,
    hideConversationMessages,
    updateContact,
    deleteContact,
    enqueueMessage,
    persistMessage,
    editMessage,
    deleteMessage,
    sendTyping,
    markRead,
    insertStory,
    uploadFile,
    uploadDataUrl,
    newId,
    subscribe,
    translateError,
    normalizePhoneKey
  };
})();
