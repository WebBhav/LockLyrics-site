(function () {
  'use strict';

  const APK_URL = 'https://github.com/WebBhav/LockLyrics/releases/latest/download/LockLyrics-Stable.apk';
  const RELEASES_URL = 'https://github.com/WebBhav/LockLyrics/releases/latest';

  function track(name, params) {
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(Object.assign({ event: name }, params || {}));
    } catch (e) {}
  }

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const docEl = document.documentElement;
  docEl.classList.add('has-js');

  /* ---------- Platform detection ---------- */
  const params = new URLSearchParams(window.location.search);
  const forceAndroid = params.has('phone');
  const ua = navigator.userAgent || '';
  const isIOS = !forceAndroid && (
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
  const isAndroid = forceAndroid || (/Android/i.test(ua) && !isIOS);

  const mobileMq = window.matchMedia('(max-width: 760px)');

  /* ---------- Media fallbacks ---------- */
  document.querySelectorAll('img[data-fallback]').forEach((img) => {
    const showFallback = () => {
      const box = img.parentElement && img.parentElement.querySelector('.media-placeholder');
      img.hidden = true;
      if (box) box.hidden = false;
    };
    img.addEventListener('error', showFallback);
    if (img.complete && img.naturalWidth === 0) showFallback();
  });

  /* ---------- Overlay scroll-lock helper ---------- */
  const drawerBackdrop = document.getElementById('mobile-drawer');
  const world = document.getElementById('world-overlay');
  const sheetBackdrop = document.getElementById('desktop-sheet');

  const syncScrollLock = () => {
    const anyOpen = [drawerBackdrop, world, sheetBackdrop].some(
      (el) => el && el.classList.contains('is-open')
    );
    document.body.classList.toggle('no-scroll', anyOpen);
  };

  let closeDrawer = null;

  /* ---------- Hero desktop-only sticky choreography (drives phone transform only) ---------- */
  const hero = document.querySelector('.hero[data-stage]');
  if (hero && !prefersReduced) {
    let tickingHero = false;

    const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
    const easeOut = (t) => 1 - Math.pow(1 - t, 3);

    const clearHeroVars = () => {
      hero.style.removeProperty('--phone-s');
      hero.style.removeProperty('--phone-y');
      hero.style.removeProperty('--cue-o');
    };

    const renderHero = () => {
      tickingHero = false;
      if (mobileMq.matches) {
        if (hero.classList.contains('is-staged')) {
          hero.classList.remove('is-staged');
          clearHeroVars();
        }
        return;
      }
      if (!hero.classList.contains('is-staged')) {
        hero.classList.add('is-staged');
      }

      const rect = hero.getBoundingClientRect();
      const total = hero.offsetHeight - window.innerHeight;
      const p = total > 0 ? clamp01(-rect.top / total) : 1;

      const phoneT = easeOut(clamp01(p / 0.56));
      const phoneScale = 0.9 + 0.1 * phoneT;
      const phoneY = 24 * (1 - phoneT);
      const cueO = clamp01(1 - p / 0.14) * 0.72;

      hero.style.setProperty('--phone-s', phoneScale.toFixed(4));
      hero.style.setProperty('--phone-y', phoneY.toFixed(1) + 'px');
      hero.style.setProperty('--cue-o', cueO.toFixed(3));
    };

    const onHeroScroll = () => {
      if (mobileMq.matches || tickingHero) return;
      tickingHero = true;
      requestAnimationFrame(renderHero);
    };

    window.addEventListener('scroll', onHeroScroll, { passive: true });
    window.addEventListener('resize', renderHero, { passive: true });
    if (typeof mobileMq.addEventListener === 'function') {
      mobileMq.addEventListener('change', renderHero);
    }
    renderHero();
  }

  /* ---------- Demo video lazy play / pause & gapless loop ---------- */
  const demoVideo = document.getElementById('demo-video');
  if (demoVideo) {
    const screen = demoVideo.parentElement;
    const posterImg = screen && screen.querySelector('.screen-poster');
    const textFallback = screen && screen.querySelector('.phone-fallback');

    const showPosterFallback = () => {
      demoVideo.hidden = true;
      if (posterImg) {
        posterImg.hidden = false;
      } else if (textFallback) {
        textFallback.hidden = false;
      }
    };

    if (posterImg) {
      posterImg.addEventListener('error', () => {
        posterImg.hidden = true;
        if (textFallback) textFallback.hidden = false;
      });
    }

    demoVideo.addEventListener('error', showPosterFallback);

    let demoPlayedTracked = false;
    demoVideo.addEventListener('playing', () => {
      if (!demoPlayedTracked) {
        demoPlayedTracked = true;
        track('demo_video_play');
      }
    });

    // Restart slightly before EOF so browsers do not pause to flush/re-seek on loop wrap
    let isInView = false;
    demoVideo.loop = true;
    demoVideo.addEventListener('timeupdate', () => {
      if (!isInView || prefersReduced) return;
      const d = demoVideo.duration;
      if (Number.isFinite(d) && d > 1 && demoVideo.currentTime >= d - 0.08) {
        demoVideo.currentTime = 0;
        if (demoVideo.paused) {
          const p = demoVideo.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      }
    });
    demoVideo.addEventListener('ended', () => {
      if (!isInView || prefersReduced) return;
      demoVideo.currentTime = 0;
      const p = demoVideo.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    });

    if (!prefersReduced && 'IntersectionObserver' in window) {
      const vidObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          isInView = entry.isIntersecting;
          if (isInView && !demoVideo.hidden) {
            const playPromise = demoVideo.play();
            if (playPromise && typeof playPromise.catch === 'function') {
              playPromise.catch(() => {});
            }
          } else {
            demoVideo.pause();
          }
        });
      }, { threshold: 0.25 });
      vidObserver.observe(demoVideo);
    }
  }

  /* ---------- Scroll reveals ---------- */
  const reveals = Array.from(document.querySelectorAll('.reveal'));
  if (reveals.length && !prefersReduced && 'IntersectionObserver' in window) {
    const vh = window.innerHeight;
    const toWatch = [];

    reveals.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.top > vh * 0.92) {
        el.classList.add('reveal-wait');
        toWatch.push(el);
      }
    });

    if (toWatch.length) {
      const revObserver = new IntersectionObserver((entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const el = entry.target;
            el.classList.add('reveal-ready', 'reveal-in');
            el.classList.remove('reveal-wait');
            obs.unobserve(el);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

      toWatch.forEach((el) => revObserver.observe(el));
    }
  }

  /* ---------- Highlights Horizontal Reel Controls ---------- */
  const reel = document.querySelector('.reel');
  const reelPrev = document.querySelector('[data-reel="prev"]');
  const reelNext = document.querySelector('[data-reel="next"]');
  const reelControls = document.querySelector('.reel-controls');

  if (reel && reelPrev && reelNext) {
    const syncReelButtons = () => {
      const maxScroll = reel.scrollWidth - reel.clientWidth - 2;
      reelPrev.disabled = reel.scrollLeft <= 2;
      reelNext.disabled = reel.scrollLeft >= maxScroll;
      if (reelControls && maxScroll > 4) {
        reelControls.classList.add('is-active');
      }
    };

    const scrollByCard = (dir) => {
      const card = reel.querySelector('.reel-card');
      const step = card ? card.offsetWidth + 14 : 360;
      reel.scrollBy({ left: dir * step, behavior: prefersReduced ? 'auto' : 'smooth' });
    };

    reelPrev.addEventListener('click', () => scrollByCard(-1));
    reelNext.addEventListener('click', () => scrollByCard(1));
    reel.addEventListener('scroll', syncReelButtons, { passive: true });
    window.addEventListener('resize', syncReelButtons, { passive: true });
    syncReelButtons();
  }

  /* ---------- Focus trap helper ---------- */
  const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
  function trapFocus(container, event) {
    if (event.key !== 'Tab') return;
    const nodes = Array.from(container.querySelectorAll(FOCUSABLE)).filter((el) => !el.hidden && el.offsetParent !== null);
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ---------- Mobile Side Drawer ---------- */
  const menuToggle = document.querySelector('.menu-toggle');
  if (menuToggle && drawerBackdrop) {
    const drawerPanel = drawerBackdrop.querySelector('.drawer');
    const drawerClose = drawerBackdrop.querySelector('.drawer-close');
    let drawerTimer = null;

    const openDrawer = () => {
      if (!mobileMq.matches) return;
      if (drawerTimer) {
        clearTimeout(drawerTimer);
        drawerTimer = null;
      }
      drawerBackdrop.hidden = false;
      menuToggle.setAttribute('aria-expanded', 'true');
      requestAnimationFrame(() => {
        drawerBackdrop.classList.add('is-open');
        syncScrollLock();
        track('menu_open');
        if (drawerClose) drawerClose.focus();
      });
    };

    closeDrawer = (opts) => {
      const restoreFocus = !opts || opts.restoreFocus !== false;
      if (drawerTimer) {
        clearTimeout(drawerTimer);
        drawerTimer = null;
      }
      drawerBackdrop.classList.remove('is-open');
      menuToggle.setAttribute('aria-expanded', 'false');
      syncScrollLock();

      const finish = () => {
        drawerBackdrop.hidden = true;
        drawerTimer = null;
        if (restoreFocus && mobileMq.matches) {
          menuToggle.focus();
        }
      };

      drawerTimer = setTimeout(finish, prefersReduced ? 220 : 420);
    };

    menuToggle.addEventListener('click', () => {
      if (drawerBackdrop.classList.contains('is-open')) {
        closeDrawer({ restoreFocus: true });
      } else {
        openDrawer();
      }
    });

    if (drawerClose) {
      drawerClose.addEventListener('click', () => closeDrawer({ restoreFocus: true }));
    }

    drawerBackdrop.addEventListener('click', (e) => {
      if (e.target === drawerBackdrop) closeDrawer({ restoreFocus: true });
    });

    drawerBackdrop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer({ restoreFocus: true });
      } else if (drawerPanel) {
        trapFocus(drawerPanel, e);
      }
    });

    drawerBackdrop.querySelectorAll('.drawer-link').forEach((link) => {
      link.addEventListener('click', (e) => {
        const href = link.getAttribute('href') || '';
        if (href.startsWith('#')) {
          const target = document.querySelector(href);
          if (target) {
            e.preventDefault();
            closeDrawer({ restoreFocus: false });
            target.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
            if (window.history && window.history.pushState) {
              window.history.pushState(null, '', href);
            }
            return;
          }
        }
        closeDrawer({ restoreFocus: false });
      });
    });

    if (typeof mobileMq.addEventListener === 'function') {
      mobileMq.addEventListener('change', (e) => {
        if (!e.matches && !drawerBackdrop.hidden) {
          closeDrawer({ restoreFocus: false });
        }
      });
    }
  }

  /* ---------- Smooth same-page anchor links for shared footer ---------- */
  const isHomePage = /(?:^|\/)(?:index\.html)?$/.test(window.location.pathname);
  if (isHomePage) {
    document.querySelectorAll('a[href^="index.html#"]').forEach((link) => {
      link.addEventListener('click', (e) => {
        const hash = link.getAttribute('href').slice('index.html'.length);
        const target = hash && document.querySelector(hash);
        if (!target) return;
        e.preventDefault();
        target.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
        if (window.history && window.history.pushState) {
          window.history.pushState(null, '', hash);
        }
      });
    });
  }

  /* ---------- World Feature Carousel Overlay ---------- */
  const WORLD_SLIDES = [
    {
      title: 'Word flow.',
      serif: 'Every syllable arrives right on the beat.',
      bullets: [
        'Displays several upcoming and current words together in layered 3D depth.',
        'Smooth word-by-word motion keeps your eye anchored without jumping lines.',
        'Supports non-Latin scripts cleanly alongside English.'
      ],
      media: { type: 'img', src: 'assets/poster.jpg', alt: 'LockLyrics showing 3D word flow on the Android lock screen', width: 540, height: 1200 }
    },
    {
      title: 'Lock screen.',
      serif: 'Built to live right over your keyguard.',
      bullets: [
        'Opens directly over the Android lock screen so you never have to unlock to read.',
        'Keeps the display awake only while your song is actively playing.',
        'Shows the date and clock at the top so your phone stays useful at a glance.'
      ],
      media: { type: 'art', id: 'lock' }
    },
    {
      title: 'Edge glow.',
      serif: 'A quiet trace of light around the glass.',
      bullets: [
        'Follows the exact rounded corners of your display while music plays.',
        'Warm, low-glare illumination suited for dark rooms and night drives.',
        'Includes a simple Off switch whenever you want pure black.'
      ],
      media: { type: 'art', id: 'edge' }
    },
    {
      title: 'Tap to control.',
      serif: 'Playback and timing, one tap away.',
      bullets: [
        'Play, pause, skip tracks, or jump backward and forward by 10 seconds.',
        'Scrub the track slider or step directly to the previous or next lyric line.',
        'Dismisses cleanly back to the words when you tap outside the card.'
      ],
      media: { type: 'img', src: 'assets/screenshot-controls.jpg', alt: 'Tap-to-control playback panel over the lock screen', width: 2400, height: 1080 }
    },
    {
      title: 'Timing, per song.',
      serif: 'Nudge one track without moving the rest.',
      bullets: [
        'Shift lyrics earlier or later in small steps right from the tap panel.',
        'Every adjustment saves automatically for that specific song.',
        'Reset back to zero in a single tap whenever you like.'
      ],
      media: { type: 'art', id: 'timing' }
    },
    {
      title: 'Landscape.',
      serif: 'Clock on the left, words on the right.',
      bullets: [
        'Rotates into a balanced widescreen desk or dock layout automatically.',
        'Large, calm clock on the left paired with word-by-word lyrics on the right.',
        'Full tap-to-control sheet fits neatly beside the clock.'
      ],
      media: { type: 'img', src: 'assets/screenshot-landscape.jpg', alt: 'LockLyrics in landscape mode with clock on the left and lyrics on the right', width: 2400, height: 1080 }
    },
    {
      title: 'Your music apps.',
      serif: 'Follow only the players you choose.',
      bullets: [
        'Works with any Android player that publishes standard media controls.',
        'Keep podcasts, audiobooks, or video apps out of the way with the allowlist.',
        'No logins or API keys required for any music service.'
      ],
      media: { type: 'art', id: 'apps' }
    },
    {
      title: 'Clean words.',
      serif: 'Only the lyrics, never the metadata noise.',
      bullets: [
        'Automatically strips bracketed section labels, stray symbols, and tags.',
        'Checks a second lyrics source when the first library has no synced file.',
        'Caches fetched lyrics on your phone so repeat plays load instantly.'
      ],
      media: { type: 'art', id: 'clean' }
    }
  ];

  if (world) {
    const counterEl = world.querySelector('.world-counter');
    const titleEl = world.querySelector('.world-title');
    const serifEl = world.querySelector('.world-serif');
    const bulletsEl = world.querySelector('.world-bullets');
    const mediaEl = world.querySelector('.world-media');
    const backBtn = world.querySelector('.world-back');
    const prevBtn = world.querySelector('[data-world="prev"]');
    const nextBtn = world.querySelector('[data-world="next"]');
    let currentIdx = 0;
    let lastTrigger = null;

    const renderWorldMedia = (media) => {
      mediaEl.innerHTML = '';
      if (media.type === 'img') {
        const img = document.createElement('img');
        img.src = media.src;
        img.alt = media.alt;
        img.width = media.width;
        img.height = media.height;
        const fb = document.createElement('div');
        fb.className = 'media-placeholder';
        fb.hidden = true;
        fb.innerHTML = '<strong>Preview image</strong><span>Add ' + media.src + ' to display here.</span>';
        img.addEventListener('error', () => {
          img.hidden = true;
          fb.hidden = false;
        });
        mediaEl.appendChild(img);
        mediaEl.appendChild(fb);
      } else {
        const sourceCard = document.querySelector('[data-art="' + media.id + '"]');
        if (sourceCard) {
          mediaEl.appendChild(sourceCard.cloneNode(true));
        }
      }
    };

    const renderSlide = (idx) => {
      currentIdx = (idx + WORLD_SLIDES.length) % WORLD_SLIDES.length;
      const slide = WORLD_SLIDES[currentIdx];
      counterEl.textContent = String(currentIdx + 1).padStart(2, '0') + ' / ' + String(WORLD_SLIDES.length).padStart(2, '0');
      titleEl.textContent = slide.title;
      serifEl.textContent = slide.serif;
      bulletsEl.innerHTML = '';
      slide.bullets.forEach((text) => {
        const li = document.createElement('li');
        li.textContent = text;
        bulletsEl.appendChild(li);
      });
      renderWorldMedia(slide.media);
    };

    const openWorld = (idx, trigger) => {
      lastTrigger = trigger || document.activeElement;
      renderSlide(idx);
      track('feature_card_open', { title: WORLD_SLIDES[currentIdx].title });
      world.hidden = false;
      requestAnimationFrame(() => {
        world.classList.add('is-open');
        syncScrollLock();
        backBtn.focus();
      });
    };

    const closeWorld = () => {
      world.classList.remove('is-open');
      syncScrollLock();
      const done = () => {
        world.hidden = true;
        if (lastTrigger && typeof lastTrigger.focus === 'function') lastTrigger.focus();
      };
      if (prefersReduced) {
        done();
      } else {
        setTimeout(done, 320);
      }
    };

    document.querySelectorAll('[data-open-world]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-open-world'), 10) || 0;
        openWorld(idx, btn);
      });
    });

    backBtn.addEventListener('click', closeWorld);
    prevBtn.addEventListener('click', () => renderSlide(currentIdx - 1));
    nextBtn.addEventListener('click', () => renderSlide(currentIdx + 1));

    world.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeWorld();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        renderSlide(currentIdx - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        renderSlide(currentIdx + 1);
      } else {
        trapFocus(world, e);
      }
    });
  }

  /* ---------- Smooth <details>/<summary> Accordion ---------- */
  document.querySelectorAll('.faq-item').forEach((details) => {
    const summary = details.querySelector('summary');
    const content = details.querySelector('.faq-answer');
    const qLabel = summary && (summary.querySelector('span') || summary);
    details.addEventListener('toggle', () => {
      if (details.open) {
        const qText = qLabel ? qLabel.textContent.trim().slice(0, 60) : '';
        track('faq_open', { question: qText });
      }
    });
    if (!summary || !content || prefersReduced) return;

    let anim = null;
    summary.addEventListener('click', (e) => {
      e.preventDefault();
      if (anim) anim.cancel();

      if (!details.open) {
        details.open = true;
        const endH = content.scrollHeight;
        anim = content.animate(
          [{ height: '0px', opacity: 0 }, { height: endH + 'px', opacity: 1 }],
          { duration: 360, easing: 'cubic-bezier(.16, 1, .3, 1)' }
        );
        anim.onfinish = () => { anim = null; };
      } else {
        const startH = content.scrollHeight;
        anim = content.animate(
          [{ height: startH + 'px', opacity: 1 }, { height: '0px', opacity: 0 }],
          { duration: 280, easing: 'cubic-bezier(.16, 1, .3, 1)' }
        );
        anim.onfinish = () => {
          details.open = false;
          anim = null;
        };
      }
    });
  });

  /* ---------- Download Flow (Android / Desktop / iOS) ---------- */
  const downloadTriggers = Array.from(document.querySelectorAll('[data-download]'));
  const toast = document.getElementById('android-toast');
  let toastTimer = null;

  const showToast = () => {
    if (!toast) return;
    toast.classList.add('is-open');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-open'), 9000);
  };

  if (toast) {
    const closeToastBtn = toast.querySelector('.toast-close');
    if (closeToastBtn) {
      closeToastBtn.addEventListener('click', () => toast.classList.remove('is-open'));
    }
  }

  // Sync all download links from APK_URL, or disable them on iOS
  if (isIOS) {
    downloadTriggers.forEach((btn) => {
      if (btn.classList.contains('topbar-cta')) {
        btn.textContent = 'Android only';
      } else {
        btn.textContent = 'LockLyrics is for Android';
      }
      btn.setAttribute('aria-disabled', 'true');
      btn.removeAttribute('href');
    });
  } else {
    downloadTriggers.forEach((btn) => {
      btn.setAttribute('href', APK_URL);
    });
  }

  // Desktop bottom sheet setup
  let openSheet = null;
  if (sheetBackdrop) {
    const sheet = sheetBackdrop.querySelector('.sheet');
    const closeBtn = sheetBackdrop.querySelector('.sheet-close');
    const copyBtn = sheetBackdrop.querySelector('[data-action="copy"]');
    const shareBtn = sheetBackdrop.querySelector('[data-action="share"]');
    const emailLink = sheetBackdrop.querySelector('[data-action="email"]');
    const releasesLink = sheetBackdrop.querySelector('[data-action="releases"]');
    let lastDownloadBtn = null;

    if (releasesLink) releasesLink.href = RELEASES_URL;

    const currentUrl = () => window.location.origin + window.location.pathname;

    if (emailLink) {
      const subject = encodeURIComponent('LockLyrics for Android');
      const body = encodeURIComponent('Open this link on your Android phone to download LockLyrics:\n\n' + currentUrl());
      emailLink.href = 'mailto:?subject=' + subject + '&body=' + body;
      emailLink.addEventListener('click', () => {
        track('email_link_click');
      });
    }

    if (shareBtn) {
      if (typeof navigator.share === 'function') {
        shareBtn.hidden = false;
        shareBtn.addEventListener('click', () => {
          track('share_click');
          navigator.share({
            title: 'LockLyrics',
            text: 'Word-by-word synced lyrics on your Android lock screen.',
            url: currentUrl()
          }).catch(() => {});
        });
      } else {
        shareBtn.hidden = true;
      }
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        track('copy_link');
        const url = currentUrl();
        const markCopied = () => {
          copyBtn.textContent = 'Link copied';
          setTimeout(() => { copyBtn.textContent = 'Copy link'; }, 2400);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(markCopied).catch(() => {});
        } else {
          const input = document.createElement('input');
          input.value = url;
          document.body.appendChild(input);
          input.select();
          try { document.execCommand('copy'); markCopied(); } catch (_) {}
          document.body.removeChild(input);
        }
      });
    }

    const closeSheet = () => {
      sheetBackdrop.classList.remove('is-open');
      syncScrollLock();
      const finish = () => {
        sheetBackdrop.hidden = true;
        if (lastDownloadBtn && typeof lastDownloadBtn.focus === 'function') lastDownloadBtn.focus();
      };
      if (prefersReduced) finish();
      else setTimeout(finish, 300);
    };

    openSheet = (trigger) => {
      lastDownloadBtn = trigger || document.activeElement;
      sheetBackdrop.hidden = false;
      track('desktop_sheet_open');
      requestAnimationFrame(() => {
        sheetBackdrop.classList.add('is-open');
        syncScrollLock();
        if (copyBtn) copyBtn.focus();
        else if (closeBtn) closeBtn.focus();
      });
    };

    if (closeBtn) closeBtn.addEventListener('click', closeSheet);
    sheetBackdrop.addEventListener('click', (e) => {
      if (e.target === sheetBackdrop) closeSheet();
    });
    sheetBackdrop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSheet();
      } else if (sheet) {
        trapFocus(sheet, e);
      }
    });
  }

  const getDownloadLocation = (btn) => {
    if (btn.closest('.topbar')) return 'header';
    if (btn.closest('.drawer')) return 'drawer';
    if (btn.closest('.sheet')) return 'sheet';
    if (btn.closest('.hero')) return 'hero';
    if (btn.closest('.steps-list') || /\/install(?:\.html)?$/.test(window.location.pathname)) return 'install_page';
    return 'get_section';
  };

  const platform = isIOS ? 'ios' : (isAndroid ? 'android' : 'desktop');

  downloadTriggers.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const location = getDownloadLocation(btn);
      track('download_click', { location: location, platform: platform });
      if (isIOS) {
        e.preventDefault();
        return;
      }
      const openedFromDrawer = Boolean(closeDrawer && drawerBackdrop && drawerBackdrop.classList.contains('is-open'));
      if (openedFromDrawer) {
        closeDrawer({ restoreFocus: false });
      }
      if (isAndroid) {
        e.preventDefault();
        track('apk_download_started', { location: location });
        const a = document.createElement('a');
        a.href = APK_URL;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        showToast();
      } else {
        e.preventDefault();
        if (openSheet) openSheet(openedFromDrawer && menuToggle ? menuToggle : btn);
      }
    });
  });

  document.addEventListener('click', (e) => {
    const link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!link || link.hasAttribute('data-download')) return;
    const href = link.getAttribute('href') || '';
    let destination = '';
    if (/^https?:\/\/github\.com\/WebBhav\/LockLyrics\/releases\b/i.test(href)) {
      destination = 'releases';
    } else if (/^https?:\/\/github\.com\/WebBhav\/LockLyrics\b/i.test(href)) {
      destination = 'github';
    } else if (/^https?:\/\/vaibhav-singhal\.netlify\.app\b/i.test(href)) {
      destination = 'portfolio';
    }
    if (destination) {
      track('outbound_click', { destination: destination });
    }
  });
})();
