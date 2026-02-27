// ── Popup Script ──

const els = {
  actionType: document.getElementById('action-type'),
  limitSlider: document.getElementById('limit-slider'),
  limit: document.getElementById('limit'),
  delaySlider: document.getElementById('delay-slider'),
  delay: document.getElementById('delay'),
  addNote: document.getElementById('add-note'),
  noteSection: document.getElementById('note-section'),
  noteText: document.getElementById('note-text'),
  charCount: document.getElementById('char-count'),
  startBtn: document.getElementById('start-btn'),
  stopBtn: document.getElementById('stop-btn'),
  sentCount: document.getElementById('sent-count'),
  skippedCount: document.getElementById('skipped-count'),
  failedCount: document.getElementById('failed-count'),
  statusText: document.getElementById('status-text'),
  progressBar: document.getElementById('progress-bar'),
};

// ── Sync sliders and number inputs ──
function syncInputs(slider, number) {
  slider.addEventListener('input', () => { number.value = slider.value; });
  number.addEventListener('input', () => { slider.value = number.value; });
}
syncInputs(els.limitSlider, els.limit);
syncInputs(els.delaySlider, els.delay);

// ── Toggle note section ──
els.addNote.addEventListener('change', () => {
  els.noteSection.style.display = els.addNote.checked ? 'block' : 'none';
});

els.noteText.addEventListener('input', () => {
  els.charCount.textContent = els.noteText.value.length;
});

// ── Load saved settings ──
chrome.storage.local.get(
  ['actionType', 'limit', 'delay', 'addNote', 'noteText'],
  (data) => {
    if (data.actionType) els.actionType.value = data.actionType;
    if (data.limit) {
      els.limit.value = data.limit;
      els.limitSlider.value = data.limit;
    }
    if (data.delay) {
      els.delay.value = data.delay;
      els.delaySlider.value = data.delay;
    }
    if (data.addNote) {
      els.addNote.checked = data.addNote;
      els.noteSection.style.display = 'block';
    }
    if (data.noteText) {
      els.noteText.value = data.noteText;
      els.charCount.textContent = data.noteText.length;
    }
  }
);

// ── Save settings helper ──
function saveSettings() {
  chrome.storage.local.set({
    actionType: els.actionType.value,
    limit: parseInt(els.limit.value, 10),
    delay: parseInt(els.delay.value, 10),
    addNote: els.addNote.checked,
    noteText: els.noteText.value,
  });
}

// ── Start button ──
els.startBtn.addEventListener('click', async () => {
  saveSettings();

  const config = {
    action: 'START_AUTO_CONNECT',
    actionType: els.actionType.value,
    limit: parseInt(els.limit.value, 10),
    delay: parseInt(els.delay.value, 10),
    addNote: els.addNote.checked,
    noteText: els.noteText.value,
  };

  els.startBtn.disabled = true;
  els.stopBtn.disabled = false;
  els.statusText.textContent = 'Starting...';
  els.progressBar.style.width = '0%';
  els.sentCount.textContent = '0';
  els.skippedCount.textContent = '0';
  els.failedCount.textContent = '0';

  // Send message to the content script
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !tab.url.includes('linkedin.com')) {
    els.statusText.textContent = '❌ Please open LinkedIn first!';
    els.startBtn.disabled = false;
    els.stopBtn.disabled = true;
    return;
  }

  // Try to inject the content script first if it isn't loaded
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js'],
    });
  } catch (e) {
    // Content script may already be injected – that's fine
    console.log('Content script injection:', e.message);
  }

  // Small delay to let the script initialize
  await new Promise((r) => setTimeout(r, 500));

  // Send the start command
  try {
    chrome.tabs.sendMessage(tab.id, config, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Send message error:', chrome.runtime.lastError.message);
        els.statusText.textContent =
          '❌ Could not connect to LinkedIn page. Try refreshing the page.';
        els.startBtn.disabled = false;
        els.stopBtn.disabled = true;
      }
    });
  } catch (err) {
    els.statusText.textContent = '❌ Error: ' + err.message;
    els.startBtn.disabled = false;
    els.stopBtn.disabled = true;
  }
});

// ── Stop button ──
els.stopBtn.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    chrome.tabs.sendMessage(tab.id, { action: 'STOP_AUTO_CONNECT' });
  }
  els.startBtn.disabled = false;
  els.stopBtn.disabled = true;
  els.statusText.textContent = 'Stopped by user.';
});

// ── Listen for progress updates from content script ──
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'PROGRESS_UPDATE') {
    els.sentCount.textContent = msg.sent;
    els.skippedCount.textContent = msg.skipped;
    els.failedCount.textContent = msg.failed;
    els.statusText.textContent = msg.status;

    const total = msg.limit || 1;
    const done = msg.sent + msg.skipped + msg.failed;
    const pct = Math.min((done / total) * 100, 100);
    els.progressBar.style.width = pct + '%';
  }

  if (msg.action === 'AUTO_CONNECT_DONE') {
    els.startBtn.disabled = false;
    els.stopBtn.disabled = true;
    els.statusText.textContent = `✅ Done! Sent: ${msg.sent}, Skipped: ${msg.skipped}, Failed: ${msg.failed}`;
    els.progressBar.style.width = '100%';
  }
});
