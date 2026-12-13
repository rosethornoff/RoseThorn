/**
 * ROSETHORN — Centralized Database / API Configuration
 * ====================================================
 * Point `baseUrl` to your backend server (e.g. 'https://api.rosethorn.app/v1' or '/api').
 * Leave `baseUrl: ''` or set `enabled: false` only if you have not connected a backend yet.
 */
window.ROSETHORN_API = {
  baseUrl: '/api',
  // Email address where backend/mailer will forward submitted user reports
  reportEmail: 'moderation@rosethorn.app',
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  },
  endpoints: {
    // Auth & Current Session
    me: () => `${window.ROSETHORN_API.baseUrl}/auth/me`,
    login: () => `${window.ROSETHORN_API.baseUrl}/auth/login`,
    register: () => `${window.ROSETHORN_API.baseUrl}/auth/register`,
    logout: () => `${window.ROSETHORN_API.baseUrl}/auth/logout`,
    forgotPassword: () => `${window.ROSETHORN_API.baseUrl}/auth/forgot-password`,
    googleOAuth: () => `${window.ROSETHORN_API.baseUrl}/auth/google`,
    discordOAuth: () => `${window.ROSETHORN_API.baseUrl}/auth/discord`,

    // Notifications & User Preferences
    notifications: () => `${window.ROSETHORN_API.baseUrl}/notifications`,
    favoriteColors: () => `${window.ROSETHORN_API.baseUrl}/me/favorite-colors`,
    personas: () => `${window.ROSETHORN_API.baseUrl}/me/personas`,
    personaById: (personaId) => `${window.ROSETHORN_API.baseUrl}/me/personas/${encodeURIComponent(personaId)}`,
    personaDefault: (personaId) => `${window.ROSETHORN_API.baseUrl}/me/personas/${encodeURIComponent(personaId)}/default`,
    personaGroups: () => `${window.ROSETHORN_API.baseUrl}/me/persona-groups`,
    personaGroupById: (groupId) => `${window.ROSETHORN_API.baseUrl}/me/persona-groups/${encodeURIComponent(groupId)}`,
    favorites: () => `${window.ROSETHORN_API.baseUrl}/me/favorites`,
    following: () => `${window.ROSETHORN_API.baseUrl}/me/following`,

    // Characters (Bots)
    characters: () => `${window.ROSETHORN_API.baseUrl}/characters`,
    myCharacters: () => `${window.ROSETHORN_API.baseUrl}/me/characters`,
    characterById: (id) => `${window.ROSETHORN_API.baseUrl}/characters/${encodeURIComponent(id)}`,
    characterPublish: (id) => `${window.ROSETHORN_API.baseUrl}/characters/${encodeURIComponent(id)}/publish`,
    characterLike: (id) => `${window.ROSETHORN_API.baseUrl}/characters/${encodeURIComponent(id)}/like`,
    characterComments: (id) => `${window.ROSETHORN_API.baseUrl}/characters/${encodeURIComponent(id)}/comments`,
    characterCommentById: (id, cid) => `${window.ROSETHORN_API.baseUrl}/characters/${encodeURIComponent(id)}/comments/${encodeURIComponent(cid)}`,

    // Tags (Site-wide custom tags stored in DB)
    tags: () => `${window.ROSETHORN_API.baseUrl}/tags`,

    // Creator Profiles & Posts
    myProfile: () => `${window.ROSETHORN_API.baseUrl}/profile/me`,
    myPosts: () => `${window.ROSETHORN_API.baseUrl}/profile/me/posts`,
    profileByUsername: (username) => `${window.ROSETHORN_API.baseUrl}/profiles/${encodeURIComponent(username)}`,
    profilePosts: (username) => `${window.ROSETHORN_API.baseUrl}/profiles/${encodeURIComponent(username)}/posts`,
    postById: (postId) => `${window.ROSETHORN_API.baseUrl}/posts/${encodeURIComponent(postId)}`,
    postLike: (postId) => `${window.ROSETHORN_API.baseUrl}/posts/${encodeURIComponent(postId)}/like`,
    postComments: (postId) => `${window.ROSETHORN_API.baseUrl}/posts/${encodeURIComponent(postId)}/comments`,

    // Chats, Folders & Chat Settings
    myChats: () => `${window.ROSETHORN_API.baseUrl}/me/chats`,
    createChat: () => `${window.ROSETHORN_API.baseUrl}/chats`,
    chatById: (chatId) => `${window.ROSETHORN_API.baseUrl}/chats/${encodeURIComponent(chatId)}`,
    chatMessages: (chatId) => `${window.ROSETHORN_API.baseUrl}/chats/${encodeURIComponent(chatId)}/messages`,
    chatPublish: (chatId) => `${window.ROSETHORN_API.baseUrl}/chats/${encodeURIComponent(chatId)}/publish`,
    chatFolders: () => `${window.ROSETHORN_API.baseUrl}/me/chat-folders`,
    chatFolderById: (folderId) => `${window.ROSETHORN_API.baseUrl}/me/chat-folders/${encodeURIComponent(folderId)}`,
    chatSettings: () => `${window.ROSETHORN_API.baseUrl}/me/chat-settings`,

    // Scripts & Lorebooks
    scripts: () => `${window.ROSETHORN_API.baseUrl}/me/scripts`,
    scriptById: (scriptId) => `${window.ROSETHORN_API.baseUrl}/me/scripts/${encodeURIComponent(scriptId)}`,
    // Separate from character creator favoriteColors (/me/favorite-colors)
    scriptThemeColors: () => `${window.ROSETHORN_API.baseUrl}/me/script-theme-colors`,
    scriptVersions: (scriptId) => `${window.ROSETHORN_API.baseUrl}/me/scripts/${encodeURIComponent(scriptId)}/versions`,
    scriptCharacters: (scriptId) => `${window.ROSETHORN_API.baseUrl}/me/scripts/${encodeURIComponent(scriptId)}/characters`,
      publicScriptById: (scriptId) => `${window.ROSETHORN_API.baseUrl}/scripts/${encodeURIComponent(scriptId)}`,
      scriptPublish: (scriptId) => `${window.ROSETHORN_API.baseUrl}/me/scripts/${encodeURIComponent(scriptId)}/publish`,

    // Moderation & Safety (Reports forwarded to reportEmail + User/Character/Tag Blocks)
    reports: () => `${window.ROSETHORN_API.baseUrl}/reports`,
    blockUser: (username) => `${window.ROSETHORN_API.baseUrl}/users/${encodeURIComponent(username)}/block`,
    blockedUsers: () => `${window.ROSETHORN_API.baseUrl}/me/blocks`,
    blockCharacter: (characterId) => `${window.ROSETHORN_API.baseUrl}/characters/${encodeURIComponent(characterId)}/block`,
    blockedCharacters: () => `${window.ROSETHORN_API.baseUrl}/me/blocked-characters`,
    blockedTags: () => `${window.ROSETHORN_API.baseUrl}/me/blocked-tags`,

    // Community Polls & Awards
    polls: () => `${window.ROSETHORN_API.baseUrl}/polls`,
    pollById: (pollId) => `${window.ROSETHORN_API.baseUrl}/polls/${encodeURIComponent(pollId)}`,
    pollVote: (pollId) => `${window.ROSETHORN_API.baseUrl}/polls/${encodeURIComponent(pollId)}/vote`,
    pollStandings: () => `${window.ROSETHORN_API.baseUrl}/polls/standings`,
    pollWinners: () => `${window.ROSETHORN_API.baseUrl}/polls/winners`,

    // Account Settings, Notifications & Security
    accountSettings: () => `${window.ROSETHORN_API.baseUrl}/me/settings`,
    notificationSettings: () => `${window.ROSETHORN_API.baseUrl}/me/notification-settings`,
    updateEmail: () => `${window.ROSETHORN_API.baseUrl}/auth/email`,
    changePassword: () => `${window.ROSETHORN_API.baseUrl}/auth/change-password`,
    authMethods: () => `${window.ROSETHORN_API.baseUrl}/me/auth-methods`,
    authMethodByProvider: (provider) => `${window.ROSETHORN_API.baseUrl}/me/auth-methods/${encodeURIComponent(provider)}`,
    sessions: () => `${window.ROSETHORN_API.baseUrl}/me/sessions`,
    signOutOtherSessions: () => `${window.ROSETHORN_API.baseUrl}/me/sessions/others`,
    signOutAllSessions: () => `${window.ROSETHORN_API.baseUrl}/me/sessions/all`,
    deleteAccount: () => `${window.ROSETHORN_API.baseUrl}/me/account`
  }
};
window.RosethornFollowing = {
  async request(path, method = 'GET') {
    const response = await fetch(window.ROSETHORN_API.endpoints.following() + path, {
      method, credentials: 'include', headers: { Accept: 'application/json' }
    });
    if (!response.ok) throw Object.assign(new Error('Following request failed'), { status: response.status });
    return response;
  },

  async list() {
    const response = await this.request('');
    const payload = await response.json();
    const entries = Array.isArray(payload) ? payload : payload.following;
    if (!Array.isArray(entries)) throw new Error('Invalid following response');
    return [...new Set(entries.map(entry => this.normalize(
      typeof entry === 'string' ? entry : entry?.username
    )).filter(Boolean))];
  },

  normalize(username) {
    return typeof username === 'string' ? username.trim().replace(/^@/, '').toLowerCase() : '';
  },

  async set(username, following) {
    const author = this.normalize(username);
    if (!author) throw new Error('Missing author');
    await this.request('/' + encodeURIComponent(author), following ? 'PUT' : 'DELETE');
  }
};
