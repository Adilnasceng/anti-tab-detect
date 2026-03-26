/**
 * Anti-Tab-Detect — Background Service Worker
 *
 * Content script'i dinamik olarak kaydeder/kaldırır.
 * Toggle durumuna göre ikonu günceller.
 */

const SCRIPT_ID = 'anti-tab-detect-main';

// Content script'i dinamik olarak kaydet
async function registerContentScript() {
  try {
    // Önce mevcut kaydı kaldır (varsa)
    await unregisterContentScript();

    await chrome.scripting.registerContentScripts([{
      id: SCRIPT_ID,
      matches: ['<all_urls>'],
      js: ['content.js'],
      runAt: 'document_start',
      world: 'MAIN',
      allFrames: true
    }]);

    console.log('[Anti-Tab-Detect] Content script kaydedildi.');
  } catch (err) {
    console.error('[Anti-Tab-Detect] Script kayıt hatası:', err);
  }
}

// Content script kaydını kaldır
async function unregisterContentScript() {
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
  } catch (err) {
    // Kayıt yoksa hata fırlatır, yok sayılabilir
  }
}

// İkonu duruma göre güncelle
async function updateIcon(enabled) {
  const suffix = enabled ? 'on' : 'off';
  await chrome.action.setIcon({
    path: {
      '16': `icons/icon-${suffix}-16.png`,
      '48': `icons/icon-${suffix}-48.png`
    }
  });
  // Başlık güncelle
  await chrome.action.setTitle({
    title: enabled ? 'Anti-Tab-Detect: Aktif' : 'Anti-Tab-Detect: Pasif'
  });
}

// Duruma göre script'i kaydet veya kaldır ve ikonu güncelle
async function applyState(enabled) {
  if (enabled) {
    await registerContentScript();
  } else {
    await unregisterContentScript();
  }
  await updateIcon(enabled);
}

// Eklenti ilk kurulduğunda veya güncellendiğinde
chrome.runtime.onInstalled.addListener(async () => {
  // Varsayılan durum: aktif
  const { enabled } = await chrome.storage.local.get({ enabled: true });
  await chrome.storage.local.set({ enabled });
  await applyState(enabled);
  console.log('[Anti-Tab-Detect] Eklenti kuruldu. Durum:', enabled ? 'Aktif' : 'Pasif');
});

// Tarayıcı yeniden başlatıldığında
chrome.runtime.onStartup.addListener(async () => {
  const { enabled } = await chrome.storage.local.get({ enabled: true });
  await applyState(enabled);
  console.log('[Anti-Tab-Detect] Tarayıcı başlatıldı. Durum:', enabled ? 'Aktif' : 'Pasif');
});

// Popup'tan gelen toggle mesajlarını dinle
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'toggle') {
    (async () => {
      const { enabled } = await chrome.storage.local.get({ enabled: true });
      const newState = !enabled;
      await chrome.storage.local.set({ enabled: newState });
      await applyState(newState);
      sendResponse({ enabled: newState });
    })();
    return true; // Asenkron yanıt için
  }

  if (message.action === 'getState') {
    (async () => {
      const { enabled } = await chrome.storage.local.get({ enabled: true });
      sendResponse({ enabled });
    })();
    return true;
  }
});
