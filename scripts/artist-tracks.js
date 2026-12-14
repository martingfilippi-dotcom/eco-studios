/* Temas de cada artista: cuadricula de portadas y, al abrir un tema, enlaces a las plataformas.
   Datos: data/tracks.json (generado por scripts/build_tracks.py). Todo el texto se escribe con
   textContent y las imagenes solo se aceptan por https desde mzstatic.com (portadas de Apple Music). */
(function () {
  'use strict';
  var section = document.getElementById('temas');
  var grid = section && section.querySelector('.track-grid');
  var dialog = document.getElementById('track-dialog');
  if (!section || !grid || !dialog) return;

  var match = window.location.pathname.match(/\/artistas\/([^/]+)\/?/);
  var slug = match && match[1];
  if (!slug) return;
  var artistName = (document.querySelector('h1') || {}).textContent || slug;
  var VISIBLE = 12;

  function safeCover(url) {
    try {
      var u = new URL(url);
      return u.protocol === 'https:' && /(^|\.)mzstatic\.com$/.test(u.hostname) ? u.href : '';
    } catch (e) { return ''; }
  }
  function safeLink(url, hosts) {
    try {
      var u = new URL(url);
      return u.protocol === 'https:' && hosts.some(function (h) { return u.hostname === h || u.hostname.endsWith('.' + h); }) ? u.href : '';
    } catch (e) { return ''; }
  }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  function q(track) { return encodeURIComponent(artistName + ' ' + track.title); }

  function platforms(track) {
    var apple = safeLink(track.apple, ['music.apple.com']);
    var deezer = safeLink(track.deezer, ['deezer.com']);
    var list = [];
    if (apple) list.push({ label: 'Apple Music', href: apple });
    list.push({ label: 'Spotify', href: 'https://open.spotify.com/search/' + q(track), search: true });
    list.push(deezer ? { label: 'Deezer', href: deezer } : { label: 'Deezer', href: 'https://www.deezer.com/search/' + q(track), search: true });
    list.push({ label: 'YouTube', href: 'https://www.youtube.com/results?search_query=' + q(track), search: true });
    list.push({ label: 'YouTube Music', href: 'https://music.youtube.com/search?q=' + q(track), search: true });
    return list;
  }

  function openTrack(track) {
    dialog.replaceChildren();
    var close = el('button', 'track-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Cerrar');
    close.addEventListener('click', function () { dialog.close(); });
    var head = el('div', 'track-dialog-head');
    var cover = safeCover(track.cover);
    if (cover) { var img = el('img'); img.src = cover; img.alt = 'Portada de ' + track.title; head.appendChild(img); }
    var info = el('div');
    var title = el('h3', '', track.title);
    title.id = 'track-dialog-title';
    info.appendChild(title);
    info.appendChild(el('p', '', artistName + (track.year ? ' · ' + track.year : '')));
    head.appendChild(info);
    var links = el('div', 'track-links');
    platforms(track).forEach(function (p) {
      var a = el('a', '', p.search ? 'Buscar en ' + p.label : p.label);
      a.href = p.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      links.appendChild(a);
    });
    dialog.append(close, head, links);
    dialog.showModal();
  }
  dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });

  fetch('../../data/tracks.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (data) {
      var tracks = data && data.artists && data.artists[slug];
      if (!Array.isArray(tracks) || !tracks.length) return;
      tracks.forEach(function (track) {
        if (!track || typeof track.title !== 'string') return;
        var btn = el('button', 'track');
        btn.type = 'button';
        var cover = safeCover(track.cover);
        if (cover) { var img = el('img'); img.src = cover; img.alt = ''; img.loading = 'lazy'; btn.appendChild(img); }
        btn.appendChild(el('span', 'track-title', track.title));
        if (track.year) btn.appendChild(el('span', 'track-year', track.year));
        btn.addEventListener('click', function () { openTrack(track); });
        grid.appendChild(btn);
      });
      if (!grid.children.length) return;
      if (grid.children.length > VISIBLE) {
        grid.classList.add('collapsed');
        var more = el('button', 'track-more', 'Ver todos los temas (' + grid.children.length + ')');
        more.type = 'button';
        more.addEventListener('click', function () {
          var collapsed = grid.classList.toggle('collapsed');
          more.textContent = collapsed ? 'Ver todos los temas (' + grid.children.length + ')' : 'Ver menos';
        });
        section.appendChild(more);
      }
      section.hidden = false;
    })
    .catch(function (e) { console.warn('No se pudieron cargar los temas de ' + slug, e); });
})();
