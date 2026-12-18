// Всплывающие уведомления в стиле Telegram: тёмная скруглённая плашка
// внизу по центру, которая сама исчезает через пару секунд.
// Плюс диалог подтверждения в стиле Telegram (вместо системных alert/confirm).
(function () {
  'use strict';

  const MAX_TOASTS = 3;
  const DEFAULT_DURATION = 2600;

  function getToastStack() {
    let stack = document.getElementById('tg-toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'tg-toast-stack';
      stack.className = 'tg-toast-stack';
      stack.setAttribute('role', 'status');
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    return stack;
  }

  function showToast(message, type, duration) {
    const text = message == null ? '' : String(message);
    if (!text) return null;
    const stack = getToastStack();
    while (stack.children.length >= MAX_TOASTS) {
      stack.removeChild(stack.firstElementChild);
    }
    const toast = document.createElement('div');
    toast.className = 'tg-toast' + (type === 'error' ? ' tg-toast-error' : (type === 'success' ? ' tg-toast-success' : ''));
    toast.textContent = text;
    stack.appendChild(toast);
    // Даём браузеру отрисовать начальное состояние, затем запускаем анимацию.
    void toast.offsetWidth;
    toast.classList.add('show');
    const ms = Number(duration) > 0 ? Number(duration) : DEFAULT_DURATION;
    const timer = setTimeout(() => {
      toast.classList.remove('show');
      toast.classList.add('hide');
      setTimeout(() => { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 220);
    }, ms);
    toast.addEventListener('click', () => {
      clearTimeout(timer);
      toast.classList.remove('show');
      toast.classList.add('hide');
      setTimeout(() => { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 220);
    });
    return toast;
  }

  // ---------- Диалог подтверждения в стиле Telegram ----------
  let confirmResolve = null;
  let confirmLastFocus = null;

  function ensureConfirmDom() {
    let overlay = document.getElementById('tg-confirm');
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'tg-confirm';
    overlay.className = 'tg-confirm-overlay';
    overlay.innerHTML =
      '<div class="tg-confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="tg-confirm-text">' +
        '<div class="tg-confirm-text" id="tg-confirm-text"></div>' +
        '<div class="tg-confirm-actions">' +
          '<button type="button" class="tg-confirm-btn" id="tg-confirm-cancel"></button>' +
          '<button type="button" class="tg-confirm-btn" id="tg-confirm-alt" style="display:none;"></button>' +
          '<button type="button" class="tg-confirm-btn" id="tg-confirm-ok"></button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);
    overlay.addEventListener('click', e => {
      if (e.target === overlay) closeTgConfirm(false);
    });
    overlay.querySelector('#tg-confirm-cancel').addEventListener('click', () => closeTgConfirm(false));
    overlay.querySelector('#tg-confirm-alt').addEventListener('click', () => closeTgConfirm('alt'));
    overlay.querySelector('#tg-confirm-ok').addEventListener('click', () => closeTgConfirm(true));
    document.addEventListener('keydown', e => {
      if (!overlay.classList.contains('active')) return;
      if (e.key === 'Escape') { e.preventDefault(); closeTgConfirm(false); }
      else if (e.key === 'Enter') { e.preventDefault(); closeTgConfirm(true); }
    });
    return overlay;
  }

  function closeTgConfirm(result) {
    const overlay = document.getElementById('tg-confirm');
    if (!overlay || !overlay.classList.contains('active')) return;
    overlay.classList.remove('active');
    const resolve = confirmResolve;
    confirmResolve = null;
    // Возвращаем фокус туда, где он был до открытия диалога.
    if (confirmLastFocus && typeof confirmLastFocus.focus === 'function') {
      try { confirmLastFocus.focus({ preventScroll: true }); } catch (e) { }
    }
    confirmLastFocus = null;
    if (resolve) resolve(result);
  }

  function tgConfirm(message, options) {
    const opts = options || {};
    const overlay = ensureConfirmDom();
    if (confirmResolve) closeTgConfirm(false);
    confirmLastFocus = document.activeElement;
    document.getElementById('tg-confirm-text').textContent = message == null ? '' : String(message);
    const cancelBtn = document.getElementById('tg-confirm-cancel');
    const okBtn = document.getElementById('tg-confirm-ok');
    cancelBtn.textContent = opts.cancelText || 'Отмена';
    okBtn.textContent = opts.okText || 'ОК';
    okBtn.classList.toggle('danger', !!opts.danger);
    // Третья кнопка (например, «Удалить у меня» рядом с «Удалить у всех»).
    const altBtn = document.getElementById('tg-confirm-alt');
    if (altBtn) {
      if (opts.altText) {
        altBtn.textContent = opts.altText;
        altBtn.classList.toggle('danger', opts.altDanger !== false);
        altBtn.style.display = '';
      } else {
        altBtn.style.display = 'none';
      }
    }
    overlay.classList.add('active');
    setTimeout(() => { try { okBtn.focus({ preventScroll: true }); } catch (e) { } }, 30);
    return new Promise(resolve => { confirmResolve = resolve; });
  }

  window.showToast = showToast;
  window.tgToast = showToast;
  window.tgConfirm = tgConfirm;
  window.alert = function (msg) { showToast(msg, 'error'); };
})();
