/* KYNETIK — gedeelde scripts */
(function () {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const pad = n => String(n).padStart(2, '0');
  const clamp01 = v => Math.min(Math.max(v, 0), 1);

  /* ---------- Thema ---------- */
  const root = document.documentElement;
  // Pas als dit script draait mogen elementen verborgen starten voor de onthulling;
  // zonder JavaScript blijft alle content gewoon zichtbaar.
  root.classList.add('js');
  const metaTheme = $('meta[name="theme-color"]');
  const applyTheme = t => {
    root.setAttribute('data-theme', t);
    if (metaTheme) metaTheme.setAttribute('content', t === 'dark' ? '#121214' : '#F5F4F0');
  };
  applyTheme(root.getAttribute('data-theme') || 'light');
  const toggle = $('#themeToggle');
  if (toggle) toggle.addEventListener('click', () => {
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem('kynetik-theme', next); } catch (e) {}
  });

  $$('[data-year]').forEach(el => { el.textContent = new Date().getFullYear(); });

  /* ---------- Toestemming voor cookies ----------
     De site zelf plaatst geen tracking. Alleen video's van YouTube vragen
     toestemming, omdat YouTube eigen cookies plaatst. Keuze staat in localStorage. */
  const CONSENT_KEY = 'kynetik-consent';
  window.__kConsent = (() => { try { return JSON.parse(localStorage.getItem(CONSENT_KEY)); } catch (e) { return null; } })();
  const hasMedia = () => !!(window.__kConsent && window.__kConsent.media);
  const consentListeners = [];
  const base = (() => { const l = $('link[rel="stylesheet"][href$="styles.css"]'); return l ? l.getAttribute('href').replace('styles.css', '') : ''; })();
  function saveConsent(media) {
    const had = hasMedia();
    window.__kConsent = { v: 1, media: !!media, at: new Date().toISOString() };
    try { localStorage.setItem(CONSENT_KEY, JSON.stringify(window.__kConsent)); } catch (e) {}
    if (media) consentListeners.splice(0).forEach(fn => fn());
    else if (had) location.reload(); // al geladen video's netjes weghalen
  }
  let banner = null;
  function showBanner() {
    if (!banner) {
      banner = document.createElement('div');
      banner.className = 'cookie';
      banner.setAttribute('role', 'dialog');
      banner.setAttribute('aria-labelledby', 'cookieTitle');
      banner.innerHTML = `<p class="cookie-title" id="cookieTitle">Even over cookies</p>
        <p>We plaatsen zelf geen tracking. Alleen video's van YouTube laden pas als jij dat goed vindt, want YouTube zet eigen cookies. <a href="${base}privacy.html#cookies">Meer info</a></p>
        <div class="cookie-actions"><button type="button" class="btn btn-glass" data-consent="no">Alleen noodzakelijk</button><button type="button" class="btn btn-primary" data-consent="yes">Video's toestaan</button></div>`;
      document.body.appendChild(banner);
      banner.addEventListener('click', e => {
        const b = e.target.closest('[data-consent]');
        if (!b) return;
        banner.hidden = true;
        saveConsent(b.dataset.consent === 'yes');
      });
    }
    banner.hidden = false;
  }
  if (!window.__kConsent) showBanner();
  $$('[data-cookie-settings]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); showBanner(); banner.querySelector('button').focus(); }));

  /* ---------- Woorden in spans zetten ----------
     Loopt alle tekst in `el` af en verpakt elk woord via make(). */
  function wrapWords(el, make) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
      const parts = node.textContent.split(/(\s+)/);
      const frag = document.createDocumentFragment();
      parts.forEach(part => {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
        frag.appendChild(make(part, node.parentElement));
      });
      node.parentNode.replaceChild(frag, node);
    });
  }

  // Koppen die woord voor woord omhoog schuiven
  $$('[data-split]').forEach(el => {
    el.classList.add('split');
    let i = 0;
    wrapWords(el, (word, parent) => {
      const outer = document.createElement('span');
      outer.className = 'wd';
      const inner = document.createElement('span');
      inner.textContent = word;
      // verloop-tekst moet op het woord zelf, anders breekt background-clip
      if (parent && parent.closest('.gradient-text')) inner.className = 'gradient-text';
      inner.style.transitionDelay = (i++ * 0.06) + 's';
      outer.appendChild(inner);
      return outer;
    });
    $$('.gradient-text', el).forEach(g => { if (g.querySelector('.wd')) g.classList.remove('gradient-text'); });
  });

  // Propositie: elk woord krijgt een eigen span die oplicht
  const statement = $('.statement, .statement-plain');
  let statementWords = [];
  if (statement) {
    const text = $('.statement-text', statement);
    wrapWords(text, (word, parent) => {
      const s = document.createElement('span');
      s.className = 'w' + (parent && parent.closest('.key') ? ' key' : '');
      s.textContent = word;
      return s;
    });
    statementWords = $$('.w', text);
  }

  /* ---------- Onthullen bij scrollen ---------- */
  const revealObs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      revealObs.unobserve(e.target);
      if (e.target.matches('[data-count]')) countUp(e.target);
      $$('[data-count]', e.target).forEach(countUp);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -60px 0px' });
  $$('[data-reveal], [data-split], [data-count]').forEach(el => revealObs.observe(el));

  /* ---------- Tellende cijfers ---------- */
  function countUp(el) {
    if (el.dataset.counted) return;
    el.dataset.counted = '1';
    const target = parseFloat(el.dataset.count);
    const dec = parseInt(el.dataset.decimals || '0', 10);
    const pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
    const fmt = v => pre + v.toLocaleString('nl-NL', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suf;
    if (reduceMotion) { el.textContent = fmt(target); return; }
    const dur = 1400, t0 = performance.now();
    const step = now => {
      const p = clamp01((now - t0) / dur);
      el.textContent = fmt(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ---------- Lopende timecode (25 fps) ---------- */
  const tc = $('#timecode');
  if (tc) {
    const start = performance.now();
    const tick = now => {
      const f = Math.floor((now - start) / 40);
      tc.textContent = `${pad(Math.floor(f / 90000))}:${pad(Math.floor(f / 1500) % 60)}:${pad(Math.floor(f / 25) % 60)}:${pad(f % 25)}`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* ---------- Alle scroll-gestuurde effecten in één lus ---------- */
  const statementBar = statement && $('.statement-progress span', statement);
  const mix = $('#mix');
  const mixBar = mix && $('.mix-line span', mix);
  const stages = mix ? $$('.stage', mix) : [];
  const wall = $('#wall');
  const wallRows = wall ? $$('.wall-row', wall) : [];
  const timeline = $('#timeline');
  const playhead = $('#playhead');
  const clips = timeline ? $$('.clip', timeline) : [];

  function onScroll() {
    const vh = window.innerHeight;

    // Muur: de twee rijen schuiven tegen elkaar in
    if (wall) {
      const r = wall.getBoundingClientRect();
      const p = clamp01((vh - r.top) / (vh + r.height));
      wallRows.forEach(row => {
        const extra = row.scrollWidth - window.innerWidth;
        const shift = reduceMotion ? 0 : (+row.dataset.dir) * (p - 0.5) * Math.min(Math.max(extra, 0), 420);
        row.style.transform = `translateX(${(-extra / 2 + shift).toFixed(1)}px)`;
      });
    }

    // Propositie: aantal opgelichte woorden volgt de scroll door de sticky sectie
    if (statement && statementWords.length && !reduceMotion) {
      let p;
      if (statement.classList.contains('statement-plain')) {
        // Geen sticky sectie: de woorden lichten op terwijl de tekst van 85% naar 40% van het scherm schuift.
        const t = $('.statement-text', statement).getBoundingClientRect();
        p = clamp01((vh * 0.85 - t.top) / (vh * 0.45));
      } else {
        const r = statement.getBoundingClientRect();
        p = clamp01(-r.top / (r.height - vh) * 1.08);
      }
      const lit = Math.round(p * statementWords.length);
      statementWords.forEach((w, i) => w.classList.toggle('lit', i < lit));
      if (statementBar) statementBar.style.transform = `scaleX(${p})`;
    }

    // Mediamix: lijn vult zich, actieve fase licht op
    if (mix) {
      const r = mix.getBoundingClientRect();
      const p = clamp01((vh * 0.75 - r.top) / (r.height + vh * 0.1));
      if (mixBar) mixBar.style.transform = `scaleX(${p})`;
      const wide = window.innerWidth >= 900;
      stages.forEach((s, i) => {
        if (wide) s.classList.toggle('active', p > 0 && p >= i / stages.length);
        else s.classList.toggle('active', s.getBoundingClientRect().top < vh * 0.7);
      });
    }

    // Werkwijze: playhead over de tijdlijn
    if (timeline && playhead) {
      if (window.innerWidth < 900) clips.forEach(c => c.classList.remove('active'));
      else {
        const r = timeline.getBoundingClientRect();
        const p = clamp01((vh * 0.55 - r.top) / (vh * 0.35));
        const x = p * r.width;
        playhead.style.transform = `translateX(${x}px)`;
        clips.forEach(c => {
          const cl = c.offsetLeft, cr = cl + c.offsetWidth;
          c.classList.toggle('active', p > 0 && x >= cl && x <= cr);
        });
      }
    }
  }
  let ticking = false;
  const requestScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; onScroll(); });
  };
  window.addEventListener('scroll', requestScroll, { passive: true });
  window.addEventListener('resize', requestScroll);
  onScroll();

  /* ---------- Reels: de telefoons lopen in een lus van links naar rechts ----------
     De rij staat er twee keer in; een halve breedte opschuiven is precies een ronde.
     Snelheid ongeveer 40 px per seconde. */
  const phonesTrack = $('#phonesTrack');
  if (phonesTrack) {
    const setLoop = () => {
      const half = phonesTrack.scrollWidth / 2;
      phonesTrack.style.setProperty('--loop-dur', `${Math.max(half / 40, 20).toFixed(1)}s`);
    };
    setLoop();
    window.addEventListener('resize', setLoop);
  }

  /* ---------- Tijdcodes boven de secties lopen op tot hun waarde ---------- */
  const tcLabels = $$('.label[data-tc]');
  if (tcLabels.length && !reduceMotion) {
    const toSec = t => t.split(':').reduce((a, v) => a * 60 + (+v), 0);
    const fmtTc = sec => [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].map(pad).join(':');
    const run = el => {
      const target = toSec(el.dataset.tcTarget);
      const t0 = performance.now(), dur = 900;
      const step = now => {
        const p = clamp01((now - t0) / dur);
        el.dataset.tc = fmtTc(Math.round(target * (1 - Math.pow(1 - p, 3))));
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    const tcObs = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) { run(e.target); tcObs.unobserve(e.target); } });
    }, { threshold: 1 });
    tcLabels.forEach(el => {
      el.dataset.tcTarget = el.dataset.tc;
      if (el.getBoundingClientRect().top > window.innerHeight) { el.dataset.tc = '00:00:00'; tcObs.observe(el); }
    });
  }

  /* ---------- Prijscalculator ----------
     Bedragen in euro excl. btw: een vast bedrag per maand voor de shoot en de
     revisieronde, plus een bedrag per reel en per langere video (die vraagt
     een langere opzet, shoot en edit). Staffelkorting op looptijd (maanden).
     TODO: bedrag voor een langere video en de kortingspercentages bevestigen. */
  const VAT = 0.21;
  const PRICE = { base: 150, reel: 75, long: 500 }; // long = vanaf-prijs, hangt af van lengte en opzet
  // Extra's per maand, met dezelfde staffelkorting als de productie.
  const EXTRA = { social: 100 };
  // Brandkit is eenmalig: gratis bij een halfjaar of jaar, anders 100 euro.
  const BRANDKIT = 100;
  const TERM_DISCOUNT = { 1: 0, 6: 0.10, 12: 0.20 };
  const calc = $('#calc');
  if (calc) {
    const euro = v => '€ ' + Math.round(v).toLocaleString('nl-NL');
    const val = id => parseInt($('#' + id).textContent, 10) || 0;
    const update = () => {
      const reels = val('reels'), long = val('long');
      const videos = reels + long;
      const term = parseInt((calc.querySelector('input[name="term"]:checked') || {}).value || '1', 10);
      const list = videos ? PRICE.base + reels * PRICE.reel + long * PRICE.long : 0;
      const prod = Math.round(list * (1 - (TERM_DISCOUNT[term] || 0)));
      const picked = $$('input[name="extra"]:checked', calc).map(i => i.value);
      const extrasList = videos ? picked.reduce((a, k) => a + (EXTRA[k] || 0), 0) : 0;
      const extras = Math.round(extrasList * (1 - (TERM_DISCOUNT[term] || 0)));
      const ex = prod + extras;
      // Met een langere video erin is het een vanaf-prijs.
      $('#calcTotal').innerHTML = (long ? '<span class="calc-from">vanaf</span> ' : '') + euro(ex);
      $('#calcSub').textContent = `excl. btw · ${euro(ex * (1 + VAT))} incl. btw`;
      $('#calcHours').textContent = !videos ? 'Kies minstens één video' : long ? 'Exacte prijs na de strategiecall' : `Dat is ${euro(prod / videos)} per video`;
      const notes = [];
      if (long) notes.push(`Langere video's vanaf ${euro(PRICE.long)} per stuk, de echte prijs hangt af van lengte en opzet`);
      if (extras) notes.push(`Inclusief ${euro(extras)} voor social media beheer`);
      if (picked.includes('brandkit')) notes.push(term === 1 ? `Plus eenmalig ${euro(BRANDKIT)} voor de brandkit` : 'Brandkit gratis bij je ' + (term === 12 ? 'jaar' : 'halfjaar'));
      $('#calcExtras').hidden = !notes.length;
      $('#calcExtras').textContent = notes.join(' · ');
      const save = (list + extrasList - ex) * term;
      $('#calcSave').hidden = !(videos && save > 0);
      $('#calcSave').textContent = `Je bespaart ${euro(save)} over ${term === 12 ? 'een jaar' : 'een halfjaar'}`;
      $('#calcTrial').hidden = term === 1;
    };
    calc.addEventListener('click', e => {
      const b = e.target.closest('[data-step]');
      if (!b) return;
      const out = $('#' + b.dataset.for);
      const n = Math.min(Math.max(val(b.dataset.for) + +b.dataset.step, +out.dataset.min), +out.dataset.max);
      out.textContent = n;
      update();
    });
    calc.addEventListener('change', update);
    calc.addEventListener('submit', e => e.preventDefault());
    update();
  }

  /* ---------- Reel-strook: pijltjes ---------- */
  $$('[data-strip-prev], [data-strip-next]').forEach(btn => {
    const strip = $(btn.dataset.stripPrev || btn.dataset.stripNext);
    const dir = btn.hasAttribute('data-strip-next') ? 1 : -1;
    btn.addEventListener('click', () => {
      const card = strip.firstElementChild;
      const w = card ? card.getBoundingClientRect().width + 18 : 300;
      strip.scrollBy({ left: dir * w * 2, behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  });

  /* ---------- Lightbox ----------
     data-group bepaalt waar vorige/volgende doorheen bladert;
     data-aspect="9/16" geeft een staand frame. */
  const lb = $('#lightbox');
  if (lb) {
    const frame = $('#lbFrame'), title = $('#lbTitle'), count = $('#lbCount');
    const inner = $('.lb-inner', lb), prev = $('#lbPrev'), next = $('#lbNext'), close = $('#lbClose');
    let list = [], idx = 0, lastFocus = null;
    const lbConsent = document.createElement('div');
    lbConsent.className = 'lb-consent';
    lbConsent.hidden = true;
    lbConsent.innerHTML = `<p>Deze video staat op YouTube. Als je hem hier afspeelt, plaatst YouTube cookies.</p>
      <div class="lb-consent-actions"><button type="button" class="btn btn-primary">Video's toestaan</button><a class="btn btn-glass" target="_blank" rel="noopener">Bekijk op YouTube ↗</a></div>`;
    frame.parentElement.appendChild(lbConsent);
    const lbYt = lbConsent.querySelector('a');
    lbConsent.querySelector('button').addEventListener('click', () => { if (banner) banner.hidden = true; saveConsent(true); show(idx); });
    const show = i => {
      idx = (i + list.length) % list.length;
      const t = list[idx];
      title.textContent = t.dataset.title || '';
      count.textContent = `${pad(idx + 1)} / ${pad(list.length)}`;
      inner.classList.toggle('vertical', t.dataset.aspect === '9/16');
      if (hasMedia()) {
        lbConsent.hidden = true;
        frame.src = `https://www.youtube.com/embed/${t.dataset.id}?autoplay=1&rel=0&modestbranding=1&playsinline=1&cc_load_policy=0&iv_load_policy=3`;
      } else {
        frame.src = '';
        lbYt.href = `https://www.youtube.com/watch?v=${t.dataset.id}`;
        lbConsent.hidden = false;
      }
      prev.hidden = next.hidden = list.length < 2;
    };
    const open = trigger => {
      const g = trigger.dataset.group || 'default';
      list = $$('.video-trigger').filter(t => (t.dataset.group || 'default') === g);
      lastFocus = document.activeElement;
      lb.classList.add('open');
      document.body.style.overflow = 'hidden';
      show(list.indexOf(trigger));
      close.focus();
    };
    const shut = () => {
      lb.classList.remove('open');
      frame.src = '';
      document.body.style.overflow = '';
      if (lastFocus) lastFocus.focus();
    };
    $$('.video-trigger').forEach(t => t.addEventListener('click', () => open(t)));
    close.addEventListener('click', shut);
    $('#lbBackdrop').addEventListener('click', shut);
    prev.addEventListener('click', () => show(idx - 1));
    next.addEventListener('click', () => show(idx + 1));
    document.addEventListener('keydown', e => {
      if (!lb.classList.contains('open')) return;
      if (e.key === 'Escape') shut();
      if (e.key === 'ArrowLeft' && list.length > 1) show(idx - 1);
      if (e.key === 'ArrowRight' && list.length > 1) show(idx + 1);
    });
  }

  /* ---------- Video's spelen meteen af (zonder geluid) ---------- */
  // Ondertiteling van YouTube uitzetten (ook als die in je account standaard aan staat)
  const noCaptions = p => { try { p.unloadModule('captions'); p.unloadModule('cc'); p.setOption('captions', 'track', {}); } catch (err) {} };
  const wraps = $$('.yt-wrap');
  const startPreviews = () => {
    const queue = [];
    let ready = false;
    const mount = wrap => {
      if (wrap.dataset.mounted) return;
      wrap.dataset.mounted = '1';
      const id = wrap.dataset.yt;
      const start = +wrap.dataset.start || 0, end = +wrap.dataset.end || 0;
      new YT.Player(wrap.firstElementChild, {
        videoId: id,
        playerVars: { autoplay: 1, mute: 1, controls: 0, loop: 1, playlist: id, rel: 0, modestbranding: 1, disablekb: 1, iv_load_policy: 3, playsinline: 1, cc_load_policy: 0, ...(end ? { start, end } : {}) },
        events: {
          onReady: e => {
            e.target.mute();
            noCaptions(e.target);
            e.target.playVideo();
          },
          // YouTube toont bij het starten even eigen knoppen; pas daarna tonen we de video over de thumbnail.
          // Daarna blijft de video staan: bufferen of opnieuw beginnen (loop) laat geen thumbnail meer flitsen.
          onStateChange: e => {
            clearTimeout(wrap._ytShow);
            // Fragment (data-start / data-end): na het eind weer vanaf het begin van het fragment
            if (end && e.data === YT.PlayerState.ENDED) { e.target.seekTo(start, true); e.target.playVideo(); }
            if (e.data === YT.PlayerState.PLAYING) {
              noCaptions(e.target);
              setTimeout(() => noCaptions(e.target), 1500);
              if (wrap._ytShown) wrap.classList.add('on');
              else wrap._ytShow = setTimeout(() => { wrap._ytShown = true; wrap.classList.add('on'); }, 3500);
            } else if (e.data === YT.PlayerState.PAUSED) {
              wrap.classList.remove('on');
            }
          }
        }
      });
    };
    const enqueue = w => (ready ? mount(w) : queue.push(w));
    window.onYouTubeIframeAPIReady = () => { ready = true; queue.splice(0).forEach(mount); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(s);
    const lazyObs = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) { enqueue(e.target); lazyObs.unobserve(e.target); } });
    }, { rootMargin: '300px' });
    wraps.forEach(w => (w.hasAttribute('data-lazy') ? lazyObs.observe(w) : enqueue(w)));
  };
  if (!reduceMotion && wraps.length) {
    if (hasMedia()) startPreviews(); else consentListeners.push(startPreviews);
  }

})();

