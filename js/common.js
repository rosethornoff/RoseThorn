// Handle image failures during parsing, before the page scripts run.
document.addEventListener('error', event => {
  const logo = event.target;
  if (logo.matches?.('[data-avatar-fallback]')) {
    const fallback = document.createElement('span');
    fallback.className = 'creator-avatar-fallback';
    fallback.textContent = logo.dataset.avatarFallback;
    logo.replaceWith(fallback);
    return;
  }
  if (!logo.matches?.('[data-logo]')) return;
  const container = logo.parentElement;
  logo.remove();
  if (container && window.RT_ROSE_SVG) container.innerHTML = window.RT_ROSE_SVG;
}, true);

document.addEventListener('click', event => {
  event.target.closest('[data-close-dialog]')?.closest('dialog')?.close();
});

// Use one search icon wherever an existing search field has a magnifier.
function useSearchIcons() {
  const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1em" height="1em" fill="currentColor" aria-hidden="true" focusable="false" style="display:block"><path d="M480 113.066667a366.933333 366.933333 0 1 0 232.533333 650.794666L849.066667 900.266667A36.266667 36.266667 0 0 0 900.266667 849.066667l-136.490667-136.448A366.933333 366.933333 0 0 0 480 113.066667z m-294.4 366.933333a294.4 294.4 0 1 1 588.8 0 294.4 294.4 0 0 1-588.8 0z"/></svg>';
  const targets = new Set(document.querySelectorAll('.header-search-icon, .nav-search > span, .search-icon, .post-search > span, .pf-search-wrap > span'));
  for (const input of document.querySelectorAll('input[type="search"]')) {
    for (const sibling of input.parentElement.children) {
      if (sibling.matches('span, i') && ['⌕', '🔍', '🔎'].includes(sibling.textContent.trim())) targets.add(sibling);
    }
  }
  for (const target of targets) {
    if (!target.matches('.header-search-icon, .search-icon') && !['⌕', '🔍', '🔎'].includes(target.textContent.trim())) continue;
    target.innerHTML = icon;
    target.setAttribute('aria-hidden', 'true');
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', useSearchIcons, { once: true });
else useSearchIcons();
