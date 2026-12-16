// Shared chat links and persistence for the character page, chat, and My Chats.
window.RosethornChats = (() => {
  const { endpoints, headers } = window.ROSETHORN_API;
  const storageKey = 'rosethorn_local_chats_v2:' + window.RT.owner();
  const idOf = chat => chat.id ?? chat.chat_id;
  const href = id => 'chat.html?' + new URLSearchParams({ id });
  const isLocal = id => String(id).startsWith('local:');
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');

  function localChats() {
    return JSON.parse(sessionStorage.getItem(storageKey) || '[]');
  }

  function saveLocal(chat, id = chat.id) {
    const remaining = localChats().filter(item => item.id !== id);
    if (chat) remaining.push(chat);
    sessionStorage.setItem(storageKey, JSON.stringify(remaining));
    return chat;
  }

  function getLocal(id) {
    const chat = localChats().find(item => item.id === id);
    if (!chat) throw Object.assign(new Error('Chat not found.'), { status: 404 });
    return chat;
  }

  async function request(url, method = 'GET', body) {
    const response = await fetch(url, {
      method, headers, credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const json = (response.headers.get('Content-Type') || '').includes('json');
    if (response.status === 204) return null;
    if (!response.ok || !json) {
      const unavailable = [405, 501].includes(response.status)
        || (!json && (response.ok || response.status === 404));
      throw Object.assign(new Error('Chat request failed.'), { status: response.status, unavailable });
    }
    return response.json();
  }

  async function start(character, persona, greetingIndex) {
    if (!character.isLocalDraft) {
      try {
        const data = await request(endpoints.createChat(), 'POST', {
          character_id: character.id, persona_id: persona?.id ?? null,
          greeting_index: greetingIndex,persona_name:persona?.name,persona_avatar:persona?.avatar||persona?.avatarUrl,
          persona_description:persona?.appearance||persona?.desc
        });
        const id = idOf(data?.chat || data?.data || data || {});
        if (id == null || id === '') throw new Error('Chat ID missing.');
        return id;
      } catch (error) {
        if (!error.unavailable) throw error;
      }
    }

    const greeting = document.createElement('template');
    greeting.innerHTML = character.definition.greetings?.[greetingIndex] || '';
    greeting.content.querySelectorAll('script, style').forEach(node => node.remove());
    greeting.content.querySelectorAll('br, p, div').forEach(node => node.after('\n'));
    const content = greeting.content.textContent.trim();
    const now = new Date().toISOString();
    const chat = {
      id: 'local:' + newId(), character_id: character.id,
      character_bio: character.bioHtml || character.customBio || character.description || '',
      soundtrack: character.soundtrack || null,
      character_context: { scenario: character.definition.scenario, personality: character.definition.personality, examples: character.definition.examples },
      character_name: character.chatName || character.name, character_avatar: character.avatarUrl,
      character_status: character.isLocalDraft ? 'unpublished' : 'public',
      character_is_draft: character.isLocalDraft,
      persona_avatar: persona?.avatar || persona?.avatarUrl || '', persona_description: persona?.appearance || persona?.desc || '', persona_id: persona?.id ?? null, persona_name: persona?.name || 'User',
      created_at: now, updated_at: now, last_message: content, message_count: content ? 1 : 0,
      messages: content ? [{ role: 'assistant', content, created_at: now }] : []
    };
    return saveLocal(chat).id;
  }

  async function open(id) {
    if (isLocal(id)) return getLocal(id);
    const payload = await request(endpoints.chatById(id));
    const chat = payload?.chat || payload?.data || payload;
    if (!chat || typeof chat !== 'object' || Array.isArray(chat)) throw new Error('Chat not found.');
    return { ...chat, messages: payload.messages || chat.messages || [] };
  }

  async function send(id, content, clientMessageId) {
    let reply;
    if (await window.RosethornProxy.enabled()) {
      const current = await open(id);
      if (current.messages.some(m => m.id === clientMessageId)) return current.messages;
      try{reply = await window.RosethornProxy.reply(current, content);}
      catch(error){
        const reason=error.message||'';
        const proxyMessage=/^Proxy returned HTTP \d{3}|^Empty response|^Increase context|^Streaming failed|^Cancelled|^Use a trusted/.test(reason)
          ? reason : 'Proxy request failed. Check the endpoint, model, key and browser access (CORS).';
        throw Object.assign(Error('Proxy unavailable'),{proxyMessage});
      }
    }
    if (!isLocal(id)) {
      const payload = await request(endpoints.chatMessages(id), 'POST', {
        content, client_message_id: clientMessageId, ...(reply ? { assistant_reply: reply } : {})
      });
      const messages = payload?.messages || payload?.chat?.messages;
      if (!Array.isArray(messages)) throw new Error('Chat history missing.');
      return messages;
    }

    const chat = getLocal(id);
    if (chat.messages.some(message => message.id === clientMessageId)) return chat.messages;
    const now = new Date().toISOString();
    chat.messages.push({ id: clientMessageId, role: 'user', persona_name: chat.persona_name, persona_avatar: chat.persona_avatar, content, created_at: now });
    if (reply) chat.messages.push({ role: 'assistant', content: reply, created_at: now });
    chat.message_count = chat.messages.length;
    chat.last_message = reply || content;
    chat.updated_at = now;
    return saveLocal(chat).messages;
  }

  function moveLocal(id, folderId) {
    saveLocal({ ...getLocal(id), folder_id: folderId });
  }

  return {
    href, isLocal, newId, start, open, send, localChats, moveLocal,
    async update(id, patch) {
      if (!isLocal(id)) return request(endpoints.chatById(id),'PATCH',patch);
      const chat=getLocal(id);
      if ('persona_id' in patch) for (const m of chat.messages) {
        if (m.role==='user' && !m.persona_name) Object.assign(m,{persona_name:chat.persona_name,persona_avatar:chat.persona_avatar||''});
      }
      return saveLocal(Object.assign(chat,patch));
    },
    deleteLocal: id => saveLocal(null, id),
    clearLocalFolder: folderId => localChats().filter(chat => chat.folder_id === folderId)
      .forEach(chat => moveLocal(chat.id, null))
  };
})();
