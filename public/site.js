/* Inkpress 公开站点交互：主题、移动导航、灯箱、登录、复制链接 */
(function () {
  'use strict';

  var root = document.documentElement;

  /* ---------- 主题 ---------- */
  var themeToggle = document.querySelector('[data-theme-toggle]');
  function effectiveTheme() {
    var current = root.getAttribute('data-theme');
    if (current === 'dark' || current === 'light') return current;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      var next = effectiveTheme() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('ink-theme', next); } catch (err) { /* ignore */ }
    });
  }

  /* ---------- 移动导航 ---------- */
  var navToggle = document.querySelector('[data-nav-toggle]');
  var mobileNav = document.querySelector('[data-mobile-nav]');
  if (navToggle && mobileNav) {
    navToggle.addEventListener('click', function () {
      var willOpen = mobileNav.hasAttribute('hidden');
      if (willOpen) mobileNav.removeAttribute('hidden');
      else mobileNav.setAttribute('hidden', '');
      navToggle.setAttribute('aria-expanded', String(willOpen));
      navToggle.setAttribute('aria-label', willOpen ? '收起导航' : '展开导航');
    });
  }

  /* ---------- 图片灯箱 ---------- */
  var dialog = document.querySelector('[data-lightbox-dialog]');
  if (dialog && typeof dialog.showModal === 'function') {
    var dialogImg = dialog.querySelector('[data-lightbox-image]');
    var caption = dialog.querySelector('[data-lightbox-caption]');
    var closeBtn = dialog.querySelector('[data-lightbox-close]');

    document.addEventListener('click', function (event) {
      var trigger = event.target.closest('[data-lightbox]');
      if (!trigger) return;
      event.preventDefault();
      var href = trigger.getAttribute('data-lightbox');
      if (!href) return;
      dialogImg.src = href;
      dialogImg.alt = trigger.getAttribute('data-caption') || '';
      if (caption) caption.textContent = trigger.getAttribute('data-caption') || '';
      dialog.showModal();
      document.body.style.overflow = 'hidden';
    });

    function closeDialog() {
      dialog.close();
      dialogImg.removeAttribute('src');
      document.body.style.overflow = '';
    }

    if (closeBtn) closeBtn.addEventListener('click', closeDialog);
    dialog.addEventListener('close', function () {
      document.body.style.overflow = '';
      dialogImg.removeAttribute('src');
    });
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) closeDialog();
    });
  }

  /* ---------- 登录表单 ---------- */
  var loginForm = document.querySelector('[data-login-form]');
  if (loginForm) {
    var errorBox = loginForm.querySelector('[data-login-error]');
    var submitBtn = loginForm.querySelector('button[type="submit"]');
    loginForm.addEventListener('submit', function (event) {
      event.preventDefault();
      if (errorBox) errorBox.hidden = true;
      var data = new FormData(loginForm);
      var payload = {
        username: String(data.get('username') || '').trim(),
        password: String(data.get('password') || ''),
      };
      if (submitBtn) { submitBtn.disabled = true; submitBtn.classList.add('is-loading'); }
      fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      }).then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (body) {
          if (!response.ok) throw new Error(body.error || '登录失败，请检查账号密码');
          var next = loginForm.getAttribute('data-next') || '/admin';
          if (next.charAt(0) !== '/') next = '/admin';
          window.location.href = next;
        });
      }).catch(function (error) {
        if (errorBox) {
          errorBox.textContent = error.message || '登录失败';
          errorBox.hidden = false;
        }
        if (submitBtn) { submitBtn.disabled = false; submitBtn.classList.remove('is-loading'); }
      });
    });
  }

  /* ---------- 复制链接 ---------- */
  document.querySelectorAll('[data-copy-link]').forEach(function (button) {
    button.addEventListener('click', function () {
      var url = window.location.href;
      var original = button.textContent;
      function done() {
        button.textContent = '已复制';
        window.setTimeout(function () { button.textContent = original; }, 1800);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(done);
      } else {
        done();
      }
    });
  });
})();
