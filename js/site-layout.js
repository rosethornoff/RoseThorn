// Connect legal and awards pages on both current and legacy footers.
document.querySelectorAll('.rt-footer nav a,.rt-footer nav span,.rt-footer nav button').forEach(item=>{
  const label=item.textContent.trim();
  if(item.dataset.footer==='Community'||label==='Community'){
    const link=document.createElement('a');link.href='community.html';link.textContent='Community&News';item.replaceWith(link);return;
  }
  const href=label==='Awards'?'awards.html':label==='Privacy'?'privacy.html':null;
  if(!href)return;
  if(item.tagName==='A'){
    if(label==='Privacy'){item.href=href;item.removeAttribute('data-footer');}
    return;
  }
  const link=document.createElement('a');
  link.href=href;link.textContent=label;
  item.replaceWith(link);
});
const footerDialog = document.createElement('dialog');
footerDialog.className = 'footer-dialog';
footerDialog.setAttribute('aria-labelledby', 'footerDialogTitle');
footerDialog.innerHTML = '<header><h2 id="footerDialogTitle"></h2><button type="button" aria-label="Close">×</button></header><div class="footer-dialog-content"></div>';
document.body.append(footerDialog);
footerDialog.querySelector('button').onclick = () => footerDialog.close();
footerDialog.onclick = event => {
  if (event.target === footerDialog) footerDialog.close();
};
const communityLinks = [
  ['Discord server', 'https://discord.gg/acXgenMG3', 'images/discord.svg'],
  ['Telegram channel', 'https://t.me/rosethornsite', 'images/telegram.svg'],
  ['DonationAlerts', 'https://www.donationalerts.com/r/rosethorn', 'images/donationalerts.svg']
];
const footerLinks = {
  Support: [
    ...communityLinks.slice(0, 2),
    ['Boosty', 'https://boosty.to/rosethorn.off/donate', 'images/boosty.svg'],
    communityLinks[2],
    ['rosethorn.support@gmail.com', 'mailto:rosethorn.support@gmail.com', 'images/email.svg']
  ]
};
document.querySelector('.rt-footer')?.addEventListener('click', event => {
  const section = event.target.closest('[data-footer]')?.dataset.footer;
  if (!section) return;
  footerDialog.querySelector('h2').textContent = section;
  const content = footerDialog.querySelector('.footer-dialog-content');
  content.replaceChildren();
  if (section === 'About') content.textContent = 'Rosethorn · Worlds we build together.';
  for (const [label, url, iconFile] of footerLinks[section] || []) {
    const link = document.createElement('a');
    link.textContent = label;
    link.href = url;
    if (iconFile) {
      const icon = document.createElement('img');
      icon.src = iconFile;
      icon.alt = '';
      icon.width = icon.height = 20;
      link.prepend(icon);
      link.className = 'community-link';
      if (!url.startsWith('mailto:')) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
    }
    content.append(link);
  }
  footerDialog.showModal();
});

