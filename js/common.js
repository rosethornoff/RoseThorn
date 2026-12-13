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
