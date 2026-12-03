/* Stratvian Tax: the app launcher shared by every app (Tax Plans at /, Workpapers at /workpapers).
   Looks like Google's and Microsoft's app lists: a waffle button, then a panel of app tiles.
   Each page calls StratvianApps.html(current) where the button goes, or StratvianApps.mount(el, current).
   Who sees what:
     Tax Plans and Workpapers follow the person's App Access (user.apps).
     Admin (/admin: firm users, app access, staff scoring roster, firm settings, setup) shows to
       Owners and Admins. It is its own page, shared by every app.
     Stratvian Leadership shows to Owners (the Leadership group) and is "Soon" until it is built.
     Document Vault opens the client files in Google Drive (09_TAX VAULT) in a new tab, through
       /vault, which picks the right Drive folder for the person. Tax Compliance Dashboard is
       /dashboard. Both show to everyone with a role.
   The panel is placed with position:fixed under the button, so a sidebar that scrolls (and so
   clips anything wider than itself) can't cut it off.
   A page can set StratvianApps.beforeLeave = async () => {...} to save before switching. */
(function () {
  'use strict';
  var I = {
    planner: '<path d="M4 19V11M10 19V6M16 19v-9M22 19H2"/><path d="M4 9l6-4 6 3 5-4"/>',
    workpapers: '<path d="M7 3h8l4 4v14H7z"/><path d="M15 3v4h4M10 12h6M10 16h6"/>',
    admin: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1"/>',
    leadership: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/><circle cx="16" cy="9" r="2"/>',
    vault: '<rect x="3" y="5" width="18" height="15" rx="2"/><circle cx="12" cy="12.5" r="3.2"/><path d="M12 9.3V8M12 17v-1.3M7 20v1M17 20v1"/>',
    perf: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>',
    stratus: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
    dash: '<path d="M3 13a9 9 0 0 1 18 0"/><path d="M12 13l4-4"/><path d="M3 17h18"/><path d="M7 20h10"/>'
  };
  var APPS = [
    { key: 'planner', name: 'Tax Plans', sub: 'Projections and scenarios', url: '/', color: '#173f36' },
    { key: 'workpapers', name: 'Workpapers', sub: 'Prep, review, sign-off', url: '/workpapers', color: '#2c6e8f' },
    { key: 'perf', name: 'Performance', sub: 'Stars, streaks, quests and awards', url: '/performance', needs: 'workpapers', color: '#d08a1e' },
    { key: 'stratus', name: 'StratUs', sub: 'Benefits, onboarding and how things work', url: '/stratus', all: true, color: '#c99a2e' },
    { key: 'leadership', name: 'Stratvian Leadership', sub: 'Firm KPIs and lane results', soon: true, leaders: true, color: '#b7791f' },
    { key: 'vault', name: 'Document Vault', sub: 'Client files in Google Drive', url: '/vault', newTab: true, all: true, color: '#7a5c3e' },
    { key: 'dash', name: 'Tax Compliance Dashboard', sub: 'Where every return stands', url: '/dashboard', all: true, color: '#c1492f' },
    { key: 'admin', name: 'Admin', sub: 'Firm users, settings and setup', url: '/admin', admins: true, color: '#6a4c93' },
  ];
  var open = false;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function user() {
    var u = window.CURRENT_USER;
    if (!u && window.WP && window.WP.role) u = { role: window.WP.role(), apps: window.WP.canUsePlanner && !window.WP.canUsePlanner() ? ['workpapers'] : ['planner', 'workpapers'] };
    return u || {};
  }
  function visible() {
    var u = user(), apps = u.apps || ['planner', 'workpapers'];
    return APPS.filter(function (a) {
      if (a.all) return true;
      if (a.needs) return apps.indexOf(a.needs) >= 0;
      if (a.leaders) return u.role === 'Owner';
      if (a.admins) return u.role === 'Owner' || u.role === 'Admin';
      return apps.indexOf(a.key) >= 0;
    });
  }
  /* The Stratvian logo lockup from the brand files (Primary Logo - Gold): the mark, the STRATVIAN
     wordmark and a small tag under it. Styled by /stratvian-theme.css. */
  var MARK = '<path d="M263.35,381.37c2.4.24,3.48-4.48,4.34-8.43.43-1.75,2.86-9.56,14.03-22.16,15.82-17.25,36.25-33.32,51.17-50.87,13.04-15.33,10.5-41.36,10.86-60.85.07-3.82.05-9.32-3.83-12.12-.48-.35-1.2-.27-1.2-.27-1.29.27-3.74,2.61-4.69,3.42-16.39,14-34.81,34.04-50.34,49.66-12,12.06-34.12,31.55-39.39,47.18-4.34,12.88-4.47,27.08,3.29,38.65,1.79,2.67,13.35,15.55,15.76,15.79Z"/><path d="M378.2,368.06h0s-32.46-47.82-32.46-47.82c0,0-1.53-1.42-2.63-1.42-.99,0-1.88.46-2.46,1.17-.02.02-.03.04-.05.06,0,0-.01.02-.02.02-.07.1-.14.2-.2.3-2.83,4.28-7.51,13.02-8.72,14.96-21.51,34.49-49.81,62.84-81.22,88.44-1.93,1.57-12.22,8.85-15.53,12.15-.03.03-.05.06-.06.09-.45.41-.74,1-.74,1.66,0,1.24,1.01,2.24,2.25,2.24.04,0,.07,0,.1,0,0,0,.02,0,.03,0,55.6-1.61,101.11-33.97,141.19-68.94.54-.38.89-1.01.89-1.72,0-.45-.14-.86-.38-1.21Z"/>';
  var WORD = '<path d="M93.85,523.11l.11-14.65.82.04c1,3.73,2.19,6.67,3.56,8.81,2.59,3.96,5.85,5.94,9.77,5.94,2.73,0,4.99-.91,6.77-2.73,1.78-1.82,2.67-4.13,2.67-6.92,0-1.21-.2-2.44-.59-3.69-.39-1.25-.92-2.33-1.59-3.23-.69-.92-1.66-1.81-2.91-2.66-1.25-.85-3.16-1.93-5.72-3.23-2.26-1.14-3.99-2.09-5.19-2.87-1.2-.78-2.17-1.57-2.91-2.38-2.04-2.22-3.07-4.93-3.07-8.12,0-1.96.4-3.85,1.19-5.68.8-1.82,1.91-3.38,3.33-4.68,2.52-2.32,5.5-3.48,8.95-3.48,1.12,0,2.15.11,3.1.34.95.23,2.22.67,3.81,1.33,1.19.47,2,.78,2.42.91s.81.19,1.14.19c.83,0,1.39-.6,1.68-1.81h.82l.25,14.08h-.82c-.64-2.25-1.19-3.97-1.65-5.16-.46-1.19-1.01-2.3-1.66-3.32-1.16-1.84-2.44-3.21-3.84-4.1-1.4-.89-3.01-1.33-4.84-1.33-2.66,0-4.76.9-6.3,2.7-.64.73-1.15,1.6-1.51,2.59s-.55,1.99-.55,2.98c0,3.95,2.55,7.14,7.65,9.55l5.02,2.41c3.87,1.82,6.66,3.83,8.37,6.04,1.95,2.46,2.92,5.33,2.92,8.59,0,2.17-.44,4.25-1.32,6.23-1.24,2.76-3.09,4.89-5.56,6.39-2.47,1.5-5.38,2.25-8.73,2.25-3.07,0-6.01-.6-8.84-1.81-1.47-.64-2.35-1-2.64-1.1s-.61-.14-.96-.14c-1.14,0-1.92.57-2.35,1.7h-.82Z"/><path d="M150.92,475.94c-1.5,0-3.1.05-4.81.14-3.66.19-6.39.65-8.18,1.38-1.79.73-3.27,2-4.44,3.8-1.07,1.66-1.89,3.9-2.46,6.74l-.82-.07.64-13.09h48.23l.64,13.09-.82.07c-.64-3.29-1.65-5.78-3.01-7.47-1.37-1.69-3.36-2.9-5.97-3.64-2.21-.64-5.95-.96-11.23-.96v36.18c0,2.41.14,4.2.41,5.37.27,1.17.78,2.13,1.52,2.89.67.69,1.42,1.18,2.26,1.49.84.31,1.94.5,3.3.57v.82h-22.78v-.82c1.38-.07,2.49-.26,3.33-.57.84-.31,1.6-.8,2.26-1.49.74-.76,1.24-1.71,1.52-2.87.27-1.16.41-2.96.41-5.39v-36.18Z"/><path d="M198.91,499.56v12.56c0,2.41.14,4.2.41,5.37.27,1.17.78,2.13,1.51,2.89.64.66,1.38,1.15,2.23,1.47.84.32,1.95.51,3.33.59v.82h-22.78v-.82c1.38-.07,2.49-.27,3.33-.59.84-.32,1.59-.81,2.23-1.47.76-.76,1.27-1.71,1.53-2.87.26-1.16.39-2.96.39-5.39v-26.14c0-2.43-.13-4.23-.39-5.39-.26-1.16-.77-2.12-1.53-2.87-.64-.69-1.39-1.18-2.25-1.49-.86-.31-1.96-.5-3.32-.57v-.82h17.18c2.88,0,4.76.01,5.67.04,3.68.17,6.57.66,8.66,1.49,2.35.95,4.18,2.36,5.47,4.24,1.29,1.88,1.94,4.06,1.94,6.54,0,3.69-1.4,6.65-4.21,8.87-.86.66-1.8,1.21-2.83,1.63-1.03.43-2.42.83-4.15,1.21,1.43.59,2.48,1.21,3.17,1.84.55.5,1.05,1.12,1.5,1.86.45.74,1.13,2.06,2.03,3.95,2.11,4.33,3.71,7.49,4.79,9.49,1.08,2,1.99,3.45,2.73,4.35.59.73,1.17,1.24,1.73,1.52.56.28,1.32.47,2.3.57v.82h-11.83c-.59-1.3-.98-2.13-1.14-2.48l-2.5-5.64c-1.5-3.38-3.01-6.37-4.53-8.97-1.52-2.58-2.91-4.34-4.17-5.29-.64-.47-1.33-.81-2.07-1.01-.74-.2-1.64-.3-2.71-.3h-1.75ZM198.91,498.78h1.35c2.95,0,5.06-.17,6.33-.5,1.27-.33,2.47-1.02,3.58-2.06,2.5-2.36,3.74-5.3,3.74-8.8,0-1.87-.36-3.62-1.09-5.27-.73-1.64-1.73-3-3.01-4.06-1-.8-2.19-1.37-3.56-1.68s-3.34-.48-5.88-.48h-1.46v22.84Z"/><path d="M282.34,523.25h-23.42v-.82c2.11-.19,3.59-.54,4.42-1.06,1.47-.92,2.21-2.2,2.21-3.83,0-.97-.33-2.27-1-3.9l-.61-1.49-3.42-8.37h-15.68l-1.85,4.89-.89,2.2c-1.07,2.6-1.6,4.65-1.6,6.14,0,.88.2,1.69.59,2.45s.92,1.37,1.59,1.84c.93.64,2.11,1.02,3.56,1.14v.82h-15.97v-.82c1.26-.07,2.36-.38,3.31-.92.95-.54,1.88-1.42,2.78-2.62.76-.97,1.5-2.22,2.23-3.74.72-1.53,1.68-3.81,2.87-6.86l13.05-33.45h2.03l15.51,37.28c1.16,2.81,2.09,4.82,2.78,6.03.69,1.21,1.44,2.12,2.25,2.73.57.43,1.22.75,1.96.98.74.23,1.84.42,3.31.59v.82ZM259.95,502.33l-7.49-18.37-7.06,18.37h14.54Z"/><path d="M304.41,475.94c-1.5,0-3.1.05-4.81.14-3.66.19-6.39.65-8.18,1.38-1.79.73-3.27,2-4.44,3.8-1.07,1.66-1.89,3.9-2.46,6.74l-.82-.07.64-13.09h48.23l.64,13.09-.82.07c-.64-3.29-1.65-5.78-3.01-7.47-1.37-1.69-3.36-2.9-5.97-3.64-2.21-.64-5.95-.96-11.23-.96v36.18c0,2.41.14,4.2.41,5.37.27,1.17.78,2.13,1.52,2.89.67.69,1.42,1.18,2.26,1.49.84.31,1.94.5,3.3.57v.82h-22.78v-.82c1.38-.07,2.49-.26,3.33-.57.84-.31,1.6-.8,2.26-1.49.74-.76,1.24-1.71,1.52-2.87.27-1.16.41-2.96.41-5.39v-36.18Z"/><path d="M334.15,474.84h23.53v.82c-1.78.17-3.07.44-3.85.82-.74.35-1.33.9-1.78,1.65-.45.75-.68,1.56-.68,2.43,0,.62.06,1.16.18,1.63.12.47.48,1.5,1.07,3.09l10.55,28.55,10.23-25.04c1.43-3.52,2.14-6.09,2.14-7.7,0-.9-.14-1.74-.43-2.52s-.67-1.38-1.14-1.81c-.48-.4-1-.69-1.57-.85-.57-.17-1.31-.25-2.21-.25v-.82h15.86v.82c-1.31.12-2.44.44-3.4.96-.96.52-1.88,1.31-2.76,2.38-.59.76-1.22,1.79-1.87,3.1s-1.55,3.34-2.69,6.08l-14.62,35.08h-1.5l-14.19-36.25c-1.85-4.75-3.34-7.77-4.46-9.04-.71-.8-1.59-1.39-2.62-1.76-1.03-.37-2.3-.55-3.8-.55v-.82Z"/><path d="M411.19,474.84v.82c-1.35.07-2.45.26-3.3.57-.84.31-1.6.8-2.26,1.49-.93.95-1.5,2.26-1.71,3.94-.14,1.25-.21,2.7-.21,4.33v26.14c0,1.96.09,3.51.29,4.65.19,1.13.5,2.05.93,2.73.62.95,1.41,1.65,2.39,2.11s2.27.74,3.89.83v.82h-22.78v-.82c1.38-.07,2.49-.27,3.33-.59.84-.32,1.59-.81,2.23-1.47.76-.76,1.27-1.71,1.53-2.87.26-1.16.39-2.96.39-5.39v-26.14c0-2.43-.13-4.23-.39-5.39-.26-1.16-.77-2.12-1.53-2.87-.64-.69-1.39-1.18-2.25-1.49-.86-.31-1.96-.5-3.31-.57v-.82h22.78Z"/><path d="M466.13,523.25h-23.42v-.82c2.11-.19,3.59-.54,4.42-1.06,1.47-.92,2.21-2.2,2.21-3.83,0-.97-.33-2.27-1-3.9l-.61-1.49-3.42-8.37h-15.68l-1.85,4.89-.89,2.2c-1.07,2.6-1.6,4.65-1.6,6.14,0,.88.2,1.69.59,2.45.39.76.92,1.37,1.59,1.84.93.64,2.12,1.02,3.56,1.14v.82h-15.97v-.82c1.26-.07,2.36-.38,3.32-.92.95-.54,1.88-1.42,2.78-2.62.76-.97,1.5-2.22,2.23-3.74.72-1.53,1.68-3.81,2.87-6.86l13.05-33.45h2.03l15.51,37.28c1.16,2.81,2.09,4.82,2.78,6.03s1.44,2.12,2.25,2.73c.57.43,1.22.75,1.96.98.74.23,1.84.42,3.32.59v.82ZM443.74,502.33l-7.49-18.37-7.06,18.37h14.54Z"/><path d="M477.9,481.26v30.86c0,2.44.14,4.23.41,5.39.27,1.16.78,2.12,1.51,2.87.67.69,1.42,1.18,2.26,1.49.84.31,1.94.5,3.3.57v.82h-16.43v-.82c1.35-.07,2.45-.26,3.3-.57.84-.31,1.6-.8,2.26-1.49.74-.76,1.24-1.72,1.52-2.89.27-1.17.41-2.96.41-5.37v-26.18c0-2.39-.14-4.17-.41-5.34-.27-1.17-.78-2.13-1.52-2.89-.64-.69-1.38-1.18-2.23-1.49-.84-.31-1.96-.5-3.33-.57v-.82h13.72l28.95,36.75v-25.61c0-2.43-.14-4.23-.41-5.39-.27-1.16-.78-2.12-1.51-2.87-.67-.69-1.42-1.18-2.26-1.49-.84-.31-1.94-.5-3.3-.57v-.82h16.43v.82c-2.38,0-4.23.69-5.56,2.06-.74.76-1.24,1.72-1.52,2.89-.27,1.17-.41,2.95-.41,5.34v37.31h-1.6l-33.58-42Z"/>';
  function brand(tag) {
    return '<div class="sv-brand side-brand"><svg class="sv-mark" viewBox="232 224.5 148.5 217.5" aria-hidden="true">' + MARK + '</svg>' +
      '<div class="sv-lockup"><svg class="sv-word" viewBox="92.8 472.6 428.8 52.9" role="img" aria-label="Stratvian"><title>Stratvian</title>' + WORD + '</svg>' +
      '<span class="sv-tag">' + esc(tag || 'Tax') + '</span></div></div>';
  }
  function nameOf(key) { for (var i = 0; i < APPS.length; i++) if (APPS[i].key === key) return APPS[i].name; return ''; }
  function icon(a, size) { return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" aria-hidden="true">' + (I[a.key] || '') + '</svg>'; }

  function html(current) {
    var dots = '';
    for (var i = 0; i < 9; i++) dots += '<i></i>';
    var tiles = visible().map(function (a) {
      var cur = a.key === current;
      return '<button type="button" role="menuitem" class="sa-tile' + (cur ? ' cur' : '') + (a.soon ? ' soon' : '') + '" data-sa-go="' + esc(a.key) + '"' +
        (a.soon ? ' aria-disabled="true"' : '') + (cur ? ' aria-current="page"' : '') + ' title="' + esc(a.name + ': ' + (a.soon ? 'coming soon' : a.sub)) + '">' +
        '<span class="sa-ic" style="background:' + a.color + '">' + icon(a, 22) + '</span>' +
        '<span class="sa-nm">' + esc(a.name) + '</span>' +
        (a.soon ? '<span class="sa-soon">Soon</span>' : '') + '</button>';
    }).join('');
    return '<div class="sa-wrap" data-sa-wrap>' +
      '<button type="button" class="sa-btn" data-sa-toggle aria-haspopup="menu" aria-expanded="' + open + '" aria-label="Stratvian Tax apps">' +
      '<span class="sa-waffle" aria-hidden="true">' + dots + '</span>' +
      '<span class="sa-lab"><span>Apps</span><b>' + esc(nameOf(current)) + '</b></span>' +
      '<svg class="sa-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>' +
      '<div class="sa-panel" role="menu" aria-label="Stratvian Tax apps"' + (open ? '' : ' hidden') + '>' +
      '<div class="sa-head">Stratvian Tax apps</div><div class="sa-tiles">' + tiles + '</div></div></div>';
  }
  function mount(el, current) { if (el) { el.innerHTML = html(current); el.hidden = false; } }

  /* Puts the open panel just under its button, kept inside the window. */
  function place() {
    var w = document.querySelectorAll('[data-sa-wrap]');
    for (var i = 0; i < w.length; i++) {
      var m = w[i].querySelector('.sa-panel'), b = w[i].querySelector('[data-sa-toggle]');
      if (!m || !b || m.hidden) continue;
      var r = b.getBoundingClientRect(), vw = window.innerWidth || 1024, vh = window.innerHeight || 768;
      var width = Math.min(300, vw - 24);
      var left = Math.max(12, Math.min(r.left, vw - width - 12));
      var top = r.bottom + 8, room = vh - top - 12;
      if (room < 220 && r.top > room) { top = Math.max(12, r.top - 8 - Math.min(m.scrollHeight || 320, r.top - 20)); room = r.top - 20; }
      m.style.left = left + 'px'; m.style.top = top + 'px'; m.style.width = width + 'px'; m.style.maxHeight = Math.max(160, room) + 'px';
    }
  }
  function setOpen(v) {
    open = v;
    var w = document.querySelectorAll('[data-sa-wrap]');
    for (var i = 0; i < w.length; i++) {
      var m = w[i].querySelector('.sa-panel'), b = w[i].querySelector('[data-sa-toggle]');
      if (m) m.hidden = !v; if (b) b.setAttribute('aria-expanded', String(v));
    }
    if (v) place();
  }
  function atUrl(url) {
    var here = location.pathname.replace(/\/+$/, '') || '/', there = String(url).replace(/\/+$/, '') || '/';
    return here === there || (there !== '/' && here.slice(-there.length) === there);
  }
  async function go(key) {
    var a = APPS.filter(function (x) { return x.key === key; })[0];
    if (!a || a.soon) return;
    setOpen(false);
    if (a.newTab) { window.open(a.url, '_blank', 'noopener'); return; }
    if (atUrl(a.url)) return;
    try { if (typeof window.StratvianApps.beforeLeave === 'function') await window.StratvianApps.beforeLeave(); } catch (e) { console.error(e); }
    location.href = a.url;
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-sa-toggle],[data-sa-go]') : null;
    if (t && t.hasAttribute('data-sa-toggle')) { e.preventDefault(); e.stopPropagation(); setOpen(!open); return; }
    if (t && t.hasAttribute('data-sa-go')) { e.preventDefault(); e.stopPropagation(); go(t.getAttribute('data-sa-go')); return; }
    if (open && !(e.target.closest && e.target.closest('[data-sa-wrap]'))) setOpen(false);
  }, true);
  document.addEventListener('keydown', function (e) { if (open && e.key === 'Escape') setOpen(false); });
  if (window.addEventListener) {
    window.addEventListener('resize', function () { if (open) place(); });
    window.addEventListener('scroll', function () { if (open) place(); }, true);
  }

  var css = '.sa-wrap{position:relative;margin:10px 0 4px}' +
    '.sa-btn{width:100%;display:flex;align-items:center;gap:10px;min-height:46px;padding:6px 10px 6px 8px;border:1px solid #e2e8e3;border-radius:10px;background:#fbfcfb;cursor:pointer;text-align:left;font-family:Inter,system-ui,sans-serif;color:#1b2a24}' +
    '.sa-btn:hover,.sa-btn[aria-expanded="true"]{border-color:#173f36;background:#fff}' +
    '.sa-waffle{display:grid;grid-template-columns:repeat(3,4px);gap:3px;padding:6px;border-radius:7px;flex:none;background:#173f36}' +
    '.sa-waffle i{width:4px;height:4px;border-radius:1px;background:#efbc47}' +
    '.sa-lab{flex:1;min-width:0;display:flex;flex-direction:column}' +
    '.sa-lab span{font-size:10.5px;font-weight:700;color:#5f6e66}' +
    '.sa-lab b{font:700 14px "Plus Jakarta Sans",Inter,sans-serif;color:#173f36;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.sa-chev{width:14px;height:14px;flex:none;stroke:#5f6e66;fill:none;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}' +
    '.sa-btn[aria-expanded="true"] .sa-chev{transform:rotate(180deg)}' +
    '.sa-panel{position:fixed;top:60px;left:12px;z-index:1000;width:300px;max-width:calc(100vw - 24px);overflow:auto;box-sizing:border-box;background:#fff;border:1px solid #e2e8e3;border-radius:16px;box-shadow:0 2px 6px rgba(0,0,0,.08),0 16px 40px rgba(23,63,54,.18);padding:12px 10px 10px}' +
    '.sa-head{font:600 12px Inter,system-ui,sans-serif;color:#5f6e66;padding:2px 8px 10px}' +
    '.sa-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}' +
    '.sa-tile{position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;min-height:92px;padding:12px 4px 10px;border:0;border-radius:12px;background:transparent;cursor:pointer;font-family:Inter,system-ui,sans-serif;color:#1b2a24;text-align:center}' +
    '.sa-tile:hover,.sa-tile:focus-visible{background:#f1f6f4;outline:none}.sa-tile.cur{background:#e7efea}' +
    '.sa-tile.soon{cursor:default}.sa-tile.soon:hover{background:transparent}.sa-tile.soon .sa-ic{opacity:.45}.sa-tile.soon .sa-nm{color:#5f6e66}' +
    '.sa-ic{display:grid;place-items:center;width:44px;height:44px;border-radius:12px;color:#fff}' +
    '.sa-ic svg{fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}' +
    '.sa-nm{font-size:12px;font-weight:600;line-height:1.25}' +
    '.sa-soon{position:absolute;top:6px;right:6px;font:700 9.5px Inter,sans-serif;color:#8a5a12;background:#fdf3e0;border-radius:20px;padding:1px 6px}';
  var st = document.createElement('style'); st.textContent = css; (document.head || document.documentElement).appendChild(st);

  window.StratvianApps = { html: html, mount: mount, brand: brand, markSvg: function () { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="232 224.5 148.5 217.5" fill="#f0bd47">' + MARK + '</svg>'; }, wordSvg: function () { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="92.8 472.6 428.8 52.9" fill="#f0bd47">' + WORD + '</svg>'; }, visible: visible, apps: APPS, beforeLeave: null };
})();