/* ================= GLOBAL CUSTOM SELECT ENHANCER ================= */
(function () {
  if (window.RosethornCustomSelect) return;

  const CHEVRON_SVG = '<svg class="rt-csel-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>';
  const instances = new WeakMap();
  let openInstance = null;

  function closeOpen() {
    if (!openInstance) return;
    openInstance.wrap.classList.remove('open');
    openInstance.menu.classList.remove('open');
    openInstance.trigger.setAttribute('aria-expanded', 'false');
    openInstance = null;
  }

  function positionMenu(inst) {
    const rect = inst.trigger.getBoundingClientRect();
    const menu = inst.menu;
    menu.style.minWidth = `${Math.max(150, rect.width)}px`;
    menu.style.maxWidth = `${Math.min(360, window.innerWidth - 20)}px`;
    menu.style.left = `${Math.max(10, Math.min(rect.left, window.innerWidth - Math.max(160, rect.width) - 10))}px`;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    if (spaceBelow < 180 && spaceAbove > spaceBelow) {
      menu.style.top = 'auto';
      menu.style.bottom = `${window.innerHeight - rect.top + 6}px`;
    } else {
      menu.style.bottom = 'auto';
      menu.style.top = `${rect.bottom + 6}px`;
    }
  }

  function syncInstance(select) {
    const inst = instances.get(select);
    if (!inst) return;
    const opts = Array.from(select.options);
    const selectedOpt = opts[select.selectedIndex] || opts[0];
    if(select.matches('.post-font,#bioFont'))inst.label.style.fontFamily=select.value;
    inst.label.textContent = selectedOpt ? selectedOpt.textContent : '';
    if (selectedOpt && selectedOpt.style && selectedOpt.style.fontFamily) {
      inst.label.style.fontFamily = selectedOpt.style.fontFamily;
    } else {
      inst.label.style.fontFamily = '';
    }

    inst.menu.innerHTML = '';
    opts.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rt-csel-opt' + (idx === select.selectedIndex ? ' selected' : '');
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(idx === select.selectedIndex));
      btn.textContent = opt.textContent;
      if(select.matches('.post-font,#bioFont'))btn.style.fontFamily=opt.value;
      if (opt.style && opt.style.fontFamily) btn.style.fontFamily = opt.style.fontFamily;
      if (opt.disabled) btn.disabled = true;
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (opt.disabled) return;
        select.selectedIndex = idx;
        select.value = opt.value;
        syncInstance(select);
        closeOpen();
        select.dispatchEvent(new Event('change', { bubbles: true }));
        select.dispatchEvent(new Event('input', { bubbles: true }));
      });
      inst.menu.appendChild(btn);
    });

    // Mirror hidden / display:none state from underlying select
    const hidden = select.hidden || select.style.display === 'none';
    inst.wrap.style.display = hidden ? 'none' : '';
  }

  function upgradeSelect(select) {
    if (!select || select.tagName !== 'SELECT' || select.multiple || select.dataset.nativeSelect === 'true') return;
    if (instances.has(select)) {
      syncInstance(select);
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'rt-csel';
    if(select.closest('.rt-moderator'))return;
    const cls = select.className || '';
    if (/\b(mod-select|sort-select|tb-select|lb-sort-select)\b/.test(cls) && !select.closest('.post-controls')) {
      wrap.classList.add('is-inline');
    }

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'rt-csel-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    if (select.getAttribute('aria-label')) trigger.setAttribute('aria-label', select.getAttribute('aria-label'));

    const label = document.createElement('span');
    label.className = 'rt-csel-label';
    trigger.appendChild(label);
    trigger.insertAdjacentHTML('beforeend', CHEVRON_SVG);

    const menu = document.createElement('div');
    menu.className = 'rt-csel-menu';
    menu.setAttribute('role', 'listbox');

    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    wrap.appendChild(trigger);
    select.classList.add('rt-csel-native');
    select.tabIndex = -1;

    // Attach menu to closest open <dialog> or document.body so it stays above modals & top-layer dialogs
    const getMenuHost = () => select.closest('dialog') || document.body;

    const inst = { select, wrap, trigger, label, menu };
    instances.set(select, inst);

    trigger.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = openInstance !== inst;
      closeOpen();
      if (willOpen) {
        syncInstance(select);
        const host = getMenuHost();
        if (menu.parentNode !== host) host.appendChild(menu);
        menu.classList.add('open');
        wrap.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
        positionMenu(inst);
        openInstance = inst;
      }
    });

    select.addEventListener('change', () => syncInstance(select));

    // Observe dynamic option changes or style/hidden changes
    const obs = new MutationObserver(() => syncInstance(select));
    obs.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'hidden', 'disabled'] });

    // Intercept programmatic select.value = '...'
    const protoDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    if (protoDesc && protoDesc.set && !select._rtValueHooked) {
      select._rtValueHooked = true;
      Object.defineProperty(select, 'value', {
        get() { return protoDesc.get.call(this); },
        set(v) {
          protoDesc.set.call(this, v);
          syncInstance(this);
        },
        configurable: true
      });
    }

    syncInstance(select);
  }

  function scan(root = document) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('select:not([multiple])').forEach(upgradeSelect);
  }

  document.addEventListener('click', e => {
    if (openInstance && !openInstance.wrap.contains(e.target) && !openInstance.menu.contains(e.target)) {
      closeOpen();
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && openInstance) closeOpen();
  });
  window.addEventListener('resize', () => { if (openInstance) positionMenu(openInstance); });
  window.addEventListener('scroll', () => { if (openInstance) positionMenu(openInstance); }, true);

  const bodyObserver = new MutationObserver(muts => {
    for (const m of muts) {
      m.addedNodes.forEach(node => {
        if (node.nodeType !== 1) return;
        if (node.tagName === 'SELECT') upgradeSelect(node);
        else if (node.querySelectorAll) scan(node);
      });
    }
  });

  function init() {
    scan(document);
    if (document.body) bodyObserver.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.RosethornCustomSelect = { init, scan, upgrade: upgradeSelect, sync: syncInstance, close: closeOpen };
})();
