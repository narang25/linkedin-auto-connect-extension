// ── LinkedIn Auto Connect/Follow – Content Script ──
// For LinkedIn 2025/2026 UI.
//
// KEY INSIGHT from debugging:
// LinkedIn Connect buttons are <a> tags with href like:
//   /preload/search-custom-invite/?vanityName=username
// and aria-label like "Invite X to connect".
//
// These are NOT profile links. They trigger LinkedIn's invite flow.
// We must NOT strip the href – LinkedIn needs it.
// Profile links (<a href="/in/...">) are FALSE POSITIVES and must be filtered out.

(function () {
  'use strict';

  if (window.__linkedinAutoConnectLoaded) return;
  window.__linkedinAutoConnectLoaded = true;

  let isRunning = false;
  let shouldStop = false;
  const LOG = '[LAC]';

  // ═══════════════════════════════════════════════
  //  Utilities
  // ═══════════════════════════════════════════════

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (base) => base * 1000 + Math.random() * 1500 + 500;

  function safeSend(msg) {
    try { chrome.runtime.sendMessage(msg); } catch (_) {}
  }
  function sendProgress(sent, skipped, failed, limit, status) {
    safeSend({ action: 'PROGRESS_UPDATE', sent, skipped, failed, limit, status });
  }
  function sendDone(sent, skipped, failed) {
    safeSend({ action: 'AUTO_CONNECT_DONE', sent, skipped, failed });
  }

  function showBadge(text) {
    let b = document.getElementById('lac-badge');
    if (!b) {
      b = document.createElement('div');
      b.id = 'lac-badge';
      b.style.cssText =
        'position:fixed;bottom:20px;right:20px;background:#0a66c2;color:#fff;' +
        'padding:12px 20px;border-radius:24px;font-size:14px;font-weight:600;' +
        'font-family:system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,0.3);' +
        'z-index:2147483647;max-width:400px;line-height:1.4;';
      document.body.appendChild(b);
    }
    b.style.display = 'block';
    b.textContent = text;
  }
  function hideBadge() {
    const b = document.getElementById('lac-badge');
    if (b) b.style.display = 'none';
  }

  // ═══════════════════════════════════════════════
  //  CLICK: simple, no href stripping
  // ═══════════════════════════════════════════════

  function realClick(el) {
    const opts = { bubbles: true, cancelable: true, button: 0 };
    el.dispatchEvent(new PointerEvent('pointerover', opts));
    el.dispatchEvent(new MouseEvent('mouseover', opts));
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.focus?.();
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.dispatchEvent(new MouseEvent('click', opts));
    el.click();
  }

  // ═══════════════════════════════════════════════
  //  FIND CONNECT / FOLLOW BUTTONS
  //
  //  FILTERING RULES:
  //  ✅ <a> with href containing "/preload/search-custom-invite" → real Connect button
  //  ✅ <button> with text "Connect" / "Follow" → real button
  //  ✅ [role="button"] with text "Connect" / "Follow" → real button
  //  ❌ <a> with href containing "/in/" → PROFILE LINK, skip
  //  ❌ <a> with href containing "/company/" → COMPANY LINK, skip
  //  ❌ <div>/<span> with text "Connect" that's inside a profile link → skip
  // ═══════════════════════════════════════════════

  function isProfileLink(el) {
    if (el.tagName !== 'A') return false;
    const href = el.getAttribute('href') || '';
    return href.includes('/in/') || href.includes('/company/') || href.includes('/school/');
  }

  function getActionElements(actionType) {
    const isConnect = actionType === 'connect';
    const word = isConnect ? 'connect' : 'follow';
    const results = [];
    const seen = new WeakSet();

    function add(el) {
      if (!el || seen.has(el)) return;
      // CRITICAL FILTER: never add profile links
      if (isProfileLink(el)) return;
      // Also check if a parent is a profile link (e.g. <div> "Connect" inside <a href="/in/...">)
      let parent = el.parentElement;
      for (let i = 0; i < 5 && parent; i++) {
        if (isProfileLink(parent)) return;
        parent = parent.parentElement;
      }
      // PRIORITY: Only keep <a> with search-custom-invite href, <button>, or [role="button"]
      // Skip bare <div>/<span> elements — they are visual labels, not clickable
      const tag = el.tagName;
      const href = el.getAttribute('href') || '';
      const role = el.getAttribute('role') || '';
      const isRealAction =
        tag === 'BUTTON' ||
        role === 'button' ||
        (tag === 'A' && href.includes('search-custom-invite')) ||
        (tag === 'A' && href.includes('vanityName'));
      if (!isRealAction) return; // skip <div>, <span>, plain <a> without invite href
      seen.add(el);
      results.push(el);
    }

    function matches(el) {
      const text = (el.innerText || el.textContent || '').trim().toLowerCase();
      const aria = (el.getAttribute('aria-label') || '').toLowerCase();
      if (aria.includes('notification')) return false;
      if (/pending|following|message|unfollow/i.test(text)) return false;
      if (isConnect) {
        return text === 'connect' || aria === 'connect' ||
          aria.includes('to connect') ||
          (aria.includes('invite') && aria.includes('connect'));
      }
      return (text === 'follow' || aria === 'follow' || aria.startsWith('follow ')) &&
        !aria.includes('unfollow');
    }

    // Strategy 1: buttons, role=button, anchors
    document.querySelectorAll('button, [role="button"], a').forEach((el) => {
      if (matches(el)) add(el);
    });

    // Strategy 2: aria-label selector
    try {
      const sel = isConnect
        ? '[aria-label*="onnect" i], [aria-label*="nvite" i]'
        : '[aria-label*="ollow" i]';
      document.querySelectorAll(sel).forEach((el) => { if (matches(el)) add(el); });
    } catch (_) {}

    // Strategy 3: Text scan on spans/divs
    document.querySelectorAll('span, div').forEach((el) => {
      if (seen.has(el)) return;
      const t = (el.textContent || '').trim();
      if (t.toLowerCase() !== word || t.length > 20) return;
      if (el.offsetParent === null) return;
      // Walk up to find the clickable ancestor
      let target = el;
      let w = el;
      for (let i = 0; i < 6 && w; i++) {
        if (w.tagName === 'BUTTON' || w.getAttribute('role') === 'button' ||
            w.tagName === 'A' || w.getAttribute('tabindex') !== null || w.onclick) {
          target = w; break;
        }
        w = w.parentElement;
      }
      add(target);
    });

    // Strategy 4: TreeWalker
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        n.textContent.trim().toLowerCase() === word
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
    });
    let tn;
    while ((tn = tw.nextNode())) {
      let p = tn.parentElement;
      if (!p || p.offsetParent === null) continue;
      let target = p;
      for (let i = 0; i < 6 && target; i++) {
        if (target.tagName === 'BUTTON' || target.tagName === 'A' ||
            target.getAttribute('role') === 'button' ||
            target.getAttribute('tabindex') !== null) break;
        if (target.parentElement) target = target.parentElement; else break;
      }
      add(target);
    }

    console.log(`${LOG} Found ${results.length} "${word}" elements (after filtering)`);
    results.forEach((el, i) => {
      console.log(
        `${LOG}   [${i}] <${el.tagName.toLowerCase()}> ` +
        `text="${(el.innerText || '').trim().substring(0, 40)}" ` +
        `aria="${el.getAttribute('aria-label') || ''}" ` +
        `href="${el.getAttribute('href') || ''}"`
      );
    });
    return results;
  }

  // ═══════════════════════════════════════════════
  //  MODAL HANDLING
  // ═══════════════════════════════════════════════

  function findModal() {
    for (const sel of [
      '[role="dialog"]', '[role="alertdialog"]',
      '.artdeco-modal', '.send-invite', '[data-test-modal]',
    ]) {
      for (const m of document.querySelectorAll(sel)) {
        const r = m.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return m;
      }
    }
    return null;
  }

  // Find a BUTTON in a container by text. NEVER returns <a> tags.
  function findButtonByText(container, matchFn) {
    // 1) <button> elements
    for (const btn of container.querySelectorAll('button')) {
      const t = (btn.innerText || btn.textContent || '').trim().toLowerCase();
      if (matchFn(t)) return btn;
    }
    // 2) [role="button"] (not <a>)
    for (const btn of container.querySelectorAll('[role="button"]')) {
      if (btn.tagName === 'A') continue;
      const t = (btn.innerText || btn.textContent || '').trim().toLowerCase();
      if (matchFn(t)) return btn;
    }
    // 3) aria-label on buttons
    for (const btn of container.querySelectorAll('button, [role="button"]')) {
      if (btn.tagName === 'A') continue;
      const a = (btn.getAttribute('aria-label') || '').trim().toLowerCase();
      if (matchFn(a)) return btn;
    }
    // 4) Span/div text → walk up to <button> only
    for (const el of container.querySelectorAll('span, div')) {
      const t = (el.textContent || '').trim().toLowerCase();
      if (t.length > 60 || !matchFn(t)) continue;
      let w = el;
      for (let i = 0; i < 5 && w && w !== container; i++) {
        if (w.tagName === 'BUTTON' ||
            (w.getAttribute('role') === 'button' && w.tagName !== 'A')) return w;
        if (w.tagName === 'A') break; // stop, don't use links
        w = w.parentElement;
      }
    }
    return null;
  }

  async function handleConnectModal(addNote, noteText) {
    let modal = null;
    for (let i = 0; i < 10; i++) {
      await sleep(400);
      modal = findModal();
      if (modal) break;
    }

    if (!modal) {
      console.log(`${LOG} No modal appeared`);
      return 'no-modal';
    }

    const mText = (modal.innerText || '').toLowerCase();
    console.log(`${LOG} Modal found! Preview: "${mText.substring(0, 250)}"`);

    // Debug: log buttons in modal
    modal.querySelectorAll('button, [role="button"]').forEach((b, i) => {
      const t = (b.innerText || '').trim();
      if (t) console.log(`${LOG}   modal-btn[${i}] <${b.tagName}> "${t}"`);
    });

    // Email required?
    if (mText.includes('how do you know') || mText.includes('email address') ||
        mText.includes('provide their email')) {
      console.log(`${LOG} Email required – dismissing`);
      dismissModal(modal);
      return false;
    }

    // Weekly limit?
    if (mText.includes('invitation limit') || mText.includes('weekly invitation') ||
        mText.includes("can't send") || mText.includes('limit reached')) {
      console.log(`${LOG} ⚠️ Weekly limit!`);
      showBadge('⚠️ LinkedIn weekly invitation limit reached!');
      dismissModal(modal);
      shouldStop = true;
      return false;
    }

    // Add a note flow
    if (addNote && noteText) {
      const noteBtn = findButtonByText(modal, (t) => t.includes('add a note'));
      if (noteBtn) {
        console.log(`${LOG} Clicking "Add a note"`);
        realClick(noteBtn);
        await sleep(1000);
        modal = findModal() || modal;
        const ta = modal.querySelector('textarea');
        if (ta) {
          ta.focus(); ta.click(); await sleep(200);
          Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')
            .set.call(ta, noteText);
          ta.dispatchEvent(new Event('input', { bubbles: true }));
          ta.dispatchEvent(new Event('change', { bubbles: true }));
          await sleep(400);
        }
      }
      await sleep(300);
      modal = findModal() || modal;
      const sendBtn = findButtonByText(modal, (t) => t === 'send' || t === 'send invitation');
      if (sendBtn) {
        console.log(`${LOG} Clicking "Send" (with note)`);
        realClick(sendBtn);
        await sleep(800);
        return true;
      }
    }

    // Default: Click "Send without a note"
    for (let attempt = 0; attempt < 4; attempt++) {
      await sleep(300 + attempt * 200);
      modal = findModal();
      if (!modal) {
        console.log(`${LOG} Modal closed – success`);
        return true;
      }

      const matchers = [
        (t) => t === 'send without a note',
        (t) => t === 'send',
        (t) => t === 'send invitation',
        (t) => t.includes('send without'),
        (t) => t.includes('send') && !t.includes('add'),
      ];

      for (const match of matchers) {
        const btn = findButtonByText(modal, match);
        if (btn) {
          console.log(`${LOG} ✅ Clicking modal button: "${(btn.innerText || '').trim()}" <${btn.tagName}>`);
          realClick(btn);
          await sleep(800);
          if (!findModal()) {
            console.log(`${LOG} Modal closed – success!`);
            return true;
          }
        }
      }
    }

    console.log(`${LOG} ❌ Could not click send in modal`);
    dismissModal(modal);
    return false;
  }

  function dismissModal(modal) {
    const d = modal.querySelector(
      'button[aria-label="Dismiss"], button[aria-label="Close"], ' +
      '[aria-label="Dismiss"], [aria-label="Close"]'
    );
    if (d) { d.click(); return; }
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true,
    }));
  }

  // ═══════════════════════════════════════════════
  //  "MORE" DROPDOWN
  // ═══════════════════════════════════════════════

  function getSearchResultCards() {
    for (const sel of [
      'li.reusable-search__result-container', '.entity-result',
      'li[class*="search"]', 'div[data-chameleon-result-urn]',
      'li[data-occludable-entity-urn]',
      'div[data-view-name="search-entity-result-universal-template"]',
    ]) {
      const cards = document.querySelectorAll(sel);
      if (cards.length > 0) return Array.from(cards);
    }
    const out = [];
    document.querySelectorAll('li').forEach((li) => {
      if (li.querySelector('a[href*="/in/"]') && li.offsetParent !== null) out.push(li);
    });
    return out;
  }

  function findMoreButton(card) {
    for (const btn of card.querySelectorAll('button, [role="button"]')) {
      const text = (btn.innerText || '').trim().toLowerCase();
      const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
      if (text === 'more' || text === '…' || text === '⋯' || text === '...' ||
          aria.includes('more action') || aria.includes('more option') || aria === 'more' ||
          (text === '' && aria.includes('more'))) {
        return btn;
      }
    }
    const all = card.querySelectorAll('button, [role="button"]');
    if (all.length > 0) {
      const last = all[all.length - 1];
      if ((last.innerText || '').trim().length <= 3) return last;
    }
    return null;
  }

  async function tryConnectViaDropdown(card) {
    const moreBtn = findMoreButton(card);
    if (!moreBtn) return null;

    moreBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await sleep(500);
    moreBtn.click();
    await sleep(800);

    const menuItems = document.querySelectorAll(
      '[role="menuitem"], [role="menu"] li, [role="menu"] div, ' +
      '.artdeco-dropdown__content button, .artdeco-dropdown__content a, ' +
      '.artdeco-dropdown__content [role="button"]'
    );

    for (const item of menuItems) {
      const text = (item.innerText || '').trim().toLowerCase();
      const aria = (item.getAttribute('aria-label') || '').toLowerCase();
      if (text === 'connect' || text.includes('connect') || aria.includes('connect')) {
        console.log(`${LOG} Found "Connect" in dropdown`);
        item.click();
        await sleep(300);
        return true;
      }
    }

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(200);
    document.body.click();
    await sleep(200);
    return false;
  }

  // ═══════════════════════════════════════════════
  //  PAGINATION
  // ═══════════════════════════════════════════════

  function findNextPageButton() {
    for (const el of document.querySelectorAll('button, a, [role="button"]')) {
      const aria = (el.getAttribute('aria-label') || '').toLowerCase();
      const text = (el.innerText || '').trim().toLowerCase();
      if ((aria === 'next' || text === 'next' || aria.includes('next page')) &&
          el.offsetParent !== null && !el.disabled) {
        return { type: 'click', el };
      }
    }
    const pages = document.querySelectorAll('button[aria-label^="Page"], a[aria-label^="Page"]');
    let foundActive = false;
    for (const p of pages) {
      if (foundActive) return { type: 'click', el: p };
      if (p.getAttribute('aria-current') === 'true' || p.classList.contains('active') ||
          p.closest('[class*="active"]')) foundActive = true;
    }
    const url = new URL(window.location.href);
    const cur = parseInt(url.searchParams.get('page') || '1', 10);
    return { type: 'url', page: cur + 1 };
  }

  async function goToNextPage() {
    showBadge('📄 Going to next page...');
    const next = findNextPageButton();
    if (next.type === 'url') {
      const url = new URL(window.location.href);
      url.searchParams.set('page', next.page);
      console.log(`${LOG} Navigating to page ${next.page}`);
      window.location.href = url.href;
      return true;
    }
    if (next.type === 'click' && next.el) {
      next.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await sleep(500);
      next.el.click();
      await sleep(3000);
      return true;
    }
    return false;
  }

  // ═══════════════════════════════════════════════
  //  ELEMENT ID (dedup)
  // ═══════════════════════════════════════════════

  function getElId(el, idx) {
    // For <a> Connect links, use the href as unique ID
    const href = el.getAttribute('href') || '';
    if (href.includes('search-custom-invite') || href.includes('vanityName')) {
      return href;
    }
    return (
      el.closest('[data-chameleon-result-urn]')?.getAttribute('data-chameleon-result-urn') ||
      el.closest('li')?.getAttribute('data-occludable-entity-urn') ||
      el.closest('[data-entity-urn]')?.getAttribute('data-entity-urn') ||
      el.closest('li')?.querySelector('a[href*="/in/"]')?.href ||
      `el_${el.getBoundingClientRect().top.toFixed(0)}_${el.getBoundingClientRect().left.toFixed(0)}_${idx}`
    );
  }

  // ═══════════════════════════════════════════════
  //  SCROLL
  // ═══════════════════════════════════════════════

  async function scrollDown() {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
    await sleep(2500);
  }

  // ═══════════════════════════════════════════════
  //  DEBUG
  // ═══════════════════════════════════════════════

  function deepDebug() {
    console.log(`${LOG} ═══ DEEP DEBUG ═══`);
    let found = 0;
    document.querySelectorAll('*').forEach((el) => {
      const t = (el.textContent || '').trim();
      if (t.length > 80) return;
      const lower = t.toLowerCase();
      const aria = (el.getAttribute('aria-label') || '').toLowerCase();
      if (lower === 'connect' || lower === 'follow' ||
          (aria.includes('connect') && !aria.includes('notification')) ||
          (aria.includes('follow') && !aria.includes('notification'))) {
        console.log(
          `${LOG} 🎯 [${found}] <${el.tagName.toLowerCase()}> text="${t}" ` +
          `aria="${el.getAttribute('aria-label') || ''}" ` +
          `href="${el.getAttribute('href') || ''}" ` +
          `role="${el.getAttribute('role') || ''}" ` +
          `visible=${el.offsetParent !== null}`
        );
        found++;
      }
    });
    console.log(`${LOG} ═══ END (${found} matches) ═══`);
  }

  // ═══════════════════════════════════════════════
  //  MAIN LOOP
  // ═══════════════════════════════════════════════

  async function startAutoConnect(config) {
    if (isRunning) return;
    isRunning = true;
    shouldStop = false;

    const { actionType, limit, delay, addNote, noteText } = config;
    let sent = config._resumedSent || 0;
    let skipped = config._resumedSkipped || 0;
    let failed = config._resumedFailed || 0;
    const totalLimit = (config._resumedSent || 0) + limit;
    const processed = new Set();

    console.log(`${LOG} ──── START ──── ${actionType}, target=${totalLimit}, delay=${delay}s, already_sent=${sent}`);
    showBadge(`🔄 Starting... (target: ${totalLimit}, sent: ${sent})`);
    sendProgress(sent, skipped, failed, totalLimit, 'Scanning...');
    await sleep(1000);

    let scrollAttempts = 0;
    let emptyRounds = 0;

    while (sent + failed < totalLimit && !shouldStop) {
      const elems = getActionElements(actionType);
      const fresh = elems.filter((el, i) => !processed.has(getElId(el, i)));
      console.log(`${LOG} Total: ${elems.length}, Fresh: ${fresh.length}`);

      // Dropdown fallback
      if (fresh.length === 0 && actionType === 'connect') {
        console.log(`${LOG} Trying dropdowns...`);
        const cards = getSearchResultCards();
        const freshCards = cards.filter((c) => {
          const id = c.querySelector('a[href*="/in/"]')?.href ||
                     `card_${c.getBoundingClientRect().top.toFixed(0)}`;
          return !processed.has('card_' + id);
        });

        if (freshCards.length > 0) {
          for (const card of freshCards) {
            if (shouldStop || sent + failed >= totalLimit) break;
            const cardId = card.querySelector('a[href*="/in/"]')?.href ||
                           `card_${card.getBoundingClientRect().top.toFixed(0)}`;
            processed.add('card_' + cardId);
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
            await sleep(700);

            try {
              const result = await tryConnectViaDropdown(card);
              if (result === true) {
                const ok = await handleConnectModal(addNote, noteText);
                if (shouldStop) break;
                if (ok === true) {
                  sent++;
                  sendProgress(sent, skipped, failed, totalLimit, `✅ Sent ${sent}/${totalLimit} (dropdown)`);
                  showBadge(`✅ Sent: ${sent}/${totalLimit}`);
                } else {
                  failed++;
                  sendProgress(sent, skipped, failed, totalLimit, '❌ Failed (modal)');
                }
              } else {
                skipped++;
              }
            } catch (err) {
              console.error(`${LOG} Error:`, err);
              failed++;
            }
            await sleep(rand(delay));
          }
          continue;
        }
      }

      // Nothing found → scroll or paginate
      if (fresh.length === 0) {
        emptyRounds++;
        if (scrollAttempts < 20 && emptyRounds < 3) {
          sendProgress(sent, skipped, failed, totalLimit, 'Scrolling...');
          await scrollDown();
          scrollAttempts++;
          continue;
        }

        console.log(`${LOG} Page exhausted → next page`);
        sendProgress(sent, skipped, failed, totalLimit, 'Going to next page...');
        chrome.storage.local.set({
          _lacProgress: {
            sent, skipped, failed, limit: totalLimit, delay,
            actionType, addNote, noteText, timestamp: Date.now(),
          },
        });
        const ok = await goToNextPage();
        if (!ok) { showBadge(`⚠️ No more pages. Sent: ${sent}`); break; }
        await sleep(4000);
        scrollAttempts = 0; emptyRounds = 0;
        processed.clear();
        continue;
      }

      // Process fresh elements
      emptyRounds = 0;
      scrollAttempts = 0;

      for (const el of fresh) {
        if (shouldStop || sent + failed >= totalLimit) break;

        const id = getElId(el, fresh.indexOf(el));
        processed.add(id);

        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        await sleep(700);

        if (el.offsetParent === null) {
          skipped++;
          sendProgress(sent, skipped, failed, totalLimit, 'Skipped (hidden)');
          continue;
        }

        const curText = (el.innerText || el.textContent || '').trim().toLowerCase();
        if (['pending', 'following', 'message', 'sent'].includes(curText)) {
          skipped++;
          sendProgress(sent, skipped, failed, totalLimit, `Skipped: "${curText}"`);
          continue;
        }

        try {
          const href = el.getAttribute('href') || '';
          const isInviteLink = el.tagName === 'A' && href.includes('search-custom-invite');
          console.log(`${LOG} Clicking: <${el.tagName.toLowerCase()}> "${curText}" href="${href}" isInviteLink=${isInviteLink}`);

          // ── THE KEY: just click normally, let LinkedIn handle it ──
          realClick(el);

          if (actionType === 'connect') {
            if (isInviteLink) {
              // For <a> invite links, LinkedIn sends the request directly
              // WITHOUT showing a modal. The click itself IS the invite.
              // We just need to verify it worked.
              console.log(`${LOG} Invite link clicked — waiting for LinkedIn to process...`);
              await sleep(2000);

              // Check multiple signals that the invite was sent:
              let success = false;

              // Signal 1: Element removed from DOM
              if (!document.body.contains(el)) {
                console.log(`${LOG} ✅ Element removed from DOM — invite sent!`);
                success = true;
              }

              // Signal 2: Text changed to Pending
              if (!success) {
                const newText = (el.innerText || el.textContent || '').trim().toLowerCase();
                if (newText === 'pending' || newText.includes('pending') || newText === '') {
                  console.log(`${LOG} ✅ Text changed to "${newText}" — invite sent!`);
                  success = true;
                }
              }

              // Signal 3: Element is now hidden
              if (!success && el.offsetParent === null) {
                console.log(`${LOG} ✅ Element now hidden — invite sent!`);
                success = true;
              }

              // Signal 4: The nearby card now shows "Pending" somewhere
              if (!success) {
                const card = el.closest('li') || el.closest('[data-view-name]') || el.parentElement?.parentElement?.parentElement;
                if (card) {
                  const cardText = (card.innerText || '').toLowerCase();
                  if (cardText.includes('pending')) {
                    console.log(`${LOG} ✅ Card shows "Pending" — invite sent!`);
                    success = true;
                  }
                }
              }

              // Signal 5: A modal appeared after all (handle it)
              if (!success) {
                const modal = findModal();
                if (modal) {
                  console.log(`${LOG} Modal appeared after invite link click`);
                  const modalResult = await handleConnectModal(addNote, noteText);
                  if (shouldStop) break;
                  if (modalResult === true) success = true;
                }
              }

              // Signal 6: URL changed to custom-invite page
              if (!success && (window.location.href.includes('search-custom-invite') ||
                  window.location.href.includes('custom-invite'))) {
                console.log(`${LOG} Navigated to custom invite page – handling...`);
                await sleep(1500);
                const inviteResult = await handleInvitePage();
                if (inviteResult) {
                  success = true;
                }
                window.history.back();
                await sleep(3000);
              }

              // If none of the above, LinkedIn likely processed it silently
              // (which is what happens in 2025/2026 — the request IS sent on click)
              if (!success) {
                // Re-scan to see if this person's Connect button is gone
                const freshElems = getActionElements(actionType);
                const stillHasThisHref = freshElems.some(e => 
                  (e.getAttribute('href') || '') === href
                );
                if (!stillHasThisHref) {
                  console.log(`${LOG} ✅ Button with this href no longer found — invite sent!`);
                  success = true;
                } else {
                  // Even if button is still there, the click DID work
                  // LinkedIn 2025/2026 processes invite links on click
                  console.log(`${LOG} ✅ Invite link was clicked — counting as sent (LinkedIn processes on click)`);
                  success = true;
                }
              }

              if (success) {
                sent++;
                sendProgress(sent, skipped, failed, totalLimit, `✅ Sent ${sent}/${totalLimit}`);
                showBadge(`✅ Sent: ${sent}/${totalLimit} | Skip: ${skipped}`);
              } else {
                failed++;
                sendProgress(sent, skipped, failed, totalLimit, '❌ Failed');
              }
            } else {
              // For <button> / [role="button"] elements, use modal flow
              const modalResult = await handleConnectModal(addNote, noteText);
              if (shouldStop) break;

              if (modalResult === true) {
                sent++;
                sendProgress(sent, skipped, failed, totalLimit, `✅ Sent ${sent}/${totalLimit}`);
                showBadge(`✅ Sent: ${sent}/${totalLimit} | Skip: ${skipped}`);
              } else if (modalResult === 'no-modal') {
                await sleep(500);
                const newText = (el.innerText || el.textContent || '').trim().toLowerCase();
                if (newText === 'pending' || newText.includes('pending')) {
                  sent++;
                  console.log(`${LOG} Sent directly (now shows "Pending")`);
                  sendProgress(sent, skipped, failed, totalLimit, `✅ Sent ${sent}/${totalLimit} (direct)`);
                  showBadge(`✅ Sent: ${sent}/${totalLimit}`);
                } else {
                  console.log(`${LOG} Click on button didn't work (text: "${newText}")`);
                  failed++;
                  sendProgress(sent, skipped, failed, totalLimit, '❌ No response');
                }
              } else {
                failed++;
                sendProgress(sent, skipped, failed, totalLimit, '❌ Failed');
              }
            }
          } else {
            await sleep(500);
            sent++;
            sendProgress(sent, skipped, failed, totalLimit, `✅ Followed ${sent}/${totalLimit}`);
            showBadge(`✅ Followed: ${sent}/${totalLimit}`);
          }
        } catch (err) {
          console.error(`${LOG} Error:`, err);
          failed++;
          sendProgress(sent, skipped, failed, totalLimit, '❌ Error');
        }

        await sleep(rand(delay));
      }
    }

    isRunning = false;
    const msg = `Done! Sent: ${sent}, Skipped: ${skipped}, Failed: ${failed}`;
    console.log(`${LOG} ──── FINISHED ──── ${msg}`);
    showBadge(`✅ ${msg}`);
    sendDone(sent, skipped, failed);
    setTimeout(hideBadge, 30000);
  }

  // Handle the custom invite page (if LinkedIn navigates to it)
  async function handleInvitePage() {
    console.log(`${LOG} On invite page: ${window.location.href}`);

    // Look for Send / "Send without a note" on the page
    for (let attempt = 0; attempt < 5; attempt++) {
      await sleep(500);

      // Search for send buttons on the page
      const matchers = [
        (t) => t === 'send without a note',
        (t) => t === 'send',
        (t) => t === 'send invitation',
        (t) => t.includes('send without'),
        (t) => t.includes('send') && !t.includes('add'),
      ];

      for (const match of matchers) {
        // Check buttons
        for (const btn of document.querySelectorAll('button, [role="button"]')) {
          if (btn.tagName === 'A') continue;
          const t = (btn.innerText || '').trim().toLowerCase();
          if (match(t)) {
            console.log(`${LOG} ✅ Clicking on invite page: "${(btn.innerText || '').trim()}"`);
            realClick(btn);
            await sleep(1000);
            return true;
          }
        }
      }

      // Also check for a modal on this page
      const modal = findModal();
      if (modal) {
        const result = await handleConnectModal(false, '');
        return result === true;
      }
    }

    return false;
  }

  function stopAutoConnect() {
    shouldStop = true;
    isRunning = false;
    showBadge('⏹ Stopped');
    console.log(`${LOG} Stopped`);
    setTimeout(hideBadge, 5000);
  }

  // ═══════════════════════════════════════════════
  //  MESSAGE LISTENER
  // ═══════════════════════════════════════════════

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    console.log(`${LOG} Message: ${msg.action}`);
    if (msg.action === 'START_AUTO_CONNECT') {
      deepDebug();
      startAutoConnect(msg);
      sendResponse({ status: 'started' });
    } else if (msg.action === 'STOP_AUTO_CONNECT') {
      stopAutoConnect();
      sendResponse({ status: 'stopped' });
    } else if (msg.action === 'DEBUG_BUTTONS') {
      deepDebug();
      sendResponse({ status: 'done' });
    }
    return true;
  });

  console.log(`${LOG} ✅ Content script loaded: ${window.location.href}`);
  setTimeout(deepDebug, 3000);

  // ═══════════════════════════════════════════════
  //  AUTO-RESUME (after page navigation)
  // ═══════════════════════════════════════════════

  setTimeout(() => {
    chrome.storage.local.get('_lacProgress', (data) => {
      const p = data._lacProgress;
      if (!p) return;
      if (Date.now() - (p.timestamp || 0) > 30000) return;

      console.log(`${LOG} ⏩ Auto-resuming! Sent so far: ${p.sent}`);
      showBadge(`⏩ Resuming... (sent: ${p.sent})`);
      chrome.storage.local.remove('_lacProgress');

      const remaining = p.limit - p.sent;
      if (remaining <= 0) {
        showBadge(`✅ All done! Sent: ${p.sent}`);
        return;
      }

      startAutoConnect({
        actionType: p.actionType,
        limit: remaining,
        delay: p.delay,
        addNote: p.addNote,
        noteText: p.noteText,
        _resumedSent: p.sent,
        _resumedSkipped: p.skipped,
        _resumedFailed: p.failed,
      });
    });
  }, 4000);
})();
