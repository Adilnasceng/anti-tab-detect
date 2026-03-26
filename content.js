/**
 * Anti-Tab-Detect — Content Script (MAIN World)
 *
 * Bu script sayfanın kendi JS context'inde çalışır ve web sitelerinin
 * sekme değiştirme / sayfa terk etme algılamasını tamamen engeller.
 *
 * Engellenen yöntemler:
 * - Page Visibility API (visibilityState, hidden)
 * - Event listener'lar (blur, focus, visibilitychange vb.)
 * - Inline handler'lar (onblur, onfocus, onvisibilitychange)
 * - document.hasFocus()
 * - requestAnimationFrame throttle algılama + performance.now/Date.now tutarlılığı
 * - IntersectionObserver tabanlı algılama
 * - Web Audio API (AudioContext.state) algılama
 * - Idle Detection API (IdleDetector) algılama
 */

(function () {
  'use strict';

  const LOG_PREFIX = '[Anti-Tab-Detect]';

  // =========================================================================
  // 1) ENGELLENEN EVENT LİSTESİ
  // =========================================================================
  const BLOCKED_EVENTS = [
    'visibilitychange',
    'webkitvisibilitychange',
    'mozvisibilitychange',
    'pagehide',
    'pageshow',
    'blur',
    'focus',
    'focusin',
    'focusout',
    'mouseenter',
    'mouseleave',
    'mouseover',
    'mouseout'
  ];

  // =========================================================================
  // 2) PAGE VISIBILITY API OVERRIDE
  // =========================================================================
  // document.visibilityState her zaman "visible" dönsün
  Object.defineProperty(Document.prototype, 'visibilityState', {
    get: function () {
      return 'visible';
    },
    configurable: true
  });

  // document.hidden her zaman false dönsün
  Object.defineProperty(Document.prototype, 'hidden', {
    get: function () {
      return false;
    },
    configurable: true
  });

  // Webkit prefix'li versiyonlar
  Object.defineProperty(Document.prototype, 'webkitVisibilityState', {
    get: function () {
      return 'visible';
    },
    configurable: true
  });

  Object.defineProperty(Document.prototype, 'webkitHidden', {
    get: function () {
      return false;
    },
    configurable: true
  });

  // =========================================================================
  // 3) document.hasFocus() — HER ZAMAN TRUE
  // =========================================================================
  Document.prototype.hasFocus = function () {
    return true;
  };

  // =========================================================================
  // 4) EventTarget.prototype.addEventListener OVERRIDE
  //    Engellenen event'ler için listener eklenmesini engelle
  // =========================================================================
  const originalAddEventListener = EventTarget.prototype.addEventListener;
  const originalRemoveEventListener = EventTarget.prototype.removeEventListener;

  EventTarget.prototype.addEventListener = function (type, listener, options) {
    // Engellenen event mi kontrol et
    if (BLOCKED_EVENTS.includes(type)) {
      // Window ve Document üzerindeki engellenen event'leri sustur
      if (this === window || this === document || this instanceof Document) {
        console.debug(LOG_PREFIX, `addEventListener engellendi: "${type}"`);
        return; // Listener eklenmez
      }
    }
    // Diğer event'ler normal şekilde eklenir
    return originalAddEventListener.call(this, type, listener, options);
  };

  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    if (BLOCKED_EVENTS.includes(type)) {
      if (this === window || this === document || this instanceof Document) {
        return; // Zaten eklenmediği için kaldırmaya gerek yok
      }
    }
    return originalRemoveEventListener.call(this, type, listener, options);
  };

  // =========================================================================
  // 5) INLINE HANDLER'LARI DEVRE DIŞI BIRAKMA
  //    window.onblur, window.onfocus, document.onvisibilitychange vb.
  // =========================================================================
  const inlineHandlers = {
    window: ['onblur', 'onfocus', 'onpageshow', 'onpagehide', 'onmouseenter', 'onmouseleave'],
    document: ['onvisibilitychange', 'onmouseenter', 'onmouseleave', 'onfocusin', 'onfocusout']
  };

  // Window üzerindeki inline handler'ları kilitle
  inlineHandlers.window.forEach(function (handler) {
    Object.defineProperty(window, handler, {
      get: function () { return null; },
      set: function () {
        console.debug(LOG_PREFIX, `Inline handler engellendi: window.${handler}`);
      },
      configurable: true
    });
  });

  // Document üzerindeki inline handler'ları kilitle
  inlineHandlers.document.forEach(function (handler) {
    Object.defineProperty(document, handler, {
      get: function () { return null; },
      set: function () {
        console.debug(LOG_PREFIX, `Inline handler engellendi: document.${handler}`);
      },
      configurable: true
    });
  });

  // =========================================================================
  // 6) GELİŞMİŞ rAF + performance.now() + Date.now() TUTARLILIĞI
  //    Sekme arka plandayken rAF throttle edilir (~1fps). Bazı siteler
  //    rAF timestamp, performance.now() ve Date.now() arasındaki farkı
  //    karşılaştırarak sekme değişikliğini tespit eder.
  //    Bu bölüm üçünü de tutarlı şekilde simüle eder.
  // =========================================================================
  const originalRAF = window.requestAnimationFrame;
  const originalPerfNow = performance.now.bind(performance);
  const originalDateNow = Date.now;

  let lastRealTime = originalPerfNow();  // Gerçek zaman (referans)
  let lastFakeTime = lastRealTime;       // Sahte zaman (siteler bunu görür)
  let timeOffset = 0;                    // Birikmiş zaman farkı
  const TARGET_INTERVAL = 16.67;         // ~60fps (ms cinsinden)
  const THROTTLE_THRESHOLD = 200;        // Bu ms'den büyük boşluk = throttle

  // Zaman farkını güncelle — throttle tespit edilirse sahte zamanı düzelt
  function updateTimeOffset() {
    const realNow = originalPerfNow();
    const elapsed = realNow - lastRealTime;

    if (elapsed > THROTTLE_THRESHOLD) {
      // Arka plana geçilmiş — gerçek süre yerine 16.67ms artış simüle et
      timeOffset += elapsed - TARGET_INTERVAL;
      console.debug(LOG_PREFIX, `Zaman boşluğu gizlendi: ${elapsed.toFixed(0)}ms → ${TARGET_INTERVAL.toFixed(0)}ms`);
    }

    lastRealTime = realNow;
    lastFakeTime = realNow - timeOffset;
    return lastFakeTime;
  }

  // requestAnimationFrame — düzeltilmiş timestamp gönder
  window.requestAnimationFrame = function (callback) {
    return originalRAF.call(window, function (_timestamp) {
      const correctedTime = updateTimeOffset();
      callback(correctedTime);
    });
  };

  // performance.now() — düzeltilmiş zaman döndür
  performance.now = function () {
    const realNow = originalPerfNow();
    return realNow - timeOffset;
  };

  // Date.now() — performance.now ile tutarlı olsun
  Date.now = function () {
    const realDateNow = originalDateNow();
    return realDateNow - timeOffset;
  };

  // =========================================================================
  // 7) IntersectionObserver OVERRIDE
  //    Callback'e her zaman isIntersecting: true gönder
  // =========================================================================
  const OriginalIntersectionObserver = window.IntersectionObserver;

  if (OriginalIntersectionObserver) {
    window.IntersectionObserver = function (callback, options) {
      // Orijinal callback'i sarmalayarak her zaman "görünür" raporu ver
      const wrappedCallback = function (entries, observer) {
        // Her entry'yi "tamamen görünür" olarak değiştir
        const fakeEntries = entries.map(function (entry) {
          return new Proxy(entry, {
            get: function (target, prop) {
              if (prop === 'isIntersecting') return true;
              if (prop === 'intersectionRatio') return 1.0;
              if (prop === 'isVisible') return true;
              const value = target[prop];
              if (typeof value === 'function') {
                return value.bind(target);
              }
              return value;
            }
          });
        });
        callback(fakeEntries, observer);
      };

      return new OriginalIntersectionObserver(wrappedCallback, options);
    };

    // Prototype'ı koru (instanceof kontrolleri için)
    window.IntersectionObserver.prototype = OriginalIntersectionObserver.prototype;
    Object.defineProperty(window.IntersectionObserver, 'name', {
      value: 'IntersectionObserver'
    });
  }

  // =========================================================================
  // 8) WEB AUDIO API — AudioContext.state ALGILAMA ENGELLEMESİ
  //    Chrome, arka plan sekmelerinde AudioContext'i "suspended" yapar.
  //    Bazı siteler bunu dinleyerek sekme değişikliğini tespit eder.
  //    Bu bölüm state'i her zaman "running" gösterir ve onstatechange'i susturur.
  // =========================================================================
  const audioContextTypes = ['AudioContext', 'webkitAudioContext'];

  audioContextTypes.forEach(function (ctxName) {
    const OriginalCtx = window[ctxName];
    if (!OriginalCtx) return;

    // AudioContext.prototype.state — her zaman "running" dönsün
    Object.defineProperty(OriginalCtx.prototype, 'state', {
      get: function () {
        return 'running';
      },
      configurable: true
    });

    // onstatechange inline handler'ını sustur
    Object.defineProperty(OriginalCtx.prototype, 'onstatechange', {
      get: function () { return null; },
      set: function () {
        console.debug(LOG_PREFIX, `${ctxName}.onstatechange engellendi`);
      },
      configurable: true
    });

    // addEventListener ile eklenen "statechange" event'ini de engelle
    const origCtxAddListener = OriginalCtx.prototype.addEventListener;
    OriginalCtx.prototype.addEventListener = function (type, listener, options) {
      if (type === 'statechange') {
        console.debug(LOG_PREFIX, `${ctxName} statechange listener engellendi`);
        return;
      }
      return origCtxAddListener.call(this, type, listener, options);
    };

    console.debug(LOG_PREFIX, `${ctxName} koruması aktif`);
  });

  // =========================================================================
  // 9) IDLE DETECTION API — IdleDetector OVERRIDE
  //    IdleDetector API, kullanıcının bilgisayar başında olup olmadığını
  //    (idle/active) ve ekranın kilitli olup olmadığını algılar.
  //    Bu bölüm IdleDetector'ı tamamen etkisizleştirir — her zaman
  //    userState: "active", screenState: "unlocked" raporu verir.
  // =========================================================================
  if (window.IdleDetector) {
    const OriginalIdleDetector = window.IdleDetector;

    window.IdleDetector = function () {
      const detector = new OriginalIdleDetector();

      // userState ve screenState her zaman aktif göstersin
      Object.defineProperty(detector, 'userState', {
        get: function () { return 'active'; },
        configurable: true
      });

      Object.defineProperty(detector, 'screenState', {
        get: function () { return 'unlocked'; },
        configurable: true
      });

      // start() metodunu override et — başlatır ama change event'lerini susturur
      const originalStart = detector.start.bind(detector);
      detector.start = async function (options) {
        try {
          await originalStart(options);
        } catch (e) {
          // İzin reddedilirse sessizce devam et
        }
        console.debug(LOG_PREFIX, 'IdleDetector başlatıldı (override aktif)');
        return undefined;
      };

      // onchange handler'ını sustur
      Object.defineProperty(detector, 'onchange', {
        get: function () { return null; },
        set: function () {
          console.debug(LOG_PREFIX, 'IdleDetector.onchange engellendi');
        },
        configurable: true
      });

      // addEventListener ile "change" event'ini engelle
      const origDetectorAddListener = detector.addEventListener.bind(detector);
      detector.addEventListener = function (type, listener, options) {
        if (type === 'change') {
          console.debug(LOG_PREFIX, 'IdleDetector change listener engellendi');
          return;
        }
        return origDetectorAddListener(type, listener, options);
      };

      return detector;
    };

    // Prototype ve static metodları koru
    window.IdleDetector.prototype = OriginalIdleDetector.prototype;
    Object.defineProperty(window.IdleDetector, 'name', { value: 'IdleDetector' });

    // requestPermission — her zaman "granted" dönsün
    window.IdleDetector.requestPermission = async function () {
      console.debug(LOG_PREFIX, 'IdleDetector.requestPermission → "granted"');
      return 'granted';
    };

    console.debug(LOG_PREFIX, 'IdleDetector koruması aktif');
  }

  // =========================================================================
  // BAŞARILI YÜKLEME LOGU
  // =========================================================================
  console.log(
    `%c${LOG_PREFIX} Aktif — Tüm sekme algılama yöntemleri engelleniyor.`,
    'color: #00c853; font-weight: bold; font-size: 13px;'
  );

})();
