ROSETHORN — DATABASE-READY WEBSITE FILES
========================================

Files included:
  db-config.js          Centralized API / database endpoint configuration
  index.html            Homepage (characters feed, spotlight, notifications, auth)
  character.html        Character detail page (loads by ?id=<character-id>)
  create_character.html Character creator (28 core emoji tags + DB custom tags)
  profile.html          Creator profile (loads /api/profile/me or ?user=<username>)
  README.txt            This guide

DATABASE / API INTEGRATION
--------------------------
All demo bots, hardcoded authors, demo comments, and fake notifications have been
removed. Every page fetches its data from the endpoints defined in `db-config.js`:

  GET  /api/auth/me                    Current signed-in user session
  GET  /api/characters                 Characters feed (supports tab, period, sort, q)
  POST /api/characters                 Create a new character
  GET  /api/characters/:id             Single character details
  GET  /api/characters/:id/comments    Character comments
  GET  /api/tags                       Existing custom tags on the site
  POST /api/tags                       Register a newly created custom tag ({ name })
  GET  /api/me/favorite-colors         User's saved card/bio colors
  PUT  /api/me/favorite-colors         Update saved card/bio colors
  GET  /api/me/personas                User's chat personas
  GET  /api/notifications              User notifications
  GET  /api/profile/me                 Current creator profile
  GET  /api/profiles/:username         Public creator profile

To connect your backend, update `window.ROSETHORN_API.baseUrl` in `db-config.js`.


My Characters Page (`my_characters.html`)
- Loads user's created characters dynamically from GET /api/me/characters (plus local Quick Drafts).
- Supports search, sorting, privacy filters (All / Public / Private / Drafts), tag filters, Edit, and Delete (DELETE /api/characters/:id).

Following and Post feed
- GET /api/me/following returns a JSON array or { "following": [...] }, with usernames or objects containing a username. Return 401 for visitors without a session.
- PUT and DELETE /api/me/following/:username create and remove a subscription for the signed-in user. Both operations should be idempotent.
- GET /api/profiles/:username/posts returns an array or { "posts": [...] } of published posts visible to the requesting user. Use the same post data as the profile. The Post page merges these results newest first.
- The footer links to community channels and support email through dialogs.


My Chats Page (`my_chats.html`)
- Loads the signed-in user's chats from GET /api/me/chats and folders from GET /api/me/chat-folders.
- Includes four navigation tabs: All Chats (with collapsible Continue cards and per-character accordions), Recent Chats (latest 15 chats sorted by activity), Published Chats, and Settings.
- Supports folder creation/renaming/deletion (POST /api/me/chat-folders, PATCH/DELETE /api/me/chat-folders/:id), assigning chats to folders (PATCH /api/chats/:id), publishing/unpublishing (PUT /api/chats/:id/publish), deleting chats (DELETE /api/chats/:id), and saving chat preferences (GET/PUT /api/me/chat-settings).


Conversation Page (`chat.html?id=<chat-id>`)
- Start Chat opens a new conversation with the selected character, persona, and initial message. Continue, Recent Chats, and the other My Chats lists open the selected conversation by ID. Old `character.html?...&chat=<chat-id>` links redirect there.
- Run the site from a single HTTP origin, for example `python -m http.server 8000` from this folder, then open `http://localhost:8000`.
- Local character drafts and static hosting where the chat creation endpoint is unavailable can use browser-local conversations. Those conversations appear in My Chats and support saving messages, folders, and deletion. AI responses and publishing require a backend.
- Chat API contract (relative to the `baseUrl` configured in `db-config.js`):
    POST /chats                    { "character_id": "...", "persona_id": null, "greeting_index": 0 }
                                   Return { "chat": { "id": "..." } }. Store the selected greeting as the first message.
    GET  /chats/:id                Return { "chat": { "id": "...", "character_id": "...", "character_name": "...",
                                   "character_avatar": "...", "persona_name": "...", "messages": [...] } }.
    POST /chats/:id/messages       { "content": "...", "client_message_id": "..." }
                                   Store the user's message and generate the character reply.
                                   Return { "messages": [...] } with the complete transcript in chronological order.
                                   Deduplicate retries by chat ID and client_message_id.
  Messages use { "role": "user" or "assistant", "content": "plain text" }.
  Authenticate requests and enforce access to the chat, character, and persona on the server. Include new chats and their updated activity in GET /me/chats.


