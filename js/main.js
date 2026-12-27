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
  const isMobileLayout = mobileMq.matches;

  /* ---------- Mobile-only scroll throttling ---------- */
  const SCROLL_DELAY = 130;  // ms between hero scroll updates on mobile
  const SCROLL_SETTLE = 160; // ms after scrolling stops before video playback re-syncs

  // Leading + trailing throttle: runs immediately on first call, then at most
  // once per `wait` ms with the latest args. Returns `fn` unchanged when wait <= 0.
  const scrollThrottle = (fn, wait) => {
    if (wait <= 0) return fn;
    let timer = null;
    let lastArgs = null;
    let lastThis = null;
    let hasTrailing = false;

    const invoke = () => {
      if (!hasTrailing) {
        timer = null;
        return;
      }
      const args = lastArgs;
      const ctx = lastThis;
      hasTrailing = false;
      lastArgs = null;
      lastThis = null;
      timer = setTimeout(invoke, wait);
      fn.apply(ctx, args);
    };

    return function () {
      if (timer === null) {
        timer = setTimeout(invoke, wait);
        fn.apply(this, arguments);
      } else {
        hasTrailing = true;
        lastArgs = arguments;
        lastThis = this;
      }
    };
  };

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

  /* ---------- Hero sticky choreography (Word flow <-> Constellation theme, desktop & mobile) ---------- */
  const hero = document.querySelector('.hero[data-stage]');
  const topbar = document.querySelector('.topbar');
  let heroTheme = 'word_flow';
  let setHeroTheme = null;

  const syncTopbarTheme = () => {
    if (!topbar) return;
    const isStar = Boolean(
      hero &&
      hero.classList.contains('is-staged') &&
      heroTheme === 'constellation' &&
      hero.getBoundingClientRect().bottom > 80 &&
      hero.getBoundingClientRect().top <= 120
    );
    topbar.classList.toggle('is-constellation', isStar);
  };

  if (hero && !prefersReduced) {
    let tickingHero = false;

    const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
    const easeOut = (t) => 1 - Math.pow(1 - t, 3);

    const renderHero = () => {
      tickingHero = false;
      if (!hero.classList.contains('is-staged')) {
        hero.classList.add('is-staged');
      }

      const rect = hero.getBoundingClientRect();
      const total = hero.offsetHeight - window.innerHeight;
      const p = total > 0 ? clamp01(-rect.top / total) : 1;

      const phoneT = easeOut(clamp01(p / 0.42));
      const phoneScale = (mobileMq.matches ? 0.94 : 0.92) + (mobileMq.matches ? 0.06 : 0.08) * phoneT;
      const phoneY = (mobileMq.matches ? 12 : 20) * (1 - phoneT);
      const cueO = clamp01(1 - p / 0.14) * 0.72;

      hero.style.setProperty('--phone-s', phoneScale.toFixed(4));
      hero.style.setProperty('--phone-y', phoneY.toFixed(1) + 'px');
      hero.style.setProperty('--cue-o', cueO.toFixed(3));

      // Switch theme with hysteresis so hovering near the midpoint never flickers
      if (setHeroTheme) {
        if (heroTheme === 'word_flow' && p >= 0.45) {
          setHeroTheme('constellation');
        } else if (heroTheme === 'constellation' && p < 0.38) {
          setHeroTheme('word_flow');
        }
      }
      syncTopbarTheme();
    };

    const onHeroScroll = () => {
      if (tickingHero) return;
      tickingHero = true;
      requestAnimationFrame(renderHero);
    };

    const throttledHeroScroll = scrollThrottle(onHeroScroll, isMobileLayout ? SCROLL_DELAY : 0);

    window.addEventListener('scroll', throttledHeroScroll, { passive: true });
    window.addEventListener('resize', renderHero, { passive: true });
    renderHero();
  }

  /* ---------- Seamless video playback module (<video data-autoplay>) ---------- */
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const saveData = Boolean(conn && conn.saveData);
  const autoplayAllowed = !prefersReduced && !saveData;
  const tplDesktopMq = window.matchMedia('(min-width: 900px)');
  const MAX_CONCURRENT_VIDEOS = 2;

  const videoStates = new Map();
  const managedVideos = Array.from(document.querySelectorAll('video[data-autoplay]'));
  let demoPlayedTracked = false;
  let scrollBusy = false;

  const isVideoInActiveMode = (video) => {
    if (video.closest('.tpl-desktop')) return tplDesktopMq.matches;
    if (video.closest('.tpl-mobile')) return !tplDesktopMq.matches;
    return true;
  };

  const getVideoUI = (video) => {
    const host = video.parentElement;
    return {
      host,
      poster: host && host.querySelector('.screen-poster'),
      textFallback: host && host.querySelector('.phone-fallback'),
      playBtn: host && host.querySelector('.video-play-btn')
    };
  };

  const ensureLoaded = (video) => {
    const st = videoStates.get(video);
    if (!st || st.loaded || st.failed) return;
    const src = video.getAttribute('data-src');
    if (!src) return;
    st.loaded = true;
    video.preload = 'auto';
    video.src = src;
    try { video.load(); } catch (e) {}
  };

  const showPlayButton = (video, show) => {
    const { playBtn } = getVideoUI(video);
    if (playBtn) playBtn.hidden = !show;
  };

  const updatePlayback = () => {
    if (scrollBusy) return;
    const pageHidden = document.hidden;
    const candidates = [];

    managedVideos.forEach((video) => {
      const st = videoStates.get(video);
      if (!st) return;

      if (st.failed || !isVideoInActiveMode(video) || pageHidden) {
        if (!video.paused) video.pause();
        return;
      }

      if (st.manualPlay) {
        if (st.ratio >= 0.1) {
          candidates.push({ video, st, score: st.ratio + 10 });
        } else if (!video.paused) {
          video.pause();
          st.manualPlay = false;
        }
        return;
      }

      if (!autoplayAllowed) {
        if (!video.paused) video.pause();
        if (!st.isRecordVideo && st.ratio >= 0.1) showPlayButton(video, true);
        return;
      }

      if (st.controllerBlocked) {
        if (!video.paused) video.pause();
        return;
      }

      // Play when >= 40% visible, keep playing down to 10%, pause below 10%
      if (st.ratio >= 0.4 || (st.wasPlaying && st.ratio >= 0.1)) {
        candidates.push({ video, st, score: st.ratio });
      } else if (st.ratio < 0.1) {
        st.wasPlaying = false;
        if (!video.paused) video.pause();
      }
    });

    candidates.sort((a, b) => b.score - a.score);
    const allowedSet = new Set(candidates.slice(0, MAX_CONCURRENT_VIDEOS).map((c) => c.video));

    managedVideos.forEach((video) => {
      const st = videoStates.get(video);
      if (!st || st.failed) return;
      if (allowedSet.has(video)) {
        ensureLoaded(video);
        if (st.isRecordVideo && !st.recordReady) return;
        st.wasPlaying = true;
        if (video.paused && !st.playRejected) {
          const p = video.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              st.playRejected = false;
              if (!st.isRecordVideo) {
                const { poster } = getVideoUI(video);
                if (poster) poster.hidden = true;
              }
              showPlayButton(video, false);
            }).catch((err) => {
              // Ignore AbortError when pause() interrupts an in-flight play()
              if (err && err.name === 'AbortError') return;
              st.playRejected = true;
              st.wasPlaying = false;
              if (!st.isRecordVideo) {
                const { poster } = getVideoUI(video);
                if (poster) poster.hidden = false;
                showPlayButton(video, true);
              }
            });
          }
        }
      } else {
        st.wasPlaying = false;
        if (!video.paused) video.pause();
      }
    });
  };

  managedVideos.forEach((video) => {
    const isRecordVideo = video.hasAttribute('data-record-video');
    const st = {
      loaded: false,
      failed: false,
      recordReady: false,
      ratio: 0,
      near: false,
      wasPlaying: false,
      playRejected: false,
      manualPlay: false,
      controllerBlocked: Boolean(
        video.closest('.tpl-desktop') ||
        video.closest('.tpl-mobile') ||
        video.closest('.hero-constellation-layer')
      ),
      isRecordVideo
    };
    videoStates.set(video, st);

    const { host, poster, textFallback, playBtn } = getVideoUI(video);

    if (poster) {
      poster.addEventListener('error', () => {
        poster.hidden = true;
        if (textFallback) textFallback.hidden = false;
      });
    }

    video.addEventListener('error', () => {
      st.failed = true;
      st.recordReady = false;
      video.hidden = true;
      if (isRecordVideo) {
        if (host) host.classList.remove('has-record-video');
        showPlayButton(video, false);
      } else if (poster) {
        poster.hidden = false;
        showPlayButton(video, false);
      } else if (textFallback) {
        textFallback.hidden = false;
        showPlayButton(video, false);
      }
    });

    if (isRecordVideo) {
      video.addEventListener('loadeddata', () => {
        if (st.failed) return;
        st.recordReady = true;
        video.hidden = false;
        if (host) host.classList.add('has-record-video');
        updatePlayback();
      });
    }

    video.addEventListener('playing', () => {
      if (st.failed) return;
      if (isRecordVideo) {
        st.recordReady = true;
        video.hidden = false;
        if (host) host.classList.add('has-record-video');
      } else if (poster) {
        // Never allow poster img to remain stuck over a playing video
        poster.hidden = true;
      }
      st.playRejected = false;
      showPlayButton(video, false);
      if (video.id === 'demo-video' && !demoPlayedTracked) {
        demoPlayedTracked = true;
        track('demo_video_play');
      }
    });

    if (playBtn) {
      playBtn.addEventListener('click', () => {
        st.playRejected = false;
        st.manualPlay = true;
        st.controllerBlocked = false;
        ensureLoaded(video);
        if (poster) poster.hidden = true;
        const p = video.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            showPlayButton(video, false);
          }).catch(() => {
            st.manualPlay = false;
            if (poster) poster.hidden = false;
            showPlayButton(video, true);
          });
        }
      });
    }

    if (!autoplayAllowed && !isRecordVideo) {
      if (poster) poster.hidden = false;
      showPlayButton(video, true);
    }
  });

  if (managedVideos.length && 'IntersectionObserver' in window) {
    // Lazy-load videos within 150% of viewport height
    const loadObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const video = entry.target;
        const st = videoStates.get(video);
        if (!st || st.failed) return;
        st.near = entry.isIntersecting;
        if (entry.isIntersecting && isVideoInActiveMode(video)) {
          ensureLoaded(video);
        }
      });
    }, { rootMargin: '150% 0px 150% 0px', threshold: 0 });

    // Track visibility ratio for play (>= 40%) / pause (< 10%)
    const playObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const video = entry.target;
        const st = videoStates.get(video);
        if (!st) return;
        st.ratio = entry.isIntersecting ? entry.intersectionRatio : 0;
      });
      updatePlayback();
    }, { threshold: [0, 0.1, 0.4, 0.75, 1] });

    managedVideos.forEach((video) => {
      loadObserver.observe(video);
      playObserver.observe(video);
    });
  }

  document.addEventListener('visibilitychange', updatePlayback);
  const syncActiveVideos = () => {
    managedVideos.forEach((video) => {
      const st = videoStates.get(video);
      if (st && st.near && isVideoInActiveMode(video)) ensureLoaded(video);
    });
    updatePlayback();
  };
  if (typeof tplDesktopMq.addEventListener === 'function') {
    tplDesktopMq.addEventListener('change', syncActiveVideos);
  }
  if (typeof mobileMq.addEventListener === 'function') {
    mobileMq.addEventListener('change', syncActiveVideos);
  }
  window.addEventListener('scroll', () => {
    if (!mobileMq.matches || scrollBusy) return;
    scrollBusy = true;
    setTimeout(() => {
      scrollBusy = false;
      syncActiveVideos();
    }, SCROLL_SETTLE);
  }, { passive: true });

  const startVideoAndWait = (video, maxWaitMs) => {
    return new Promise((resolve) => {
      const st = video && videoStates.get(video);
      if (!video || !st || st.failed || !autoplayAllowed) {
        resolve();
        return;
      }
      if (st.isRecordVideo && !st.recordReady) {
        resolve();
        return;
      }
      st.controllerBlocked = false;
      st.playRejected = false;
      ensureLoaded(video);

      if (!video.paused && video.readyState >= 3) {
        resolve();
        return;
      }

      let settled = false;
      let timer = null;
      const done = () => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        video.removeEventListener('playing', done);
        video.removeEventListener('error', done);
        resolve();
      };

      video.addEventListener('playing', done, { once: true });
      video.addEventListener('error', done, { once: true });
      timer = setTimeout(done, maxWaitMs);

      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          if (err && err.name === 'AbortError') {
            done();
            return;
          }
          st.playRejected = true;
          if (!st.isRecordVideo) {
            const { poster } = getVideoUI(video);
            if (poster) poster.hidden = false;
            showPlayButton(video, true);
          }
          done();
        });
      }
    });
  };

  /* ---------- Hero Word flow <-> Constellation crossfade ---------- */
  if (hero) {
    const wfLayer = hero.querySelector('[data-hero-layer="word_flow"]');
    const starLayer = hero.querySelector('[data-hero-layer="constellation"]');
    const wfVideo = document.getElementById('demo-video');
    const starVideo = document.getElementById('hero-constellation-video');
    const wfCopy = hero.querySelector('.hero-copy-wordflow');
    const starCopy = hero.querySelector('.hero-copy-constellation');
    let heroFadeToken = 0;

    setHeroTheme = (nextTheme) => {
      if (nextTheme === heroTheme) return;
      heroTheme = nextTheme;
      const isStar = nextTheme === 'constellation';
      const nextLayer = isStar ? starLayer : wfLayer;
      const prevLayer = isStar ? wfLayer : starLayer;
      const nextVideo = isStar ? starVideo : wfVideo;
      const prevVideo = isStar ? wfVideo : starVideo;
      const token = ++heroFadeToken;

      hero.classList.toggle('is-constellation', isStar);
      if (wfCopy) wfCopy.setAttribute('aria-hidden', isStar ? 'true' : 'false');
      if (starCopy) starCopy.setAttribute('aria-hidden', isStar ? 'false' : 'true');
      syncTopbarTheme();

      if (!nextLayer || !prevLayer) return;

      if (prefersReduced || !hero.classList.contains('is-staged')) {
        prevLayer.classList.remove('is-active', 'is-leaving');
        nextLayer.classList.remove('is-leaving');
        nextLayer.classList.add('is-active');
        const prevSt = prevVideo && videoStates.get(prevVideo);
        const nextSt = nextVideo && videoStates.get(nextVideo);
        if (prevSt) prevSt.controllerBlocked = true;
        if (nextSt) nextSt.controllerBlocked = false;
        if (prevVideo && !prevVideo.paused) prevVideo.pause();
        updatePlayback();
        return;
      }

      // Immediately unblock nextVideo and ensure poster img isn't covering it
      const nextSt = nextVideo && videoStates.get(nextVideo);
      if (nextSt) {
        nextSt.controllerBlocked = false;
        nextSt.playRejected = false;
      }
      if (nextVideo) {
        const { poster } = getVideoUI(nextVideo);
        if (poster) poster.hidden = true;
      }

      startVideoAndWait(nextVideo, 600).then(() => {
        if (token !== heroFadeToken) return;
        prevLayer.classList.remove('is-active');
        prevLayer.classList.add('is-leaving');
        nextLayer.classList.remove('is-leaving');
        nextLayer.classList.add('is-active');
        updatePlayback();

        setTimeout(() => {
          if (token !== heroFadeToken) return;
          prevLayer.classList.remove('is-leaving');
          const prevSt = prevVideo && videoStates.get(prevVideo);
          if (prevSt) prevSt.controllerBlocked = true;
          // Pause without resetting currentTime so scrolling back resumes seamlessly
          if (prevVideo && !prevVideo.paused) prevVideo.pause();
        }, 450);
      });
    };
  }

  /* ---------- Templates Showcase (Desktop IO stack + Mobile carousel) ---------- */
  const templatesSection = document.getElementById('templates');
  if (templatesSection) {
    const TPL_KEYS = ['word_flow', 'constellation', 'record_card'];
    const TPL_COPY = [
      'Word flow. Words fly in from far away, in 3D, right on the beat. Works with any lyrics.',
      'Constellation. Every word lights a star, and each line draws itself into a constellation. Needs word-timed lyrics.',
      'Record card. A spinning record with the cover, title and progress. It appears by itself in long instrumental breaks, or keep it as your lock screen. Automatic in breaks.'
    ];

    let sectionInView = false;
    let lastViewedTpl = '';
    const recordView = (tpl) => {
      if (tpl && tpl !== lastViewedTpl) {
        lastViewedTpl = tpl;
        track('template_view', { template: tpl });
      }
    };

    // Desktop elements
    const desktopSteps = Array.from(templatesSection.querySelectorAll('[data-tpl-step]'));
    const desktopTriggers = Array.from(templatesSection.querySelectorAll('[data-tpl-trigger]'));
    const desktopLayers = Array.from(templatesSection.querySelectorAll('[data-tpl-layer]'));
    const liveEl = document.getElementById('tpl-live');
    let desktopActive = 0;
    let fadeToken = 0;

    // Mobile elements
    const carousel = templatesSection.querySelector('.tpl-carousel');
    const mobileCards = Array.from(templatesSection.querySelectorAll('[data-tpl-card]'));
    const mobileDots = Array.from(templatesSection.querySelectorAll('[data-tpl-dot]'));
    let mobileActive = 0;

    const syncRecordSpin = () => {
      const canSpin = sectionInView && !prefersReduced && !document.hidden;
      desktopLayers.forEach((layer) => {
        const card = layer.querySelector('.record-card');
        if (!card) return;
        const active = tplDesktopMq.matches && layer.getAttribute('data-tpl-layer') === TPL_KEYS[desktopActive];
        card.classList.toggle('is-spinning', canSpin && active);
      });
      mobileCards.forEach((cardEl) => {
        const rec = cardEl.querySelector('.record-card');
        if (!rec) return;
        const idx = parseInt(cardEl.getAttribute('data-tpl-index'), 10);
        const active = !tplDesktopMq.matches && idx === mobileActive;
        rec.classList.toggle('is-spinning', canSpin && active);
      });
    };

    const setDesktopActive = (nextIdx, method) => {
      const idx = Math.max(0, Math.min(TPL_KEYS.length - 1, nextIdx));
      const key = TPL_KEYS[idx];

      desktopSteps.forEach((btn, i) => {
        const isCurrent = i === idx;
        btn.classList.toggle('is-active', isCurrent);
        btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
      });
      if (liveEl) liveEl.textContent = TPL_COPY[idx];

      if (idx !== desktopActive) {
        const prevIdx = desktopActive;
        desktopActive = idx;
        const nextLayer = desktopLayers[idx];
        const prevLayer = desktopLayers[prevIdx];
        const nextVideo = nextLayer && nextLayer.querySelector('video[data-autoplay]');
        const prevVideo = prevLayer && prevLayer.querySelector('video[data-autoplay]');
        const token = ++fadeToken;

        // Pre-block all other inactive layers
        desktopLayers.forEach((layer, i) => {
          if (i !== idx && i !== prevIdx) {
            layer.classList.remove('is-active', 'is-leaving');
            const v = layer.querySelector('video[data-autoplay]');
            const st = v && videoStates.get(v);
            if (st) {
              st.controllerBlocked = true;
              if (!v.paused) v.pause();
            }
          }
        });

        if (prefersReduced) {
          desktopLayers.forEach((layer, i) => {
            layer.classList.toggle('is-active', i === idx);
            layer.classList.remove('is-leaving');
            const v = layer.querySelector('video[data-autoplay]');
            const st = v && videoStates.get(v);
            if (st) st.controllerBlocked = i !== idx;
            if (v && i !== idx && !v.paused) {
              v.pause();
              try { v.currentTime = 0; } catch (e) {}
            }
          });
        } else {
          startVideoAndWait(nextVideo, 600).then(() => {
            if (token !== fadeToken) return;
            if (prevLayer) {
              prevLayer.classList.remove('is-active');
              prevLayer.classList.add('is-leaving');
            }
            if (nextLayer) {
              nextLayer.classList.remove('is-leaving');
              nextLayer.classList.add('is-active');
            }
            updatePlayback();

            setTimeout(() => {
              if (token !== fadeToken) return;
              if (prevLayer) prevLayer.classList.remove('is-leaving');
              if (prevVideo) {
                const prevSt = videoStates.get(prevVideo);
                if (prevSt) prevSt.controllerBlocked = true;
                prevVideo.pause();
                try { prevVideo.currentTime = 0; } catch (e) {}
              }
            }, 450);
          });
        }

        if (method) track('template_select', { template: key, method });
      } else {
        const curVideo = desktopLayers[idx] && desktopLayers[idx].querySelector('video[data-autoplay]');
        const curSt = curVideo && videoStates.get(curVideo);
        if (curSt) curSt.controllerBlocked = false;
        desktopLayers.forEach((layer, i) => {
          if (i !== idx) {
            const v = layer.querySelector('video[data-autoplay]');
            const st = v && videoStates.get(v);
            if (st) st.controllerBlocked = true;
          }
        });
        updatePlayback();
      }

      if (sectionInView && tplDesktopMq.matches) recordView(key);
      syncRecordSpin();
    };

    const setMobileActive = (nextIdx, method) => {
      const idx = Math.max(0, Math.min(TPL_KEYS.length - 1, nextIdx));
      const changed = idx !== mobileActive;
      mobileActive = idx;
      const key = TPL_KEYS[idx];

      mobileDots.forEach((dot, i) => {
        const isCurrent = i === idx;
        dot.classList.toggle('is-active', isCurrent);
        dot.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
      });

      mobileCards.forEach((cardEl, i) => {
        const v = cardEl.querySelector('video[data-autoplay]');
        const st = v && videoStates.get(v);
        if (st) st.controllerBlocked = i !== idx;
      });

      updatePlayback();
      if (changed && method) track('template_select', { template: key, method });
      if (sectionInView && !tplDesktopMq.matches) recordView(key);
      syncRecordSpin();
    };

    // Desktop step clicks and ArrowUp/ArrowDown keys
    desktopSteps.forEach((btn, i) => {
      btn.addEventListener('click', () => {
        const trigger = desktopTriggers[i];
        setDesktopActive(i, 'click');
        if (trigger) {
          trigger.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'center' });
        }
      });

      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const dir = e.key === 'ArrowDown' ? 1 : -1;
          const next = (i + dir + desktopSteps.length) % desktopSteps.length;
          desktopSteps[next].focus();
          setDesktopActive(next, 'key');
          const trigger = desktopTriggers[next];
          if (trigger) {
            trigger.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'center' });
          }
        }
      });
    });

    // Mobile dot clicks
    mobileDots.forEach((dot, i) => {
      dot.addEventListener('click', () => {
        setMobileActive(i, 'click');
        const card = mobileCards[i];
        if (card) {
          card.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
        }
      });
    });

    // IntersectionObserver for section visibility
    if ('IntersectionObserver' in window) {
      const secObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          sectionInView = entry.isIntersecting;
          if (sectionInView) {
            const activeKey = tplDesktopMq.matches ? TPL_KEYS[desktopActive] : TPL_KEYS[mobileActive];
            recordView(activeKey);
          }
          syncRecordSpin();
        });
      }, { threshold: 0.1 });
      secObserver.observe(templatesSection);

      // Desktop trigger IO (rootMargin "-45% 0px -45% 0px")
      if (desktopTriggers.length) {
        const triggerObserver = new IntersectionObserver((entries) => {
          if (!tplDesktopMq.matches) return;
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const idx = parseInt(entry.target.getAttribute('data-tpl-trigger'), 10);
              if (Number.isFinite(idx) && idx !== desktopActive) {
                setDesktopActive(idx, 'scroll');
              }
            }
          });
        }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
        desktopTriggers.forEach((t) => triggerObserver.observe(t));
      }

      // Mobile carousel IO so only centered card plays
      if (carousel && mobileCards.length) {
        const cardObserver = new IntersectionObserver((entries) => {
          if (tplDesktopMq.matches) return;
          let bestIdx = -1;
          let bestRatio = 0;
          entries.forEach((entry) => {
            if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
              bestRatio = entry.intersectionRatio;
              bestIdx = parseInt(entry.target.getAttribute('data-tpl-index'), 10);
            }
          });
          if (bestIdx >= 0 && bestRatio >= 0.6) {
            setMobileActive(bestIdx, bestIdx !== mobileActive ? 'swipe' : undefined);
          }
        }, { root: carousel, threshold: [0.6, 0.85] });
        mobileCards.forEach((c) => cardObserver.observe(c));
      }
    }

    document.addEventListener('visibilitychange', syncRecordSpin);
    if (typeof tplDesktopMq.addEventListener === 'function') {
      tplDesktopMq.addEventListener('change', () => {
        if (tplDesktopMq.matches) setDesktopActive(desktopActive);
        else setMobileActive(mobileActive);
      });
    }

    // Initialize active controller state
    if (tplDesktopMq.matches) setDesktopActive(0);
    else setMobileActive(0);
  }

  // Pause Highlights reel record card spin when off screen
  const reelRecordCard = document.querySelector('.reel-card [data-art="record"]');
  if (reelRecordCard && !prefersReduced && 'IntersectionObserver' in window) {
    let reelRecVisible = false;
    const syncReelRec = () => {
      reelRecordCard.classList.toggle('is-spinning', reelRecVisible && !document.hidden);
    };
    reelRecordCard.classList.remove('is-spinning');
    const reelRecObs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        reelRecVisible = entry.isIntersecting;
      });
      syncReelRec();
    }, { threshold: 0.1 });
    reelRecObs.observe(reelRecordCard);
    document.addEventListener('visibilitychange', syncReelRec);
  } else if (reelRecordCard && prefersReduced) {
    reelRecordCard.classList.remove('is-spinning');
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
    },
    {
      title: 'Constellation.',
      serif: 'Every word lights a star.',
      bullets: [
        'Plots each word as a star and connects every line into a constellation.',
        'Requires a lyrics source that provides word-level timing.',
        'Falls back smoothly to Word flow and Record card when word timing is unavailable.'
      ],
      media: { type: 'img', src: 'assets/poster-constellation.jpg', alt: 'Constellation template drawing word-timed stars and connecting lines on the Android lock screen', width: 1080, height: 2400 }
    },
    {
      title: 'Record card.',
      serif: 'A spinning vinyl for the quiet moments.',
      bullets: [
        'Shows a spinning record with the cover, title and progress bar.',
        'Appears automatically during long instrumental breaks.',
        'Can also be kept as your lock-screen template anytime.'
      ],
      media: { type: 'art', id: 'record' }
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
