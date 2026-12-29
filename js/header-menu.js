/**
 * ROSETHORN — Shared Header Popovers (Notifications Bell + Profile Dropdown Menu)
 * Used across create_character.html, character.html, profile.html, and my_characters.html.
 * Syncs with /api/auth/me and /api/notifications when backend is connected.
 */
(function () {
  const ROSE_SVG = '<svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg>';
  window.RT_ROSE_SVG = ROSE_SVG;
  const API = window.ROSETHORN_API || {
    baseUrl: '/api',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    endpoints: {
      me: () => '/api/auth/me',
      logout: () => '/api/auth/logout',
      notifications: () => '/api/notifications'
    }
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }



  function buildNotifMarkup() {
    return `
      <button class="rt-notif-btn" type="button" id="rtNotifBtn" aria-label="Notifications" aria-expanded="false" aria-haspopup="true">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
          <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
        </svg>
        <span class="rt-notif-badge hidden" id="rtNotifBadge">0</span>
      </button>
      <div class="rt-notif-drawer" id="rtNotifDrawer" role="region" aria-label="Notifications panel">
        <div class="rt-notif-head">
          <div class="rt-notif-head-title">
            <span>Notifications</span>
            <span class="rt-notif-head-count" id="rtNotifUnreadCount">0 new</span>
          </div>
          <button type="button" class="rt-notif-text-btn" id="rtMarkAllReadBtn">Mark all read</button>
        </div>
        <div class="rt-notif-filter-bar" role="tablist" aria-label="Notification filter">
          <button type="button" class="rt-notif-filter-btn active" data-rt-notif-filter="all">All</button>
          <button type="button" class="rt-notif-filter-btn" data-rt-notif-filter="unread">Unread</button>
        </div>
        <div class="rt-notif-list" id="rtNotifList"></div>
        <div class="rt-notif-foot">
          <span id="rtNotifStatus" role="status" style="color:#8BA79A;">Activity updates</span>
          <button type="button" class="rt-notif-text-btn" id="rtClearNotifsBtn" style="color:#FF8FBE;">Clear all</button>
        </div>
      </div>
    `;
  }

  function buildDropdownMarkup() {
    return `
      <button class="rt-avatar-trigger" type="button" id="rtAvatarMenuBtn" aria-label="Account menu" aria-expanded="false" aria-haspopup="menu">
        <img id="rtAvatarTriggerImg" alt="User avatar" />
        <span id="rtAvatarTriggerLabel"><svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg></span>
      </button>
      <div class="rt-profile-dropdown" id="rtProfileDropdown" role="menu" aria-label="Account menu">
        <div class="rt-pm-user" id="rtPmUserHeader">
          <div class="rt-pm-user-av">
            <img id="rtPmAvImg" alt="User avatar" />
            <span id="rtPmAvLabel"><svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg></span>
          </div>
          <div class="rt-pm-user-meta">
            <div class="rt-pm-user-name" id="rtPmName">Guest</div>
            <div class="rt-pm-user-sub" id="rtPmSub">Sign in to sync profile</div>
          </div>
        </div>
        <div class="rt-pm-list">
          <a class="rt-pm-item" role="menuitem" href="shop.html" data-rt-action="shop" style="color:#fff">
            <svg viewBox="10 14 180 242" fill="#ffffff" aria-hidden="true" focusable="false"><path d="M 44 22 C 52 38 64 46 76 46 C 94 46 114 20 134 20 C 154 20 166 36 184 48 C 168 62 158 94 154 132 C 148 96 140 66 126 52 C 138 46 144 38 138 32 C 134 28 124 30 120 42 L 120 176 C 120 186 130 192 148 197 L 148 197 C 128 204 112 216 100 234 C 90 218 72 214 62 224 C 54 232 58 244 66 248 C 75 252 72 250 63 250 C 46 250 40 232 48 214 C 56 196 70 190 80 186 L 80 54 C 64 56 52 84 46 132 C 42 94 32 62 16 48 C 30 42 40 34 44 22 Z"/></svg>
            <span>Shop</span>
          </a>
          <a class="rt-pm-item" role="menuitem" href="my_characters.html" data-rt-action="my-characters">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
            <span>My Characters</span>
          </a>
          <a class="rt-pm-item" role="menuitem" href="./?tab=favorites" data-rt-action="favorites"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 21 3.6 12.5C-1 7.7 5.3.2 10.4 4.9L12 6.5l1.6-1.6C18.7.2 25 7.7 20.4 12.5Z"/></svg><span>Favorites</span></a>
          <a class="rt-pm-item" role="menuitem" href="my_chats.html" data-rt-action="my-chats">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
            <span>My Chats</span>
          </a>
          <a class="rt-pm-item" role="menuitem" href="my_personas.html" data-rt-action="my-personas">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5C7 7 10 7.5 12 7.5s5-.5 8-2V11c0 5-3.5 9-8 10.5C7.5 20 4 16 4 11V5.5z"></path><path d="M8.5 12h.01M15.5 12h.01"></path><path d="M9.5 15.5c.8.8 1.6 1.2 2.5 1.2s1.7-.4 2.5-1.2"></path></svg>
            <span>My Personas</span>
          </a>
          <a class="rt-pm-item" role="menuitem" href="scripts.html" data-rt-action="scripts">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z"></path><line x1="16" y1="8" x2="2" y2="22"></line><line x1="17.5" y1="15" x2="9" y2="15"></line></svg>
            <span>Scripts</span>
          </a>
          <a class="rt-pm-item" role="menuitem" href="profile_settings.html?tab=following" data-rt-action="following">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"></circle><path d="M3 19c.6-3 3-5 6-5s5.4 2 6 5"></path><line x1="16" y1="8" x2="21" y2="8"></line><line x1="16" y1="12" x2="21" y2="12"></line><line x1="17" y1="16" x2="21" y2="16"></line></svg>
            <span>Following</span>
          </a>
          <a class="rt-pm-item" role="menuitem" href="profile_settings.html?tab=blocks" data-rt-action="blocks">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"></line></svg>
            <span>Blocks</span>
          </a>
          <a class="rt-pm-item" role="menuitem" href="profile_settings.html?tab=profile" data-rt-action="settings">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
            <span>Settings</span>
          </a>
          <button type="button" class="rt-pm-item item-danger" role="menuitem" id="rtPmAuthBtn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
            <span id="rtPmAuthLabel">Log Out</span>
          </button>
        </div>
      </div>
    `;
  }

  function applyAvatar(imgEl, labelEl, user) {
    const rawName = (user?.username || user?.displayName || '').trim();
    if (rawName) labelEl.textContent = rawName.charAt(0).toUpperCase(); else labelEl.innerHTML = ROSE_SVG;
    const url = (user?.avatarUrl || user?.avatar_url || '').trim();
    if (url) {
      imgEl.onload = () => { imgEl.classList.add('visible'); labelEl.style.display = 'none'; };
      imgEl.onerror = () => { imgEl.classList.remove('visible'); labelEl.style.display = 'block'; };
      // Resample static photos once at high DPI for the small circular header.
      if(/^data:image\/(png|jpeg|webp);/i.test(url)&&!url.includes('ANIM')){
        const photo=new Image();
        photo.onload=()=>{
          if(imgEl.getAttribute('src')!==url||Math.min(photo.width,photo.height)<192)return;
          if(url.startsWith('data:image/webp')&&atob(url.slice(url.indexOf(',')+1).slice(0,128)).includes('ANIM'))return;
          const size=Math.min(photo.width,photo.height);
          const canvas=document.createElement('canvas');canvas.width=canvas.height=160;
          const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
          ctx.drawImage(photo,(photo.width-size)/2,(photo.height-size)/2,size,size,0,0,160,160);
          imgEl.src=canvas.toDataURL('image/png');
        };
        photo.src=url;
      }
      imgEl.src = url;
    } else {
      imgEl.removeAttribute('src');
      imgEl.classList.remove('visible');
      labelEl.style.display = 'block';
    }
  }

  async function initSharedHeader() {
    const notifMount = document.getElementById('rtNotifMount');
    const profileMount = document.getElementById('rtProfileMenuMount');
    if (!notifMount && !profileMount) return;



    let notifications = [];
    let notificationBusy = false;
    let notificationRevision = 0;
    let inboxFetchSequence = 0;
    function setNotificationStatus(message){
      const el=document.getElementById('rtNotifStatus');
      if(el)el.textContent=message;
    }
    async function mutateInbox(action,item){
      if(notificationBusy)return;
      notificationBusy=true;notificationRevision++;
      setNotificationStatus(action==='mark'?'Marking as read…':'Deleting…');
      renderNotifications();
      try{
        if(action==='clear'){
          await RT.clear();
          notifications=[];
        }else if(action==='delete'){
          await RT.deleteNotification(item.id);
          notifications=notifications.filter(n=>n.id!==item.id);
        }else{
          await RT.markAll();
          notifications.forEach(n=>{n.unread=false});
        }
        setNotificationStatus('Activity updates');
      }catch(error){
        setNotificationStatus(action==='mark'?'Could not mark as read. Try again.':'Could not delete. Try again.');
      }finally{
        notificationBusy=false;notificationRevision++;
        renderNotifications();
        refreshInbox();
      }
    }
    let notifFilter = 'all';
    let user = null;

    function closeAllPopovers() {
      const nd = document.getElementById('rtNotifDrawer');
      const nb = document.getElementById('rtNotifBtn');
      const pd = document.getElementById('rtProfileDropdown');
      const pb = document.getElementById('rtAvatarMenuBtn');
      if (nd) nd.classList.remove('open');
      if (nb) { nb.classList.remove('is-open'); nb.setAttribute('aria-expanded', 'false'); }
      if (pd) pd.classList.remove('open');
      if (pb) { pb.classList.remove('is-open'); pb.setAttribute('aria-expanded', 'false'); }
    }

    // ---- Notifications Bell & Drawer ----
    function renderNotifications() {
      const badge = document.getElementById('rtNotifBadge');
      const countEl = document.getElementById('rtNotifUnreadCount');
      const listEl = document.getElementById('rtNotifList');
      if (!listEl) return;

      const unreadTotal = notifications.filter(n => n.unread).length;
      if (badge) {
        badge.textContent = unreadTotal > 9 ? '9+' : String(unreadTotal);
        badge.classList.toggle('hidden', unreadTotal === 0);
      }
      if (countEl) {
        countEl.textContent = unreadTotal ? `${unreadTotal} new` : 'All caught up';
      }

      const visible = notifFilter === 'unread'
        ? notifications.filter(n => n.unread)
        : notifications;

      const scrollTop=listEl.scrollTop;
      for(const id of ['rtClearNotifsBtn','rtMarkAllReadBtn']){
        const action=document.getElementById(id);
        if(action)action.disabled=notificationBusy||!notifications.length;
      }
      if (!visible.length) {
        listEl.innerHTML = `<div class="rt-notif-empty">${notifFilter === 'unread' ? 'No unread notifications.' : 'No notifications yet.'}</div>`;
        return;
      }

      // Keep unchanged notification nodes and their animated cosmetic Shadow DOM.
      const existing=new Map([...listEl.children].filter(n=>n._rtNoticeKey).map(n=>[n._rtNoticeKey,n]));
      const ordered=[];
      visible.forEach((item,index) => {
        const key=item.id?'id:'+item.id:'row:'+index+':'+String(item.text||'');
        const signature=JSON.stringify({...item,unread:undefined,time:undefined});
        let row=existing.get(key);
        if(row&&row._rtNoticeSignature===signature){
          row._rtNoticeItem=item;
          const btn=row.querySelector('.rt-notif-item');
          btn.classList.toggle('is-unread',!!item.unread);
          const time=btn.querySelector('.rt-notif-item-time');if(time&&time.textContent!==String(item.time||''))time.textContent=item.time||'';
          const dot=btn.querySelector('.rt-notif-unread-dot');
          if(item.unread&&!dot){const next=document.createElement('span');next.className='rt-notif-unread-dot';next.setAttribute('aria-label','Unread');btn.append(next);}
          else if(!item.unread&&dot)dot.remove();
          const remove=row.querySelector('.rt-notif-delete');if(remove)remove.disabled=notificationBusy;
          ordered.push(row);return;
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `rt-notif-item ${item.unread ? 'is-unread' : ''}${item.targetCharId&&item.avatar ? ' rt-notif-character' : ''}`;
        if(item.notificationOwner||item.avatarOwner)btn.dataset.rtNotificationOwner=String(item.notificationOwner||item.avatarOwner);
        btn.innerHTML = `
          <span class="rt-notif-item-icon" ${item.avatarOwner?`data-rt-avatar-owner="${escapeHtml(item.avatarOwner)}" data-rt-avatar-shape="square"`:''}><img alt="" class="rt-notice-picture ${item.targetCharId?'rt-portrait':''} ${item.avatar ? '' : 'rt-system'}" src="${escapeHtml(item.avatar || 'https://i.postimg.cc/qvBGm0Y6/2.png')}"></span>
          <span class="rt-notif-item-body">
            <p class="rt-notif-item-text">${/^@[^\s]+/.test(item.text||'')?'<span class="rt-notification-name" data-rt-name-owner="'+escapeHtml((item.text||'').match(/^@[^\s]+/)[0].slice(1))+'">'+escapeHtml((item.text||'').match(/^@[^\s]+/)[0])+'</span>'+escapeHtml((item.text||'').replace(/^@[^\s]+/,'')):escapeHtml(item.text||'')}</p>
            <span class="rt-notif-item-time">${escapeHtml(item.time || '')}</span>
            ${item.commentExcerpt?'<span class="rt-notification-comment">'+escapeHtml(item.commentExcerpt)+'</span>':''}
          </span>
          ${item.unread ? '<span class="rt-notif-unread-dot" aria-label="Unread"></span>' : ''}
        `;
        btn.addEventListener('click', async () => {
          const item=row._rtNoticeItem;
          if(item.id)await RT.read(item.id).catch(()=>{});
          if(item.targetAwards){location.href='profile.html?awards=1';return;}
          if(item.targetCosmetics){location.href='profile.html?customize=cosmetics';return;}
          if(item.targetShop){
            item.unread=false;renderNotifications();closeAllPopovers();
            location.href='shop.html'+(item.shopProductId?'?product='+encodeURIComponent(item.shopProductId):'');return;
          }
          if(item.pollId){location.href='polls.html';return;}
          if(item.postId&&item.targetAuthor){
            location.href='profile.html?user='+encodeURIComponent(item.targetAuthor)+'#post-'+encodeURIComponent(item.postId);
            return;
          }
      item.unread = false;
          renderNotifications();
          closeAllPopovers();
          if (item.targetCharId) {
            window.location.href = `character.html?id=${encodeURIComponent(item.targetCharId)}`;
          } else if (item.targetAuthor) {
            window.location.href = `profile.html?user=${encodeURIComponent(item.targetAuthor)}`;
          }
        });
        row=document.createElement('div');
        row._rtNoticeKey=key;row._rtNoticeSignature=signature;row._rtNoticeItem=item;
        row.className='rt-notif-row';
        row.appendChild(btn);
        if(item.id){
          const remove=RT.notificationDeleteButton(()=>mutateInbox('delete',row._rtNoticeItem));
          remove.disabled=notificationBusy;
          row.appendChild(remove);
        }
        // Paint cached cosmetics before a new row becomes visible.
        try{window.RTCosmetics?.paintNotificationRow?.(row);}catch(error){console.warn('Notification cosmetic skipped:',error.message);}
        ordered.push(row);
      });
      const keep=new Set(ordered);
      for(const child of [...listEl.children])if(!keep.has(child))child.remove();
      ordered.forEach((row,index)=>{if(listEl.children[index]!==row)listEl.insertBefore(row,listEl.children[index]||null);});
      listEl.scrollTop=scrollTop;
    }

    if (notifMount) {
      notifMount.className = 'rt-popover-wrap';
      notifMount.innerHTML = buildNotifMarkup();
      renderNotifications();

      const nb = document.getElementById('rtNotifBtn');
      const nd = document.getElementById('rtNotifDrawer');
      nb.addEventListener('click', e => {
        e.stopPropagation();
        const willOpen = !nd.classList.contains('open');
        closeAllPopovers();
        if (willOpen) {
          renderNotifications();
          nd.classList.add('open');
          nb.classList.add('is-open');
          nb.setAttribute('aria-expanded', 'true');
          refreshInbox();
        }
      });

      notifMount.querySelectorAll('[data-rt-notif-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
          notifFilter = btn.dataset.rtNotifFilter;
          notifMount.querySelectorAll('[data-rt-notif-filter]').forEach(b => b.classList.toggle('active', b === btn));
          renderNotifications();
        });
      });

      document.getElementById('rtMarkAllReadBtn').addEventListener('click',()=>mutateInbox('mark'));
    document.getElementById('rtClearNotifsBtn').addEventListener('click',()=>mutateInbox('clear'));
    }

    // ---- Profile Dropdown Menu ----
    if (profileMount) {
      profileMount.className = 'rt-popover-wrap';
      profileMount.innerHTML = buildDropdownMarkup();

      const btn = document.getElementById('rtAvatarMenuBtn');
      const dropdown = document.getElementById('rtProfileDropdown');
      const authBtn = document.getElementById('rtPmAuthBtn');
      const authLabel = document.getElementById('rtPmAuthLabel');


      function renderUser(u) {
        applyAvatar(document.getElementById('rtAvatarTriggerImg'), document.getElementById('rtAvatarTriggerLabel'), u);
        applyAvatar(document.getElementById('rtPmAvImg'), document.getElementById('rtPmAvLabel'), u);
        if (u && (u.username || u.displayName)) {
          document.getElementById('rtPmName').textContent = u.displayName || u.username;
          document.getElementById('rtPmSub').textContent = u.username ? '@'+u.username : '';
          authLabel.textContent = 'Log Out';
        } else {
          document.getElementById('rtPmName').textContent = 'Guest';
          document.getElementById('rtPmSub').textContent = 'Sign in to sync profile';
          authLabel.textContent = 'Log In / Sign Up';
        }
      }

      window.addEventListener('rt-avatar-changed',e=>{
        if(user&&user.id===e.detail.id){
          user.displayName=e.detail.displayName;user.username=e.detail.username;user.avatarUrl=e.detail.avatarUrl;user.avatar_url=e.detail.avatarUrl;renderUser(user);
        }
      });
      renderUser(user);

      btn.addEventListener('click', e => {
        e.stopPropagation();
        const willOpen = !dropdown.classList.contains('open');
        closeAllPopovers();
        if (willOpen) {
          dropdown.classList.add('open');
          btn.classList.add('is-open');
          btn.setAttribute('aria-expanded', 'true');
        }
      });

      document.getElementById('rtPmUserHeader').addEventListener('click', () => {
        closeAllPopovers();
        window.location.href = 'profile.html';
      });

      profileMount.querySelectorAll('[data-rt-action]').forEach(item => {
        item.addEventListener('click', () => {
          closeAllPopovers();
          if (item.tagName !== 'A') {
            const act = item.dataset.rtAction;
            const routes = {
              'profile': 'profile.html',
              'shop': 'shop.html',
              'my-characters': 'my_characters.html',
              'my-chats': 'my_chats.html',
              'my-personas': 'my_personas.html',
              'scripts': 'scripts.html',
              'favorites': './?tab=favorites',
              'following': 'profile_settings.html?tab=following',
              'blocks': 'profile_settings.html?tab=blocks',
              'settings': 'profile_settings.html?tab=profile'
            };
            if (routes[act]) window.location.assign(routes[act]);
          }
        });
      });

      authBtn.addEventListener('click', () => {
        closeAllPopovers();
        if (user) {
          RT.logout();
        } else {
          window.location.href = 'index.html?auth=login';
        }
      });

      // Hydrate session & notifications from DB API
      try {
        const res = await fetch(API.endpoints.me(), { headers: API.headers, credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          const u = data.user || data;
          if (u && (u.id || u.username)) {
            user = u;
            renderUser(user);
          }
        }
      } catch (_) {}
    }

    async function prepareInboxCosmetics(items){
      if(!items.some(n=>n.notificationOwner||n.avatarOwner))return;
      if(!window.RTCosmetics?.prepareNotificationOwners){
        const script=document.getElementById('rtShopCosmeticsScript');
        if(script)await new Promise(resolve=>{
          let timer;
          const done=()=>{clearTimeout(timer);script.removeEventListener('load',done);script.removeEventListener('error',done);resolve();};
          script.addEventListener('load',done,{once:true});script.addEventListener('error',done,{once:true});
          timer=setTimeout(done,1500);
        });
      }
      await window.RTCosmetics?.prepareNotificationOwners?.(items);
    }

    async function refreshInbox(){
      if(!notifMount||document.hidden||RT.owner()==="guest"||notificationBusy)return;
      const revision=notificationRevision,owner=RT.owner(),sequence=++inboxFetchSequence;
      try {
        const nRes = await fetch(API.endpoints.notifications(), { headers: API.headers, credentials: 'include' });
        if (nRes.ok) {
          const nData = await nRes.json();
          const stale=()=>revision!==notificationRevision||notificationBusy||RT.owner()!==owner||sequence!==inboxFetchSequence;
          if(stale())return;
          const next=Array.isArray(nData) ? nData : (nData.notifications || nData.data || []);
          try{await prepareInboxCosmetics(next);}catch(error){console.warn('Notification cosmetics unavailable:',error.message);}
          if(stale())return;
          notifications=next;
          renderNotifications();
        }
      } catch (_) {}
    }

    refreshInbox();
    if(notifMount){
      setInterval(refreshInbox,30000);
    }
    document.addEventListener('click', e => {
      if (!e.target.closest('.rt-popover-wrap')) closeAllPopovers();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeAllPopovers();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSharedHeader);
  } else {
    initSharedHeader();
  }
})();