My Personas Page (`my_personas.html`)
- Loads the signed-in user's chat personas from GET /api/me/personas and persona groups from GET /api/me/persona-groups (with localStorage fallback).
- Supports creating, editing, duplicating, deleting personas (POST /api/me/personas, PATCH/DELETE /api/me/personas/:id), setting the default persona (PUT /api/me/personas/:id/default), and organizing personas into custom groups (POST /api/me/persona-groups, PATCH/DELETE /api/me/persona-groups/:id).
- Linked directly from the profile dropdown menu ("My Personas") across all pages and from the Persona Selector modal on `character.html`.


Scripts & Lorebooks Page (`scripts.html`)
- Loads the signed-in user's scripts and lorebooks from GET /api/me/scripts (with localStorage fallback).
- Supports search, sorting (recently updated, newest, oldest, most messages, name A-Z), and type filtering (All / Advanced Script / Lorebook).
- Supports creating, editing, renaming, and deleting scripts & lorebooks (POST /api/me/scripts, PATCH/DELETE /api/me/scripts/:id), color theme accents, lorebook keyword entries with token estimates, advanced script triggers/code, linked characters popover, and an in-app documentation guide.
- Linked directly from the profile dropdown menu ("Scripts") across all pages.


Create Script Page (`create_script.html`)
- Opened via "+ New Script" on `scripts.html` (and in edit mode via `create_script.html?id=<scriptId>`).
- Includes Script Name (0/100), Script Type cards (Lorebook / Advanced), circular Theme Color wheel with brightness slider, HEX input, live card preview, optional Description (0/500), optional Cover Image upload, and Message Depth (1-10) for Lorebooks.
- Favorite theme colors for Scripts & Lorebooks are stored independently from Character Creator colors via `GET /api/me/script-theme-colors` and `PUT /api/me/script-theme-colors` (separate from `/api/me/favorite-colors`).


Script Editor Page (`script_editor.html`)
- Opens automatically after clicking "Create Script" on `create_script.html` (and when clicking any script card on `scripts.html`).
- 3-pane IDE workspace themed dynamically with each script's custom HEX color:
  - Collapsible left sidebar ("My Scripts") with quick script switching, "+ New Script", and delete.
  - Center editor with line numbers, copy button, live JavaScript syntax check, Version History snapshots (`GET/POST /api/me/scripts/:id/versions`), Script Page overview, Configure link (`create_script.html?id=...`), and Publish button.
  - Resizable right panel with "Character" assignment (`PUT /api/me/scripts/:id/characters`) and interactive "Test Chat" sandbox (unlocked once at least one character is assigned).

Lorebook Editor Features inside `script_editor.html`
- Opens automatically when clicking "Create Script" for a Lorebook on `create_script.html` (or clicking any Lorebook card on `scripts.html`).
- 3 view modes: Visual Accordion Editor (with drag-and-drop reordering, up/down arrows, direct position input `1/N`, Active toggle, Secondary Keys, Category Tag, Constant/Case-Sensitive/Whole-Words flags), Cards Grid View, and bi-directional JSON Editor + Export JSON.
- Tag filter, Sort by Priority / Keys (A-Z), Import JSON (supports SillyTavern & Rosethorn JSON formats), Upload Text (`.txt` / `.md` batch import), and drag-and-drop file import.
- Live "Lorebook Checks" diagnostic panel highlighting entries with missing keywords, empty content, duplicate keys, or high token counts.

