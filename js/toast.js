// Всплывающие уведомления в стиле Telegram: тёмная скруглённая плашка
// внизу по центру, которая сама исчезает через пару секунд.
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

  window.showToast = showToast;
  window.tgToast = showToast;
  window.alert = function (msg) { showToast(msg, 'error'); };
})();