// ---------- Instagram-feed (api/instagram.php) ----------
// Laadt de laatste posts van @kynetik.media. Zonder data blijft alleen de profielkop staan.
(() => {
  const grid = document.getElementById('instaGrid');
  if (!grid) return;
  const box = document.getElementById('insta');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = {
    video: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>',
    carousel: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="7" y="7" width="13" height="13" rx="2"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/></svg>',
  };
  const render = posts => {
    if (!posts.length) { box.classList.add('is-empty'); grid.innerHTML = ''; const sub = box.querySelector('.insta-profile small'); if (sub) sub.textContent = 'Volg ons voor nieuw werk en een kijkje achter de schermen'; return; }
    grid.innerHTML = posts.slice(0, 9).map(p => `
      <a class="insta-tile" href="${esc(p.link)}" target="_blank" rel="noopener" aria-label="${esc(p.caption || 'Bekijk post op Instagram')}">
        <img src="${esc(p.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
        ${icon[p.type] ? `<span class="insta-type">${icon[p.type]}</span>` : ''}
        ${p.caption ? `<span class="insta-cap">${esc(p.caption)}</span>` : ''}
      </a>`).join('');
  };
  const load = () => fetch('api/instagram.php', { headers: { Accept: 'application/json' } })
    .then(r => (r.ok ? r.json() : { posts: [] }))
    .then(d => render(Array.isArray(d.posts) ? d.posts : []))
    .catch(() => render([]));
  // Pas laden als de sectie in de buurt komt.
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: '400px' });
  io.observe(grid);
})();


/* Telefoons: het thumbnail als vervaagde achtergrond achter de liggende video */
(function () {
  document.querySelectorAll('.phone-screen').forEach(function (s) {
    var img = s.querySelector('img');
    if (img && img.src) s.style.setProperty('--poster', 'url("' + img.src + '")');
  });
})();