Script & Lorebook Page (`script.html`)
- Dedicated public/owner overview page for both Lorebooks and Advanced Scripts (`script.html?id=<scriptId>`).
- Top action bar: Edit Script (`script_editor.html?id=...`), Configure (`create_script.html?id=...`), Save (private changes), and Publish / Published toggle (`POST /api/me/scripts/:id/publish`).
- Hero card with cover image (or themed Book / Braces fallback icon), stats ribbon (messages & linked characters), author byline, timestamps, Private/Public badge, and linked character chips.
- Inline "About this script" rich-text description editor.
- Read-only syntax-highlighted source viewer ("Lorebook Source" formatted JSON for Lorebooks; "Script Source" syntax-highlighted JavaScript for Advanced Scripts) with line numbers, context depth metadata, Copy, and Download buttons.


Profile Settings & Following Page (`profile_settings.html`)
- Unified settings page supporting `?tab=profile|privacy|following|blocks|notifications|security|language` (no Billing tab).
- Following tab displays rectangular emerald-green creator cards with avatar, display name, @username, follower count, creator's core/main tags (shown only when set on their profile; hidden when empty), and a pink Unfollow button (`DELETE /api/me/following/:username`).
- Linked directly from the header profile dropdown menu (`Following`, `Blocks`, `Settings`) across all pages.

Chat preferences
- Customize and Chat settings share one IndexedDB profile per signed-in user on this browser, with a device profile for static hosting. A profile holds appearance, background image, proxy connection, preset library, prompt mode and generation options. The API key stays in browser storage and is used only for direct requests to the configured endpoint.
- Configure a full OpenAI-compatible chat completions URL with browser CORS support and the provider model ID. When a personal proxy is enabled on a server-backed chat, POST /chats/:id/messages includes assistant_reply. The server must persist this client-supplied reply with the user message, deduplicate by client_message_id, and skip its usual generation step.
- For future account synchronization, map non-secret preferences to authenticated per-user records and store background images as private user assets. Use a separate secret store if server-managed credentials are added.

Chat drawers and writing tools
- Chat settings opens on the left and Customize opens on the right. The centered character name opens the author biography. Hold the handle beside a preset instruction to reorder it, or focus the handle and use the arrow keys. The pencil opens the instruction editor. The persona button selects the speaker for future turns. The writing menu improves a draft, proposes a player message, or updates a saved summary via the selected proxy. Draft actions leave the message in the composer for review.
- For server conversations PATCH /chats/:id must persist persona_id, persona_name, persona_avatar, persona_description and summary_text. GET /chats/:id should return these fields and the persona name/avatar snapshot on each user turn. Local conversations handle these fields in browser storage.
- Generation parameters depend on the provider. Context budgeting uses an approximate text length estimate. Streaming uses OpenAI-compatible SSE. Multiple alternatives open a reply chooser. Preset exports exclude proxy credentials.

Provider connections
- Choose a provider, enter its credential, click Connect, select a returned model, then Save. A custom OpenAI-compatible service must expose its model list alongside its chat-completions endpoint. Model catalogs may include models unavailable for chat or outside the credential's generation permissions.
- Google Vertex AI uses a Google Cloud project, location, and OAuth access token. Refresh expired credentials and reconnect. Direct browser requests require the provider to allow CORS.

Polls & Awards Page (`polls.html`)
- All 11 polls (Best Creator of the Week/Month, Best Character of the Week/Month, and 7 Slay nominations) ship empty with zero hardcoded nominees or demo counts; all nominees (up to 15 per poll), vote totals, and timers load from the database.
- GET /api/polls returns active polls with up to 15 nominees each:
  - `best-creator-week`: top 15 authors whose characters held the top 15 spots in Trending · Last 7 Days (`/api/characters?tab=trending&period=7d`).
  - `best-creator-month`: top 15 authors whose characters held the top 15 spots in Popular · This Month (`/api/characters?tab=popular&period=30d`).
  - `best-character-week`: top 15 characters from Trending · Last 7 Days.
  - `best-character-month`: top 15 characters from Popular · This Month.
  - `slay-*` nominations: up to 15 nominees per category from the database.
- GET /api/polls/standings?pollId=best-creator-month powers the "Current Standings" sidebar while Best Creator of the Month is active, updating automatically when a new month's poll begins.
- GET /api/polls/winners populates "Recent Winners" automatically from concluded poll results.
