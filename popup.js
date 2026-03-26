/**
 * Anti-Tab-Detect — Popup Script
 *
 * Toggle butonu ile eklentiyi açıp kapatır.
 * Durum bilgisini background.js üzerinden alır.
 */

const toggleSwitch = document.getElementById('toggleSwitch');
const statusText = document.getElementById('statusText');

// Durumu güncelle (UI)
function updateUI(enabled) {
  toggleSwitch.checked = enabled;
  statusText.textContent = enabled ? 'Aktif' : 'Pasif';
  statusText.className = 'status-text ' + (enabled ? 'active' : 'inactive');
}

// Sayfa açıldığında mevcut durumu al
chrome.runtime.sendMessage({ action: 'getState' }, (response) => {
  if (response) {
    updateUI(response.enabled);
  }
});

// Toggle değiştiğinde background'a bildir
toggleSwitch.addEventListener('change', () => {
  chrome.runtime.sendMessage({ action: 'toggle' }, (response) => {
    if (response) {
      updateUI(response.enabled);
    }
  });
});
