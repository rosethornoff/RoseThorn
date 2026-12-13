(function () {
  const hs = document.getElementById('headerSearch');
  if (!hs) return;
  hs.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const q = hs.value.trim();
      window.location.href = q ? `index.html?q=${encodeURIComponent(q)}` : 'index.html';
    }
  });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      hs.focus();
    }
  });
})();
