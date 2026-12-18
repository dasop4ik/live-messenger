    const translations = {
      ru: {title: "Live Messenger", user: "Пользователь", online: "В сети", away: "Отошёл", busy: "Занят", invisible: "Невидимка", offline: "Не в сети", do_not_disturb: "Не беспокоить", my_profile: "Мой профиль", edit: "Изменить", name: "Имя:", phone: "Телефон:", status: "Статус:", bio: "О себе:", welcome: "Добро пожаловать в мессенджер!", change_photo: "Сменить фото", save: "Сохранить", add_contact: "Контакт", add_group: "Группа", search: "Глобальный поиск (имя, номер)...", select_chat: "Выберите собеседника...", select_chat_desc: "Выберите контакт или создайте новый...", profile: "Профиль", my_story: "Моя история", role: "Роль:", members: "Участники:", type_message: "Сообщение", add_contact_title: "Добавить новый контакт", add_group_title: "Создать групповой чат", group_name: "Название группы:", select_members: "Выберите участников:", cancel: "Отмена", create: "Создать", settings: "Настройки", general: "Общие", account: "Аккаунт", privacy: "Приватность", notifications: "Уведомления", chat_settings: "Настройки чата", devices: "Устройства", advanced: "Продвинутые", language: "Язык", language_desc: "Выберите язык интерфейса", theme: "Тема оформления", theme_desc: "Светлая, темная или XP (для слабых ПК)", theme_light: "Светлая", theme_dark: "Темная", theme_xp: "Windows XP (для слабых ПК)", sounds: "Звуки", sounds_desc: "Звуки уведомлений и кликов", edit_profile_desc: "Изменить имя, фото и описание", username: "Имя пользователя", phone_visibility: "Кто видит номер", avatar_visibility: "Кто видит фото", everyone: "Все", contacts: "Контакты", nobody: "Никто", messages: "Сообщения", messages_desc: "Кто может писать первым", desktop_notif: "Уведомления на рабочем столе", message_preview: "Показывать текст сообщения", chat_wallpaper: "Фон чата", standard: "Стандартный", text_size: "Размер текста", active_sessions: "Активные сессии", data_usage: "Использование данных", data_usage_desc: "Настройки автоскачивания", proxy: "Настройки прокси", proxy_desc: "Использовать прокси-сервер", done: "Готово", create_story: "Создать историю", story_text: "Текст истории:", story_photo: "Фотография (необязательно):", choose_photo: "Выбрать фото", remove_photo: "Убрать фото", publish: "Опубликовать", recording: "ЗАПИСЬ", connecting: "Соединение..."},
      uk: {title: "Live Messenger", user: "Користувач", online: "В мережі", away: "Немає на місці", busy: "Зайнятий", invisible: "Невидимка", offline: "Не в мережі", do_not_disturb: "Не турбувати", my_profile: "Мій профіль", edit: "Змінити", name: "Ім'я:", phone: "Телефон:", status: "Статус:", bio: "Про себе:", welcome: "Ласкаво просимо до месенджера!", change_photo: "Змінити фото", save: "Зберегти", add_contact: "Контакт", add_group: "Група", search: "Глобальний пошук (ім'я, номер)...", select_chat: "Виберіть співрозмовника...", select_chat_desc: "Виберіть контакт або створіть новий...", profile: "Профіль", my_story: "Моя історія", role: "Роль:", members: "Учасники:", type_message: "Повідомлення", add_contact_title: "Додати новий контакт", add_group_title: "Створити груповий чат", group_name: "Назва групи:", select_members: "Виберіть учасників:", cancel: "Скасувати", create: "Створити", settings: "Налаштування", general: "Загальні", account: "Акаунт", privacy: "Приватність", notifications: "Сповіщення", chat_settings: "Налаштування чату", devices: "Пристрої", advanced: "Розширені", language: "Мова", language_desc: "Виберіть мову інтерфейсу", theme: "Тема оформлення", theme_desc: "Світла, темна або XP (для слабких ПК)", theme_light: "Світла", theme_dark: "Темна", theme_xp: "Windows XP (для слабких ПК)", sounds: "Звуки", sounds_desc: "Звуки сповіщень та кліків", edit_profile_desc: "Змінити ім'я, фото та опис", username: "Ім'я користувача", phone_visibility: "Хто бачить номер", avatar_visibility: "Хто бачить фото", everyone: "Всі", contacts: "Контакти", nobody: "Ніхто", messages: "Повідомлення", messages_desc: "Хто може писати першим", desktop_notif: "Сповіщення на робочому столі", message_preview: "Показувати текст повідомлення", chat_wallpaper: "Фон чату", standard: "Стандартний", text_size: "Розмір тексту", active_sessions: "Активні сесії", data_usage: "Використання даних", data_usage_desc: "Налаштування автозавантаження", proxy: "Налаштування проксі", proxy_desc: "Використовувати проксі-сервер", done: "Готово", create_story: "Створити історію", story_text: "Текст історії:", story_photo: "Фотографія (необов'язково):", choose_photo: "Вибрати фото", remove_photo: "Прибрати фото", publish: "Опублікувати", recording: "ЗАПИС", connecting: "З'єднання..."},
      en: {title: "Live Messenger", user: "User", online: "Online", away: "Away", busy: "Busy", invisible: "Invisible", offline: "Offline", do_not_disturb: "Do not disturb", my_profile: "My Profile", edit: "Edit", name: "Name:", phone: "Phone:", status: "Status:", bio: "Bio:", welcome: "Welcome to the messenger!", change_photo: "Change Photo", save: "Save", add_contact: "Contact", add_group: "Group", search: "Global search (name, phone)...", select_chat: "Select a chat...", select_chat_desc: "Select a contact or create a new one...", profile: "Profile", my_story: "My Story", role: "Role:", members: "Members:", type_message: "Message", add_contact_title: "Add New Contact", add_group_title: "Create Group Chat", group_name: "Group Name:", select_members: "Select Members:", cancel: "Cancel", create: "Create", settings: "Settings", general: "General", account: "Account", privacy: "Privacy", notifications: "Notifications", chat_settings: "Chat Settings", devices: "Devices", advanced: "Advanced", language: "Language", language_desc: "Choose interface language", theme: "Theme", theme_desc: "Light, dark or XP (for low-end PCs)", theme_light: "Light", theme_dark: "Dark", theme_xp: "Windows XP (for low-end PCs)", sounds: "Sounds", sounds_desc: "Notification and click sounds", edit_profile_desc: "Change name, photo and bio", username: "Username", phone_visibility: "Who sees my phone", avatar_visibility: "Who sees my photo", everyone: "Everyone", contacts: "Contacts", nobody: "Nobody", messages: "Messages", messages_desc: "Who can message me first", desktop_notif: "Desktop Notifications", message_preview: "Show message text", chat_wallpaper: "Chat Wallpaper", standard: "Standard", text_size: "Text Size", active_sessions: "Active Sessions", data_usage: "Data Usage", data_usage_desc: "Auto-download settings", proxy: "Proxy Settings", proxy_desc: "Use proxy server", done: "Done", create_story: "Create Story", story_text: "Story Text:", story_photo: "Photo (optional):", choose_photo: "Choose Photo", remove_photo: "Remove Photo", publish: "Publish", recording: "REC", connecting: "Connecting..."}
    };
    let currentLang = 'ru';

    function changeLanguage(lang, silent) {
      if (!translations[lang]) lang = 'ru';
      currentLang = lang;
      if (typeof appSettings !== 'undefined') {
        appSettings.lang = lang;
        if (typeof persistSettings === 'function') persistSettings();
        const sel = document.getElementById('setting-language');
        if (sel) sel.value = lang;
      }
      document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (translations[lang] && translations[lang][key]) el.textContent = translations[lang][key];
      });
      document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        if (translations[lang] && translations[lang][key]) el.placeholder = translations[lang][key];
      });
      if (typeof myProfile !== 'undefined' && myProfile) {
        const moodEl = document.getElementById('display-my-mood');
        if (moodEl) moodEl.textContent = getStatusText(myProfile.status);
      }
      if (!silent) playClick();
    }

    // Реальный статус по последней активности: пока человек на сайте — «в сети»,
    // 1–4 минуты без активности — «отошёл», больше 5 минут — «не в сети» с датой захода.
    const PRESENCE_AWAY_MS = 60 * 1000;
    const PRESENCE_OFFLINE_MS = 5 * 60 * 1000;

    function getEffectiveStatus(status, lastSeen, forOthers, visibility) {
      const s = status || 'online';
      if (!forOthers) return s;
      if (s === 'invisible') return 'offline';
      if (s === 'offline') return 'offline';
      const ls = Number(lastSeen || 0);
      if (!ls || !isFinite(ls)) return s;
      const age = Date.now() - ls;
      if (age < 0) return s === 'busy' || s === 'away' ? s : 'online';
      if (age >= PRESENCE_OFFLINE_MS) return 'offline';
      if (visibility === 'nobody') return age >= PRESENCE_AWAY_MS ? 'recently' : (s === 'busy' || s === 'away' ? s : 'online');
      if (age >= PRESENCE_AWAY_MS) return 'away';
      // Пользователь сейчас активен: ручные «занят»/«отошёл» уважаем, иначе — в сети.
      if (s === 'busy' || s === 'away') return s;
      return 'online';
    }

    function formatLastSeen(lastSeen) {
      const ts = Number(lastSeen || 0);
      if (!ts || !isFinite(ts)) return '';
      const d = new Date(ts);
      const now = new Date();
      const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
      if (sameDay(d, now)) return 'сегодня в ' + hm;
      const y = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      if (sameDay(d, y)) return 'вчера в ' + hm;
      return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear() + ' в ' + hm;
    }

    function getStatusText(status, forOthers, lastSeen, visibility) {
      const t = translations[currentLang] || translations.ru;
      const eff = forOthers ? getEffectiveStatus(status, lastSeen, true, visibility) : (status || 'online');
      if (eff === 'recently') return 'был(а) недавно';
      if (eff === 'invisible') return t.invisible || 'Невидимка';
      if (eff === 'offline') {
        const ls = Number(lastSeen || 0);
        if (forOthers && ls && visibility !== 'nobody' && status !== 'invisible' && ls > 0) {
          const when = formatLastSeen(ls);
          if (when) return 'был(а) в сети ' + when;
        }
        return t.offline || 'Не в сети';
      }
      if (eff === 'away') return t.away || 'Отошёл';
      if (eff === 'busy' || eff === 'court') return eff === 'court' ? (t.do_not_disturb || t.busy || 'Не беспокоить') : (t.busy || 'Занят');
      return t.online || 'В сети';
    }

    // Класс для цветного кружка статуса. Для других пользователей
    // «невидимка» выглядит как «не в сети» (серый кружок).
    function getStatusClass(status, forOthers, lastSeen, visibility) {
      const eff = forOthers ? getEffectiveStatus(status, lastSeen, true, visibility) : (status || 'online');
      if (eff === 'invisible') return 'invisible';
      if (eff === 'offline' || eff === 'recently') return 'offline';
      if (eff === 'away') return 'away';
      if (eff === 'busy' || eff === 'court') return 'busy';
      return 'online';
    }

    function getStatusDotHtml(status, forOthers, extraClass) {
      const cls = getStatusClass(status, forOthers);
      const label = getStatusText(status, forOthers);
      return `<span class="status-dot ${cls}${extraClass ? ' ' + extraClass : ''}" title="${label}" aria-label="${label}"></span>`;
    }

    // Маленький кружок присутствия на аватаре собеседника.
    function getPresenceDotHtml(status, forOthers, lastSeen, visibility) {
      const cls = getStatusClass(status, forOthers, lastSeen, visibility);
      const label = getStatusText(status, forOthers, lastSeen, visibility);
      return `<span class="presence-dot ${cls}" title="${label}" aria-label="${label}"></span>`;
    }

    function getContactStatusText(c, forOthers) {
      if (!c) return '';
      if (c.isSaved) return 'Заметки';
      if (c.isChannel) return 'Канал';
      if (c.isGroup) return 'Группа';
      return getStatusText(c.status, forOthers !== false, c.lastSeen, c.lastSeenVisibility);
    }

    function getContactPresenceDot(c) {
      if (!c) return '';
      return getPresenceDotHtml(c.status, true, c.lastSeen, c.lastSeenVisibility);
    }

    function formatBirthday(value) {
      if (!value) return '';
      const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!m) return String(value);
      return m[3] + '.' + m[2] + '.' + m[1];
    }

    function pluralRu(n, forms) {
      const num = Math.abs(Number(n) || 0) % 100;
      const last = num % 10;
      if (num > 10 && num < 20) return forms[2];
      if (last > 1 && last < 5) return forms[1];
      if (last === 1) return forms[0];
      return forms[2];
    }

