/* ЦветкоВВ: подбор по сумме, раскрытие бутона, панель заказа, фильтры каталога, расчёт поштучно.
   Сайт ничего не отправляет: черновик собирается в браузере и уходит в выбранный мессенджер по нажатию. */
(function () {
  'use strict';
  var D = document, W = window;
  var DATA = {};
  try { DATA = JSON.parse(D.getElementById('data').textContent); } catch (e) { DATA = { items: {}, stems: {} }; }
  var ITEMS = DATA.items || {}, STEMS = DATA.stems || {};
  // крупный текст в настройках телефона: меряем реальный размер букв и перестраиваем сетки
  (function () {
    var pr = D.createElement('span'); pr.setAttribute('aria-hidden', 'true'); pr.textContent = 'Ш';
    pr.style.cssText = 'position:absolute;left:-999px;top:0;visibility:hidden;font:16px/1 sans-serif;white-space:nowrap';
    D.body.appendChild(pr);
    var check = function () { var k = pr.getBoundingClientRect().height / 16; D.documentElement.classList.toggle('big-text', k >= 1.4); D.documentElement.classList.toggle('mid-text', k >= 1.2); D.documentElement.classList.toggle('up-text', k >= 1.02); }; // up-text (v8.2): любое увеличение - чёткие гравюры у текста на телефоне прячутся
    check();
    // размер шрифта в системе может поменяться после загрузки: следим за пробой
    if (W.ResizeObserver) new ResizeObserver(check).observe(pr); else W.addEventListener('load', check);
  })();
  var RM = W.matchMedia('(prefers-reduced-motion: reduce)');
  var DESK = W.matchMedia('(min-width: 1024px)');
  var MG = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var $ = function (s, r) { return (r || D).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || D).querySelectorAll(s)); };
  // в панели и черновике цены с обычным пробелом: так их видят мессенджеры и проверки
  var fmt = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₽'; };
  var fmtNb = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₽'; };
  var plural = function (n, a, b, c) { var t = n % 100, u = n % 10; return t > 10 && t < 20 ? c : u === 1 ? a : u > 1 && u < 5 ? b : c; };
  // v7 (TV6-16): на устройстве (localStorage) 24 часа хранится только id выбора: работа, количество или бюджет зашиты в нём.
  // Адрес, открытка, пожелания, дата - только во вкладке (sessionStorage). Сохранённое никуда не отправляется: сайт статический, запросов с ним нет
  var CHOICE = 'cv-choice', DAY = 864e5;
  function remember(id) { try { localStorage.setItem(CHOICE, JSON.stringify({ id: String(id), t: Date.now() })); } catch (e) {} }
  function forget() { try { localStorage.removeItem(CHOICE); } catch (e) {} }
  function recall() {
    try { var o = JSON.parse(localStorage.getItem(CHOICE) || 'null'), age = o ? Date.now() - o.t : -1;
      if (o && typeof o.id === 'string' && age >= 0 && age < DAY) return o.id; forget(); } catch (e) {}
    return null;
  }
  var num = function (v) { var n = parseInt(String(v).replace(/\D/g, ''), 10); return isFinite(n) ? n : 0; };
  // блокировка прокрутки под меню и панелями без overflow на body: страница фиксируется на месте и возвращается туда же
  var lockers = {}, lockY = 0, lockNoRestore = false, holdT = -1e9; // holdT (v9.1): компактная шапка не реагирует на прокрутку от снятия блокировки
  var lock = function (who, on) {
    var b = D.body, any = Object.keys(lockers).length > 0; holdT = Date.now();
    if (on) { if (lockers[who]) return; lockers[who] = 1; if (any) return; lockY = W.scrollY; b.style.position = 'fixed'; b.style.top = -lockY + 'px'; b.style.left = '0'; b.style.right = '0'; b.classList.add('is-locked'); return; }
    if (!lockers[who]) return; delete lockers[who];
    if (Object.keys(lockers).length) return;
    b.style.position = ''; b.style.top = ''; b.style.left = ''; b.style.right = ''; b.classList.remove('is-locked');
    if (!lockNoRestore) W.scrollTo({ top: lockY, left: 0, behavior: 'instant' });
  };

  /* ---------- шапка: плашка под пунктом меню ---------- */
  (function () {
    var nav = $('.nav'); if (!nav) return;
    var plate = $('.nav__plate', nav);
    var move = function (a) {
      if (!a) { plate.style.opacity = '0'; return; }
      // плашка на всю ширину меню, видимая часть задаётся clip-path: без анимации width
      var w = nav.offsetWidth, l = a.offsetLeft;
      plate.style.clipPath = 'inset(0 ' + (w - l - a.offsetWidth) + 'px 0 ' + l + 'px round 8px)';
      plate.style.opacity = '1';
    };
    $$('.nav__a', nav).forEach(function (a) {
      a.addEventListener('pointerenter', function () { move(a); });
      a.addEventListener('focus', function () { move(a); });
    });
    nav.addEventListener('pointerleave', function () { move(null); });
    nav.addEventListener('focusout', function (e) { if (!nav.contains(e.relatedTarget)) move(null); });
  })();

  /* ---------- компактная шапка телефона (v9.1) ----------
     Только до 1023 px и только со скриптом: без JS шапка обычная, нелипкая.
     Обычная шапка остаётся на своём месте в потоке. Компактная - отдельный слой position: fixed (логотип, звонок, меню),
     он выезжает сдвигом transform, поэтому страница не прыгает (CLS 0).
     Пороги: показ - после первого экрана, если палец провёл страницу вверх суммарно на 72 px подряд. Скрытие - 24 px вниз.
     Рядом с верхом (8 px) компактная шапка убирается сразу: там видна обычная.
     Считается только прокрутка самим человеком: был touchmove, колесо или клавиша прокрутки за последние 1,2 с (инерция).
     Прыжки к якорям, scrollIntoView и возврат позиции после меню - не от человека: якорь и чужой скрипт прячут шапку
     сразу, чтобы блок не ушёл под неё, а снятие блокировки меню и панелей её не трогает (lock ставит holdT).
     Позиция зажата в [0, низ страницы]: резиновый отскок у краёв и схлопывание адресной строки не дают ложного хода. */
  var HB = { hide: function () {}, menuBtn: null };
  (function () {
    var hdr = $('.hdr'), logo = $('.hdr .logo'), call = $('.hdr__call'), mb = $('.hdr__menu'); if (!hdr || !logo || !call || !mb) return;
    var bar = D.createElement('div'); bar.className = 'hbar'; bar.setAttribute('data-hbar', '');
    var inn = D.createElement('div'); inn.className = 'hbar__in wrap'; bar.appendChild(inn);
    var lg = logo.cloneNode(true); lg.removeAttribute('data-qa'); lg.classList.add('hbar__logo');
    var cl = call.cloneNode(true); cl.classList.add('hbar__call');
    var m = mb.cloneNode(true); m.setAttribute('data-qa', 'hbar-menu'); m.classList.add('hbar__menu');
    var box = D.createElement('div'); box.className = 'hdr__m'; box.appendChild(cl); box.appendChild(m);
    inn.appendChild(lg); inn.appendChild(box);
    hdr.insertAdjacentElement('afterend', bar);
    HB.menuBtn = m;
    var shown = false, lastY = 0, acc = 0, userT = -1e9, touching = false;
    var Y = function () { var max = Math.max(0, D.documentElement.scrollHeight - W.innerHeight); return Math.min(Math.max(W.scrollY, 0), max); };
    var set = function (on, instant) {
      if (on === shown) return; shown = on;
      if (instant) { bar.classList.add('is-instant'); bar.getBoundingClientRect(); }
      bar.classList.toggle('is-on', on); D.documentElement.classList.toggle('hbar-on', on);
      if ('inert' in bar) bar.inert = !on;
      if (instant) requestAnimationFrame(function () { requestAnimationFrame(function () { bar.classList.remove('is-instant'); }); });
    };
    if ('inert' in bar) bar.inert = true;
    HB.hide = function () { acc = 0; lastY = Y(); set(false, true); };
    var mark = function () { userT = Date.now(); };
    W.addEventListener('touchstart', function () { touching = true; }, { passive: true });
    W.addEventListener('touchmove', mark, { passive: true });
    W.addEventListener('touchend', function () { touching = false; mark(); }, { passive: true });
    W.addEventListener('touchcancel', function () { touching = false; }, { passive: true });
    W.addEventListener('wheel', mark, { passive: true });
    D.addEventListener('keydown', function (e) { if (/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| )$/.test(e.key) && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName)) mark(); });
    // нажатие по ссылке-якорю на этой странице: шапка уходит до прыжка браузера. Только если есть блок с таким id:
    // #zakaz-..., #menu и прочие ссылки-переключатели страницу не двигают и шапку не трогают
    var isJump = function (hash) { var id = hash && hash.length > 1 ? decodeURIComponent(hash.slice(1)) : ''; var t = id && D.getElementById(id); return !!(t && !t.closest('.op, .menu, .hbar')); };
    D.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href*="#"]'); if (!a || a.closest('.menu')) return;
      try { var u = new URL(a.href, location.href); if (u.pathname === location.pathname && isJump(u.hash)) HB.hide(); } catch (err) {}
    }, true);
    // hashchange от перехода по истории (закрытие панели заказа или меню через history.back) - не прыжок: popstate приходит раньше.
    // Если страница всё же сдвинется, шапку уберёт правило "прокрутка не от человека" в tick
    var popT = -1e9; W.addEventListener('popstate', function () { popT = Date.now(); });
    W.addEventListener('hashchange', function () { if (Date.now() - popT > 150 && isJump(location.hash)) HB.hide(); });
    var tick = function () {
      raf = 0;
      if (DESK.matches) { set(false, true); return; }
      if (D.body.classList.contains('is-locked') || Date.now() - holdT < 350) { lastY = Y(); acc = 0; return; }
      var y = Y(), d = y - lastY; lastY = y;
      if (y < 1) { acc = 0; set(false, true); return; } // r48: смена шапок только у самого верха, на 1-64 px компактная точно закрывает верхнюю строку обычной
      if (!d) return;
      var human = touching || Date.now() - userT < 1200;
      if (!human) { acc = 0; if (Math.abs(d) > 4) set(false, true); return; }
      if ((d > 0) !== (acc > 0)) acc = 0; // смена направления - отсчёт заново
      acc += d;
      if (acc >= 24) { set(false); acc = 0; }
      else if (acc <= -72 && y > W.innerHeight * 0.85) { set(true); acc = 0; }
    };
    var raf = 0;
    W.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(tick); }, { passive: true });
    W.addEventListener('pageshow', function () { lastY = Y(); acc = 0; set(false, true); });
    lastY = Y();
  })();

  /* ---------- меню телефона (v9) ----------
     Раньше любая ссылка с "#" закрывала меню так же, как крестик: страница возвращалась на старое место, фокус шёл на кнопку меню,
     а следом браузер прыгал к якорю. Эти три действия спорили, и результат зависел от телефона ("то перекидывает, то нет").
     Теперь три разных пути:
     1) крестик, фон, Escape, кнопка "Назад" - меню закрывается, страница на прежнем месте, фокус на кнопке меню;
     2) ссылка на другую страницу - обычный переход, без возврата фокуса и видимой прокрутки (меню остаётся до смены страницы);
     3) якорь на этой же странице - блокировка снимается без возврата позиции, страница сразу встаёт на блок, фокус - на блок.
     Открытое меню - отдельная запись истории, поэтому системная "Назад" закрывает его, а не уводит со страницы.
     pushState не вызывает hashchange: адрес якоря ставится через replaceState, без второго прыжка. */
  (function () {
    var btn = $('[data-qa="menu-btn"]'), menu = $('#menu'); if (!btn || !menu) return;
    var btns = [btn].concat(HB.menuBtn ? [HB.menuBtn] : []), opener = btn; // v9.1: вторая кнопка в компактной шапке
    var close = $('.menu__close', menu), inner = $('.menu__in', menu);
    var isOpen = false, pushed = false, waitPop = false, reopen = false, leaveTo = null;
    // позиция страницы хранится в её записи истории на время открытого меню: Firefox после перехода из меню и "Назад"
    // открывает страницу сверху, а не там, где её оставили. Восстанавливаем сами, только если браузер этого не сделал
    var stripY = function () { var st = history.state; if (st && st.cvY != null) { var o = {}; for (var k in st) if (k !== 'cvY') o[k] = st[k]; history.replaceState(Object.keys(o).length ? o : null, '', location.href); } };
    (function () {
      var nav = W.performance && performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null, st = history.state;
      if (!nav || nav.type !== 'back_forward' || !st || !(st.cvY > 0)) return;
      var y = st.cvY, fix = function () { if (Math.abs(W.scrollY - y) > 2 && !isOpen) W.scrollTo({ top: y, left: 0, behavior: 'instant' }); stripY(); };
      if (D.readyState === 'complete') fix(); else W.addEventListener('load', function () { setTimeout(fix, 0); });
    })();
    // со скриптом это кнопки, а не ссылки на #menu и #: без JS меню открывается через :target
    btns.concat([close]).forEach(function (el) {
      el.removeAttribute('href'); el.setAttribute('role', 'button'); el.tabIndex = 0;
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } });
    });
    if (history.state && history.state.menu) history.replaceState(null, '', location.href); // перезагрузка с открытым меню
    var show = function (on) { isOpen = on; menu.classList.toggle('is-open', on); btns.forEach(function (b) { b.setAttribute('aria-expanded', on ? 'true' : 'false'); }); };
    function open() {
      if (isOpen) return;
      if (waitPop) { reopen = true; return; } // предыдущее закрытие ещё убирает свою запись истории
      // запись истории - до блокировки: браузер запоминает для исходной записи настоящую позицию страницы, а не 0 под блокировкой
      try { history.replaceState(Object.assign({}, history.state, { cvY: Math.round(W.scrollY) }), '', location.href); history.pushState({ menu: 1 }, '', location.href); pushed = true; } catch (e) { pushed = false; }
      var gh = $('.menu__ghost img[data-src]', menu); if (gh) { gh.src = gh.getAttribute('data-src'); gh.removeAttribute('data-src'); }
      show(true); lock('menu', true); inner.scrollTop = 0;
      setTimeout(function () { if (isOpen) close.focus({ preventScroll: true }); }, 30);
    }
    // путь 1: вернуть всё как было
    function dismiss(fromPop) {
      if (!isOpen) return;
      show(false); lock('menu', false);
      (opener.offsetParent !== null ? opener : btn).focus({ preventScroll: true }); // фокус на ту кнопку, которой открыли
      if (!fromPop && pushed) { pushed = false; waitPop = true; history.back(); setTimeout(function () { if (waitPop) { waitPop = false; if (reopen) { reopen = false; open(); } } }, 600); }
      pushed = false;
    }
    btns.forEach(function (b) { b.addEventListener('click', function (e) { e.preventDefault(); opener = b; open(); }); });
    close.addEventListener('click', function (e) { e.preventDefault(); dismiss(false); });
    menu.addEventListener('click', function (e) {
      if (e.target === menu) { dismiss(false); return; }
      var a = e.target.closest('a[href]'); if (!a || !isOpen) return;
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank') return;
      var u; try { u = new URL(a.href, location.href); } catch (err) { return; }
      if (u.origin !== location.origin || !/^https?:$/.test(u.protocol)) return; // звонок, карты: меню не трогаем
      var same = u.pathname === location.pathname && u.search === location.search;
      e.preventDefault();
      if (!same) {
        // путь 2: обычный переход, как по ссылке вне меню. Меню остаётся на экране до смены страницы, фокус и прокрутка не трогаются.
        // (Пробовали сначала убрать запись меню через history.back(), а потом перейти: в Firefox история от этого путается.)
        if (leaveTo) return; // второе нажатие по пункту
        leaveTo = u.href;
        if (pushed) location.replace(u.href); else location.href = u.href; // запись меню заменяется новой страницей: "Назад" вернёт сюда же
        return;
      }
      // путь 3: якорь или эта же страница. Позицию не возвращаем: сразу ставим страницу на цель
      var id = u.hash ? decodeURIComponent(u.hash.slice(1)) : '';
      var target = id ? D.getElementById(id) : ($('main h1') || $('main'));
      show(false); lockRelease(); HB.hide(); // компактная шапка уходит, чтобы блок не оказался под ней
      var h = u.hash || '';
      try { history.replaceState(null, '', location.pathname + location.search + h); } catch (err) {} // запись меню становится записью якоря
      pushed = false;
      if (target) {
        if (!target.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) target.setAttribute('tabindex', '-1');
        if (id) target.scrollIntoView({ block: 'start', behavior: 'instant' }); else W.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        target.focus({ preventScroll: true });
      }
    });
    // снять блокировку без возврата на старое место (для пути 3)
    function lockRelease() { lockNoRestore = true; lock('menu', false); lockNoRestore = false; }
    D.addEventListener('keydown', function (e) {
      if (!isOpen) return;
      if (e.key === 'Escape') { e.preventDefault(); dismiss(false); return; }
      if (e.key === 'Tab') { // фокус не уходит под меню
        var f = $$('a[href], [role="button"][tabindex="0"]', menu).filter(function (x) { return x.offsetParent !== null; });
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && D.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && D.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    // "Назад": закрыть меню. Своё history.back() после крестика пропускаем
    W.addEventListener('popstate', function () {
      stripY();
      if (waitPop) { waitPop = false; if (reopen) { reopen = false; open(); } return; }
      if (isOpen) dismiss(true);
    });
    // возврат из кэша страниц (bfcache) после перехода из меню: меню закрыто, прокрутка не заблокирована
    W.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      if (isOpen) { show(false); lock('menu', false); }
      pushed = false; waitPop = false; reopen = false; leaveTo = null;
      if (history.state && history.state.menu) history.replaceState(null, '', location.href);
      stripY();
    });
    // меню нужно только на телефоне: при повороте в широкий экран закрываем
    DESK.addEventListener && DESK.addEventListener('change', function () { if (DESK.matches && isOpen) dismiss(false); });
  })();

  /* r49: анимации раскрытия бутона нет, на обложке сразу готовая роза из файла */

  /* ---------- галерея со стрелками (свадебные): листает на видимое число кадров, стрелки гаснут у краёв ---------- */
  $$('[data-gal]').forEach(function (g) {
    var track = $('[data-gal-track]', g), prev = $('[data-gal-prev]', g), next = $('[data-gal-next]', g); if (!track || !prev || !next) return;
    var upd = function () { var max = track.scrollWidth - track.clientWidth - 2; prev.disabled = track.scrollLeft <= 2; next.disabled = track.scrollLeft >= max; };
    var go = function (dir) { var it = track.firstElementChild, w = it ? it.getBoundingClientRect().width + 16 : track.clientWidth; var per = Math.max(1, Math.floor((track.clientWidth + 16) / w)); track.scrollBy({ left: dir * w * per, behavior: RM.matches ? 'auto' : 'smooth' }); };
    prev.addEventListener('click', function () { go(-1); }); next.addEventListener('click', function () { go(1); });
    track.addEventListener('scroll', upd, { passive: true }); W.addEventListener('resize', upd); upd();
  });

  /* ---------- FLIP для фильтров ---------- */
  function flip(items, change) {
    var before = new Map();
    items.forEach(function (el) { if (!el.hidden) before.set(el, el.getBoundingClientRect()); });
    change();
    if (RM.matches) return;
    items.forEach(function (el) {
      if (el.hidden) return;
      var a = before.get(el), b = el.getBoundingClientRect();
      if (!a) { el.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.23,1,.32,1)' }); return; }
      var dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      el.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.23,1,.32,1)' });
    });
  }

  /* ---------- первый экран: подбор по сумме ---------- */
  var heroBudget = 0;
  (function () {
    var shelf = $('#shelf'); if (!shelf) return;
    // бирка карточки видна, только когда карточка целиком в видимой части ленты: у края её не обрезает
    var edgeTags = function () {
      var cs = getComputedStyle(shelf), r = shelf.getBoundingClientRect();
      var l = r.left + parseFloat(cs.paddingLeft) - 2, rr = r.right - parseFloat(cs.paddingRight) + 2;
      $$('.shelf__item', shelf).forEach(function (li) { var b = li.getBoundingClientRect(); li.classList.toggle('is-edge', !li.hidden && (b.left < l || b.right > rr)); });
    };
    var edgeQ = 0;
    var edgeLater = function () { if (!edgeQ) edgeQ = requestAnimationFrame(function () { edgeQ = 0; edgeTags(); }); };
    shelf.addEventListener('scroll', edgeLater, { passive: true }); W.addEventListener('resize', edgeLater); edgeTags();
    if (W.ResizeObserver) { var ro = new ResizeObserver(edgeLater); ro.observe(shelf); $$('.shelf__item', shelf).forEach(function (li) { ro.observe(li); }); }
    shelf.addEventListener('focusin', function () { setTimeout(edgeTags, 400); });
    var items = $$('.shelf__item', shelf), state = $('#shelf-state'), empty = $('#shelf-empty');
    var prev = $('#shelf-prev'), next = $('#shelf-next');
    var sheet = $('#budget'), cta = $('[data-qa="hero-cta"]'), own = $('#budget-own'), show = $('#budget-show'), sx = $('#budget-x');
    var chips = $$('.pick__chips .chip'), opts = $$('.budget__opts .opt'), reset = $('#budget-reset');
    var pending = 0, lastFocus = null;
    var arrows = function () { edgeLater();
      var max = shelf.scrollWidth - shelf.clientWidth - 2;
      prev.disabled = shelf.scrollLeft <= 2; next.disabled = shelf.scrollLeft >= max;
    };
    var by = function (dir) {
      var it = items.filter(function (i) { return !i.hidden; })[0];
      var w = it ? it.getBoundingClientRect().width + 6 : shelf.clientWidth / 2;
      var per = Math.max(1, Math.floor((shelf.clientWidth + 6) / w));
      shelf.scrollBy({ left: dir * w * per, behavior: RM.matches ? 'auto' : 'smooth' });
    };
    prev.addEventListener('click', function () { by(-1); });
    next.addEventListener('click', function () { by(1); });
    shelf.addEventListener('scroll', arrows, { passive: true });
    W.addEventListener('resize', arrows);
    arrows();

    function apply(b) {
      heroBudget = b;
      var n = 0;
      flip(items, function () {
        items.forEach(function (it) { var ok = !b || num(it.getAttribute('data-price')) <= b; it.hidden = !ok; if (ok) n++; });
      });
      shelf.scrollLeft = 0;
      chips.forEach(function (c) { var on = num(c.getAttribute('data-budget')) === b; c.classList.toggle('is-on', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      cta.classList.toggle('is-set', !!b && !chips.some(function (c) { return num(c.getAttribute('data-budget')) === b; }));
      var label = $('.d-only', cta); if (label) label.textContent = b && !chips.some(function (c) { return num(c.getAttribute('data-budget')) === b; }) ? 'До ' + fmtNb(b) : 'Своя сумма';
      if (!b) { state.textContent = ''; empty.hidden = true; shelf.hidden = false; arrows(); if (reset) reset.hidden = true; return; }
      if (reset) reset.hidden = false;
      if (n === 0) {
        shelf.hidden = true; empty.hidden = false;
        $('p', empty).textContent = 'В наших работах нет примеров до ' + fmtNb(b) + '. Флорист соберёт букет на вашу сумму.';
        $('.js-order', empty).setAttribute('data-item', 'podbor-' + b);
      } else { shelf.hidden = false; empty.hidden = true; }
      state.textContent = '';
      var t = D.createElement('span');
      t.textContent = n === 0 ? 'До ' + fmtNb(b) + ': примеров нет. ' : n === 1 ? 'До ' + fmtNb(b) + ': один пример. Флорист подберёт и другие. ' : 'До ' + fmtNb(b) + ': ' + n + ' ' + plural(n, 'пример', 'примера', 'примеров') + '. ';
      var r = D.createElement('button'); r.type = 'button'; r.textContent = 'Показать все'; r.addEventListener('click', function () { apply(0); });
      state.appendChild(t); state.appendChild(r);
      arrows();
    }
    chips.forEach(function (c) {
      c.setAttribute('role', 'button'); c.setAttribute('aria-pressed', 'false');
      c.addEventListener('click', function (e) { e.preventDefault(); var b = num(c.getAttribute('data-budget')); apply(heroBudget === b ? 0 : b); });
      c.addEventListener('keydown', function (e) { if (e.key === ' ') { e.preventDefault(); c.click(); } });
    });
    function openSheet() {
      lastFocus = D.activeElement; pending = heroBudget;
      opts.forEach(function (o) { o.classList.toggle('is-on', num(o.getAttribute('data-budget')) === pending); o.setAttribute('aria-pressed', num(o.getAttribute('data-budget')) === pending ? 'true' : 'false'); });
      own.value = pending && !opts.some(function (o) { return num(o.getAttribute('data-budget')) === pending; }) ? pending : '';
      sheet.hidden = false; cta.setAttribute('aria-expanded', 'true');
      if (!DESK.matches) lock('sheet', true);
      setTimeout(function () { (DESK.matches ? own : (opts[0] || own)).focus(); }, 40);
    }
    function closeSheet(back) {
      if (sheet.hidden) return;
      sheet.hidden = true; cta.setAttribute('aria-expanded', 'false'); lock('sheet', false);
      if (back !== false && lastFocus && lastFocus.focus) lastFocus.focus();
    }
    cta.setAttribute('aria-expanded', 'false'); cta.setAttribute('aria-controls', 'budget');
    cta.addEventListener('click', function (e) { e.preventDefault(); if (sheet.hidden) openSheet(); else closeSheet(); });
    opts.forEach(function (o) {
      o.addEventListener('click', function () {
        pending = num(o.getAttribute('data-budget')); own.value = '';
        opts.forEach(function (x) { x.classList.toggle('is-on', x === o); x.setAttribute('aria-pressed', x === o ? 'true' : 'false'); });
      });
    });
    own.addEventListener('input', function () { pending = num(own.value); opts.forEach(function (x) { x.classList.remove('is-on'); x.setAttribute('aria-pressed', 'false'); }); });
    own.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); show.click(); } });
    show.addEventListener('click', function () {
      var b = pending; if (b && b < 300) b = 300;
      closeSheet(false); apply(b);
      var target = $('.shelf'); if (target && !DESK.matches) target.scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'start' });
      cta.focus({ preventScroll: true });
    });
    if (reset) reset.addEventListener('click', function () { closeSheet(); apply(0); });
    sx.addEventListener('click', function () { closeSheet(); });
    sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
    D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
    D.addEventListener('pointerdown', function (e) { if (DESK.matches && !sheet.hidden && !sheet.contains(e.target) && !cta.contains(e.target)) closeSheet(false); });
    $$('.js-order', sheet).forEach(function (a) { a.addEventListener('click', function () { a.setAttribute('data-item', pending ? 'podbor-' + pending : 'podbor'); closeSheet(false); }, true); });
  })();

  /* ---------- сколько роз: Dragonfly ---------- */
  (function () {
    var rs = $('.rs'); if (!rs) return;
    var btn = $('.rs__btn', rs), own = $('#df-own'), out = $('.rs__total--own', rs);
    var price = STEMS['roza-dragonfly'] ? STEMS['roza-dragonfly'].p : 260;
    var set = function (q) { btn.setAttribute('data-item', 'roza-dragonfly-' + q); };
    var hint = $('#df-hint'), say = function (s) { hint.textContent = s; hint.hidden = !s; };
    $$('input[name="df-q"]', rs).forEach(function (r) { r.addEventListener('change', function () { rs.classList.remove('is-own'); own.value = ''; say(''); set(r.value); }); });
    // большое фото с биркой - тот же заказ, что и кнопка: с выбранным сейчас количеством
    var stage = $('.rs__stage', rs); if (stage) stage.addEventListener('click', function () { btn.click(); });
    own.addEventListener('input', function () {
      var n = num(own.value), q = Math.min(301, n);
      say(own.value === '' && !own.validity.badInput ? '' : !n ? 'Укажите количество от 1' : n > 301 ? 'В расчёте до 301 розы. Если нужно больше, напишите флористу' : '');
      if (!q) { rs.classList.remove('is-own'); var c = $('input[name="df-q"]:checked', rs); set(c ? c.value : 7); return; }
      rs.classList.add('is-own'); out.hidden = false;
      out.innerHTML = '<span></span> - <b></b>';
      out.firstChild.textContent = q + ' ' + plural(q, 'роза', 'розы', 'роз'); out.lastChild.textContent = fmtNb(q * price);
      set(q);
    });
  })();

  /* ---------- ромашки ---------- */
  (function () {
    var btn = $('.dz__btn'); if (!btn) return;
    $$('.dz__r').forEach(function (r) { r.addEventListener('change', function () { btn.setAttribute('data-item', 'post-465-' + r.value); }); });
    // большое фото ромашек - заказ выбранного варианта (его цена и фото)
    var fr = $('.dz__frame'); if (fr) fr.addEventListener('click', function () { btn.click(); });
  })();

  /* ---------- каталог: бюджет и настроение ---------- */
  (function () {
    var grid = $('#cat-grid'); if (!grid) return;
    var cards = $$('.card', grid), eds = $$('.ed', grid), state = $('#cat-state'), empty = $('#cat-empty');
    var budgetChips = $$('[data-f^="do-"]'), moodChips = $$('[data-f^="m-"]');
    var ownBtn = $('#flt-own-btn'), ownBox = $('#flt-ownbox'), own = $('#flt-own'), ownGo = $('#flt-own-go');
    var q = new URLSearchParams(location.search);
    var B = num(q.get('do')), M = /^(soft|bright|deep)$/.test(q.get('m') || '') ? q.get('m') : '';
    var MOOD = { soft: 'нежные', bright: 'яркие', deep: 'глубокие' };
    function apply(first) {
      var n = 0;
      flip(cards.concat(eds), function () {
        cards.forEach(function (c) { var ok = (!B || num(c.getAttribute('data-price')) <= B) && (!M || c.getAttribute('data-mood') === M); c.hidden = !ok; if (ok) n++; });
        eds.forEach(function (e) { e.hidden = !!(B || M); });
      });
      budgetChips.forEach(function (c) { var on = c.getAttribute('data-f') === 'do-' + B || (!B && c.getAttribute('data-f') === 'do-0'); c.classList.toggle('is-on', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      moodChips.forEach(function (c) { var on = c.getAttribute('data-f') === 'm-' + (M || 'all'); c.classList.toggle('is-on', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      var isPreset = !B || budgetChips.some(function (c) { return c.getAttribute('data-f') === 'do-' + B; });
      ownBtn.textContent = isPreset ? 'Своя сумма' : 'До ' + fmtNb(B);
      ownBtn.classList.toggle('is-on', !isPreset);
      var parts = [];
      if (B) parts.push('до ' + fmtNb(B)); if (M) parts.push(MOOD[M]);
      state.textContent = '';
      var t = D.createElement('span');
      t.textContent = n ? (parts.length ? 'Работы ' + parts.join(', ') + ': ' + n + '. ' : 'Показано ' + n + ' ' + plural(n, 'работа', 'работы', 'работ')) : 'Таких работ в каталоге нет. ';
      state.appendChild(t);
      if (parts.length) { var r = D.createElement('button'); r.type = 'button'; r.textContent = 'Сбросить фильтры'; r.addEventListener('click', function () { B = 0; M = ''; apply(); }); state.appendChild(r); }
      empty.hidden = !!n;
      if (!n) {
        $('p', empty).textContent = B ? 'Примеров до ' + fmtNb(B) + (M ? ' в настроении "' + MOOD[M] + '"' : '') + ' нет. Флорист соберёт букет на вашу сумму.' : 'Примеров в этом настроении нет. Опишите пожелания флористу.';
        $('.js-order', empty).setAttribute('data-item', B ? 'podbor-' + B : 'podbor');
      }
      var u = new URL(location.href);
      if (B) u.searchParams.set('do', B); else u.searchParams.delete('do');
      if (M) u.searchParams.set('m', M); else u.searchParams.delete('m');
      if (!first) history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    }
    budgetChips.forEach(function (c) { c.addEventListener('click', function () { B = num(c.getAttribute('data-f').slice(3)); apply(); }); });
    moodChips.forEach(function (c) { c.addEventListener('click', function () { var m = c.getAttribute('data-f').slice(2); M = m === 'all' ? '' : m; apply(); }); });
    ownBtn.addEventListener('click', function () { var o = ownBox.hidden; ownBox.hidden = !o; ownBtn.setAttribute('aria-expanded', o ? 'true' : 'false'); if (o) own.focus(); });
    var go = function () { var b = num(own.value); if (!b) return; B = Math.max(300, b); ownBox.hidden = true; ownBtn.setAttribute('aria-expanded', 'false'); apply(); ownBtn.focus(); };
    ownGo.addEventListener('click', go);
    own.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    apply(true);
  })();

  /* ---------- поштучно: расчёт по одной записи ---------- */
  var calcState = null;
  (function () {
    var box = $('[data-qa="stems-calc"]'); if (!box) return;
    var name = $('#calc-name'), unit = $('#calc-unit'), total = $('#calc-total'), src = $('#calc-src'), order = $('#calc-order'), own = $('#calc-own');
    var qs = $$('.calc__q .qchip[data-q]');
    calcState = { id: ($('input[name="stem"]:checked') || {}).value, q: 9 };
    function render() {
      var s = STEMS[calcState.id]; if (!s) return;
      name.textContent = s.n + (s.l ? ', ' + s.l : '');
      unit.textContent = fmtNb(s.p) + ' за ' + (s.u === 'ветка' ? 'ветку' : s.u || 'стебель');
      var w = s.u === 'ветка' ? plural(calcState.q, 'ветка', 'ветки', 'веток') : plural(calcState.q, 'стебель', 'стебля', 'стеблей');
      total.innerHTML = '<span></span> <b></b>';
      total.firstChild.textContent = calcState.q + ' ' + w; total.lastChild.textContent = fmtNb(calcState.q * s.p);
      src.textContent = 'Примерная стоимость';
      order.setAttribute('data-item', calcState.id + '-' + calcState.q);
    }
    $$('input[name="stem"]').forEach(function (r) { r.addEventListener('change', function () { calcState.id = r.value; render(); if (!DESK.matches) { $('#calc-sum').scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'nearest' }); } }); });
    qs.forEach(function (b) { b.addEventListener('click', function () { calcState.q = num(b.getAttribute('data-q')); own.value = ''; hint.hidden = true; qs.forEach(function (x) { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); render(); }); });
    var hint = $('#calc-hint'), say = function (s) { hint.textContent = s; hint.hidden = !s; };
    own.addEventListener('input', function () { var n = num(own.value), q = Math.min(501, n);
      say(own.value === '' && !own.validity.badInput ? '' : !n ? 'Укажите количество от 1' : n > 501 ? 'В расчёте до 501 стебля. Если нужно больше, напишите флористу' : '');
      if (!q) return; calcState.q = q; qs.forEach(function (x) { x.classList.remove('is-on'); x.setAttribute('aria-pressed', 'false'); }); render(); });
    render();
    // фото первого экрана: выбирает свой сорт в расчёте, якорь ведёт к расчёту
    $$('[data-stem]').forEach(function (a) { a.addEventListener('click', function () { var r = $('#st-' + a.getAttribute('data-stem')); if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } }); });
  })();

  /* ---------- копирование: Clipboard API, запасной путь, иначе честный отказ ---------- */
  function copyText(text) {
    var legacy = function () {
      var ta = D.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '-200px'; ta.style.opacity = '0';
      D.body.appendChild(ta); ta.select();
      var ok = false; try { ok = D.execCommand('copy'); } catch (e) { ok = false; }
      D.body.removeChild(ta); return ok;
    };
    if (navigator.clipboard && W.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacy(); });
    }
    return Promise.resolve(legacy());
  }
  $$('.js-copy').forEach(function (b) {
    if (b.closest('.op')) return;
    b.addEventListener('click', function () {
      var old = b.lastChild.textContent;
      copyText(b.getAttribute('data-copy')).then(function (ok) { b.lastChild.textContent = ok ? 'Номер скопирован' : 'Не скопировалось, наберите вручную'; b.classList.toggle('is-ok', ok); b.classList.toggle('is-err', !ok); setTimeout(function () { b.lastChild.textContent = old; }, 2600); });
    });
  });

  /* ---------- панель заказа ---------- */
  (function () {
    var op = $('#order'); if (!op) return;
    var sheet = $('.op__sheet', op), ph = $('#op-ph'), img = (function () { var i = D.createElement('img'); i.width = 120; i.height = 160; i.decoding = 'async'; return i; })(), nm = $('#op-name'), pr = $('#op-price'), st = $('#op-st');
    var msg = $('#op-msg'), date = $('#op-date'), time = $('#op-time'), addr = $('#op-addr'), card = $('#op-card'), wish = $('#op-wish');
    var addrWrap = $('.op__addr', op), pickup = $('#op-pickup'), modes = $$('.seg__b', op), status = $('#op-status');
    var vk = $('[data-qa="send-vk"]', op), hint = $('#op-hint'), vk2 = $('#op-vk2');
    var simWrap = $('#op-sim-wrap'), simBtn = $('#op-sim'), simBox = $('#op-simbox'), simOwn = $('#op-sim-own');
    // открытка: в обычном заказе поле стоит перед пожеланиями, в свадебном скрыто и открывается кнопкой после пожеланий
    var cardFld = $('#op-card-fld'), wishFld = $('.op__wish', op), addCard = $('#op-addcard');
    var cur = null, mode = 'delivery', opened = false, pushed = false, lastFocus = null;
    // дата по умолчанию не подставляется: человек выбирает сам
    var today = new Date(); date.min = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');

    function resolve(id) {
      var it = ITEMS[id];
      if (it) return { id: id, kind: it.k, t: it.t, p: it.p, img: it.img, q: it.q };
      var m;
      if ((m = /^pohozhiy-(.+)-(\d+)$/.exec(id)) && ITEMS[m[1]]) { var b = ITEMS[m[1]]; return { id: id, kind: 'similar', base: m[1], t: b.t, p: b.p, img: b.img, budget: +m[2] }; }
      if ((m = /^podbor(?:-(\d+))?$/.exec(id))) return { id: id, kind: 'podbor', t: 'Подбор букета флористом', budget: m[1] ? +m[1] : heroBudget };
      if ((m = /^(.+)-(\d+)$/.exec(id)) && STEMS[m[1]]) { var s = STEMS[m[1]]; return { id: id, kind: 'stems', sid: m[1], t: s.n + (s.l ? ', ' + s.l : ''), p: s.p * +m[2], unit: s.p, q: +m[2], u: s.u, img: s.img }; }
      return null;
    }
    function dateWords(v) { var a = (v || '').split('-'); if (a.length !== 3) return ''; return (+a[2]) + ' ' + MG[+a[1] - 1]; }
    function build() {
      if (!cur) return '';
      var L = ['Здравствуйте!'];
      var c = cur;
      if (c.kind === 'work') L.push('Хочу заказать: ' + c.t + ', пример за ' + fmt(c.p) + '. Подтвердите, пожалуйста, актуальную стоимость и наличие.');
      else if (c.kind === 'daisy') L.push('Хочу ' + c.t.charAt(0).toLowerCase() + c.t.slice(1) + ', как в примере за ' + fmt(c.p) + '. Какая цена сейчас?');
      else if (c.kind === 'similar') L.push('Хочу похожий букет на "' + c.t + '" (пример за ' + fmt(c.p) + ') в бюджет до ' + fmt(c.budget) + '.');
      else if (c.kind === 'podbor') L.push(c.budget ? 'Хочу букет на сумму до ' + fmt(c.budget) + '. Подберите, пожалуйста, что есть в салоне.' : 'Помогите, пожалуйста, подобрать букет.');
      else if (c.kind === 'stems') L.push('Хочу заказать поштучно: ' + c.t + ', ' + c.q + ' шт. Примерно ' + fmt(c.p) + ' (' + fmt(c.unit) + ' за ' + (c.u === 'ветка' ? 'ветку' : c.u || 'стебель') + '). Подтвердите, пожалуйста, наличие и стоимость с упаковкой.');
      else if (c.kind === 'wedding') L.push(c.img ? 'Хочу обсудить свадебный букет, похожий на пример с сайта (' + c.t.toLowerCase() + ').' : 'Хочу обсудить свадебный букет.');
      else if (c.kind === 'plant') L.push('Интересует ' + c.t.toLowerCase() + ', пример за ' + fmt(c.p) + '. Есть ли сейчас в салоне и какая цена сейчас?');
      // r27: ссылка на фото выбранной работы, чтобы флорист видел, что выбрали (адрес берётся от текущего сайта)
      if (c.img) { try { L.push('Фото: ' + new URL(c.img, location.href).href); } catch (e) {} }
      var dw = dateWords(date.value), tw = time.value ? 'к ' + time.value : '';
      var when = [dw, tw].filter(Boolean).join(', ');
      if (c.kind === 'wedding') { if (dw) L.push('Дата свадьбы: ' + dw + '.'); }
      else if (mode === 'delivery') {
        L.push('Доставка по Тамбову' + (when ? ': ' + when : '') + '.');
        if (addr.value.trim()) L.push('Адрес: ' + addr.value.trim());
      } else L.push('Заберу в салоне на Чичерина, 50А к1' + (when ? ': ' + when : '') + '.');
      if (!cardFld.hidden && card.value.trim()) L.push('Открытка: "' + card.value.trim().replace(/["«»]/g, '') + '"');
      if (wish.value.trim()) L.push('Пожелания: ' + wish.value.trim());
      if (c.kind !== 'wedding' && mode === 'delivery') { L.push('Сколько будет стоить доставка?'); L.push('Можно увидеть фото букета перед отправкой?'); }
      return L.join('\n');
    }
    // поле сообщения по высоте текста: без пустого хвоста под черновиком, путь до кнопок короче
    function fit() { msg.style.height = 'auto'; msg.style.height = (msg.scrollHeight + 2) + 'px'; }
    function refresh() { msg.value = build(); fit(); }
    function setMode(m) {
      mode = m;
      modes.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-mode') === m ? 'true' : 'false'); });
      addrWrap.hidden = m !== 'delivery'; pickup.hidden = m !== 'pickup';
      refresh();
    }
    function show(c) {
      cur = c; remember(c.id);
      if (c.img) { img.src = c.img; img.alt = c.t; if (!img.parentNode) ph.appendChild(img); } else if (img.parentNode) { ph.removeChild(img); }
      nm.textContent = c.kind === 'similar' ? 'Похожий на: ' + c.t : c.t;
      pr.textContent = c.kind === 'similar' ? 'бюджет до ' + fmt(c.budget) : c.kind === 'podbor' ? (c.budget ? 'до ' + fmt(c.budget) : '') : c.p ? fmt(c.p) : '';
      st.textContent = c.kind === 'work' || c.kind === 'daisy' || c.kind === 'plant' ? '' : c.kind === 'similar' ? 'Пример за ' + fmt(c.p) : c.kind === 'stems' ? c.q + ' шт по ' + fmt(c.unit) : c.kind === 'wedding' ? 'Цена по запросу' : 'Без примера: опишите пожелания';
      simWrap.hidden = !(c.kind === 'work' || c.kind === 'similar');
      simBox.hidden = true; simBtn.setAttribute('aria-expanded', 'false');
      $$('[data-sim]', simBox).forEach(function (b) { b.classList.toggle('is-on', c.kind === 'similar' && +b.getAttribute('data-sim') === c.budget); });
      $('.fld span', addrWrap).textContent = 'Адрес доставки';
      var dl = date.closest('.fld').firstElementChild; dl.textContent = c.kind === 'wedding' ? 'Дата свадьбы' : 'Дата';
      $('.op__mode', op).hidden = c.kind === 'wedding';
      time.closest('.fld').hidden = c.kind === 'wedding';
      var wed = c.kind === 'wedding';
      if (wed) { addCard.parentNode.insertBefore(cardFld, addCard.nextSibling); } else { wishFld.parentNode.insertBefore(cardFld, wishFld); }
      card.placeholder = wed ? 'Ваш текст' : 'Например: С днём рождения!';
      wish.placeholder = wed ? 'Цвета, стиль, что точно не нужно' : 'Цвета, повод, что точно не нужно';
      var cardOn = !wed || !!card.value.trim();
      cardFld.hidden = !cardOn; addCard.hidden = cardOn; addCard.setAttribute('aria-expanded', cardOn ? 'true' : 'false');
      if (wed) { addrWrap.hidden = true; pickup.hidden = true; } else setMode(mode);
      status.textContent = ''; status.classList.remove('is-err', 'is-ok'); hint.hidden = false; vk2.hidden = true;
      refresh();
    }
    function open(id, how) {
      var c = resolve(id); if (!c) return false;
      show(c);
      // v9.1: запись истории - до блокировки прокрутки, как у меню. Иначе браузер запоминал для исходной записи позицию 0
      // (страница под блокировкой) и после закрытия панели ("Назад" из close) возвращал её в самый верх
      var h = '#zakaz-' + id;
      if (how === 'push') { history.pushState({ zakaz: id }, '', location.pathname + location.search + h); pushed = true; }
      else if (how === 'replace') history.replaceState({ zakaz: id }, '', location.pathname + location.search + h);
      if (!opened) {
        lastFocus = D.activeElement;
        op.hidden = false; opened = true; lock('order', true);
        setTimeout(function () { sheet.focus({ preventScroll: true }); }, 20);
      }
      fit(); // высота черновика считается, когда панель уже видна
      return true;
    }
    function close(fromPop) {
      if (!opened) return;
      op.hidden = true; opened = false; lock('order', false);
      if (!fromPop) {
        if (pushed && history.state && history.state.zakaz) { pushed = false; history.back(); }
        else history.replaceState(null, '', location.pathname + location.search);
      }
      pushed = false;
      if (lastFocus && lastFocus.focus && D.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    }
    D.addEventListener('click', function (e) {
      var a = e.target.closest('[data-item]');
      if (!a || a.closest('.op') || e.defaultPrevented) return;
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var id = a.getAttribute('data-item'), dm = a.getAttribute('data-mode');
      if (resolve(id)) { e.preventDefault(); if (dm === 'pickup' || dm === 'delivery') { mode = dm; save(); } open(id, 'push'); }
    });
    $$('[data-close]', op).forEach(function (b) { b.addEventListener('click', function () { close(false); }); });
    D.addEventListener('keydown', function (e) {
      if (!opened) return;
      if (e.key === 'Escape') { e.preventDefault(); close(false); }
      if (e.key === 'Tab') {
        var f = $$('a[href], button:not([disabled]), input:not([disabled]), textarea, [tabindex="0"]', sheet).filter(function (x) { return x.offsetParent !== null; });
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (D.activeElement === first || D.activeElement === sheet)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && D.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    W.addEventListener('popstate', function () {
      var m = /^#zakaz-(.+)$/.exec(location.hash);
      if (m && resolve(decodeURIComponent(m[1]))) { open(decodeURIComponent(m[1])); pushed = false; }
      else close(true);
    });
    modes.forEach(function (b) { b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); }); });
    var KEY = 'cv-order', F = { date: date, time: time, addr: addr, card: card, wish: wish };
    function save() { try { var o = { mode: mode }; for (var k in F) o[k] = F[k].value; sessionStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
    try { var sv = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (sv) { for (var k2 in F) if (sv[k2]) F[k2].value = sv[k2]; if (sv.mode === 'pickup' || sv.mode === 'delivery') mode = sv.mode; } } catch (e) {}
    W.addEventListener('pagehide', save);
    // v9, страница доставки: выбор "Доставка" или "Самовывоз" на первом экране. Сохраняется в черновике вкладки, поэтому заказ
    // с этой страницы и после перехода в каталог открывается уже с этим способом получения
    var rcvSet = $$('[data-rcv-set]');
    function rcv(m, store) {
      rcvSet.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-rcv-set') === m ? 'true' : 'false'); });
      $$('[data-rcv-note]').forEach(function (n) { n.hidden = n.getAttribute('data-rcv-note') !== m; });
      $$('[data-rcv-text]').forEach(function (n) { n.hidden = n.getAttribute('data-rcv-text') !== m; });
      $$('[data-rcv]').forEach(function (a) { a.setAttribute('data-mode', m); });
      if (store) { mode = m; save(); }
    }
    if (rcvSet.length) {
      rcv(mode, false);
      rcvSet.forEach(function (b) { b.addEventListener('click', function () { rcv(b.getAttribute('data-rcv-set'), true); }); });
      $$('[data-rcv-link]').forEach(function (a) { a.addEventListener('click', save); });
    }
    // подсказка о кнопках связи ниже: видна, пока блок кнопок не на экране
    var jump = $('#op-jump'), sendBox = $('#op-send');
    jump.addEventListener('click', function (e) { e.preventDefault(); sendBox.scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'end' }); });
    if ('IntersectionObserver' in W) new IntersectionObserver(function (en) { jump.classList.toggle('is-off', en[0].isIntersecting); }, { root: null }).observe(sendBox);
    addCard.addEventListener('click', function () { cardFld.hidden = false; addCard.hidden = true; addCard.setAttribute('aria-expanded', 'true'); card.focus(); refresh(); });
    W.addEventListener('resize', function () { if (cur) fit(); });
    [date, time, addr, card, wish].forEach(function (f) { f.addEventListener('input', save); f.addEventListener('change', save); });
    [date, time, addr, card, wish].forEach(function (f) { f.addEventListener('input', refresh); f.addEventListener('change', refresh); });
    // похожий в мой бюджет
    simBtn.addEventListener('click', function () { var o = simBox.hidden; simBox.hidden = !o; simBtn.setAttribute('aria-expanded', o ? 'true' : 'false'); });
    var toSimilar = function (b) {
      if (!cur || !b) return;
      var base = cur.kind === 'similar' ? cur.base : cur.id;
      var id = 'pohozhiy-' + base + '-' + b;
      show(resolve(id)); history.replaceState({ zakaz: id }, '', location.pathname + location.search + '#zakaz-' + id);
      simBox.hidden = false; simBtn.setAttribute('aria-expanded', 'true');
    };
    $$('[data-sim]', simBox).forEach(function (b) { b.addEventListener('click', function () { toSimilar(+b.getAttribute('data-sim')); }); });
    simOwn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); toSimilar(Math.max(300, num(simOwn.value))); } });
    simOwn.addEventListener('change', function () { if (num(simOwn.value)) toSimilar(Math.max(300, num(simOwn.value))); });
    // отправка
    function say(text, warn) { status.textContent = text; status.classList.toggle('is-err', !!warn); status.classList.toggle('is-ok', !warn && !!text); }
    // ВКонтакте не принимает текст по ссылке: заказ копируется, чат открывается ссылкой (без JS она тоже ведёт в чат)
    function manual() { hint.hidden = true; vk2.hidden = false; msg.focus(); msg.select(); say('Скопировать не получилось. Текст заказа выделен в поле выше: скопируйте его вручную и вставьте в чат.', true); }
    vk.addEventListener('click', function () {
      refresh();
      copyText(msg.value).then(function (ok) { if (ok) { hint.hidden = true; vk2.hidden = true; say('Текст заказа скопирован. Вставьте его в сообщение флористу.'); } else manual(); });
    });
    // прямая ссылка и перезагрузка: панель открывается по адресу. Старая ссылка на работу, которой больше нет: адрес без хэша и пояснение
    var m0 = /^#zakaz-(.+)$/.exec(location.hash);
    if (m0) {
      var id0 = decodeURIComponent(m0[1]);
      if (!open(id0, 'replace')) {
        history.replaceState(null, '', location.pathname + location.search);
        var home = (D.querySelector('[data-qa="logo"]') || {}).href || location.href;
        notice('Этой работы уже нет на сайте. Посмотрите другие букеты с ценами.', 'Смотреть букеты', function () { location.href = new URL('bukety/', home).href; });
      }
    } else {
      // v7 (TV6-16): выбор, сохранённый на устройстве (24 часа), показываем один раз за вкладку - после возврата из ВК видно, что было выбрано
      var rid = recall(), rc = rid && resolve(rid), seen = true;
      try { seen = sessionStorage.getItem('cv-choice-shown') === '1'; sessionStorage.setItem('cv-choice-shown', '1'); } catch (e) {}
      if (rc && !seen) notice('Вы выбирали: ' + label(rc) + '.', 'Открыть заказ', function () { open(rid, 'push'); }, true);
    }
    function label(c) {
      if (c.kind === 'stems') return c.t + ', ' + c.q + ' шт, примерно ' + fmt(c.p);
      if (c.kind === 'similar') return 'похожий на "' + c.t + '" в бюджет до ' + fmt(c.budget);
      if (c.kind === 'podbor') return 'подбор букета флористом' + (c.budget ? ' на сумму до ' + fmt(c.budget) : '');
      return c.t + (c.p ? ', пример за ' + fmt(c.p) : '');
    }
  })();

  /* ---------- строка-напоминание под шапкой (выбор с прошлого визита, устаревшая ссылка) ---------- */
  function notice(text, go, act, closable) {
    var main = D.querySelector('main'); if (!main) return;
    var n = D.createElement('div'); n.className = 'notice'; n.setAttribute('role', 'status');
    n.innerHTML = '<div class="wrap notice__in"><p class="notice__t"></p><button type="button" class="notice__go"></button></div>';
    $('.notice__t', n).textContent = text; var g = $('.notice__go', n); g.textContent = go;
    g.addEventListener('click', function () { n.remove(); act(); });
    if (closable) {
      var x = D.createElement('button'); x.type = 'button'; x.className = 'notice__x'; x.setAttribute('aria-label', 'Скрыть и забыть выбор'); x.textContent = '\u00d7';
      x.addEventListener('click', function () { n.remove(); forget(); }); $('.notice__in', n).appendChild(x);
    }
    main.insertBefore(n, main.firstChild);
  }
})();
