/**
 * Groups Manager - Interactive Groups & Posts System
 * 
 * Handles fetching groups, posts, creating content, and real-time updates.
 * Supports both backend API (localhost) and client-side storage (GitLab Pages).
 * 
 * @class GroupsManager
 * @author Adriano To The Star
 * @version 1.0.0
 * @since 2025-01
 * 
 * @example
 * // Initialize groups manager
 * const groupsManager = new GroupsManager();
 */
const groupsPlainText = value => String(value ?? '').replace(/[&<>"']/g, letter => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[letter]);
const validGroupNumber = value => Number.isSafeInteger(Number(value)) ? Number(value) : 0;

class GroupsManager {
    /**
     * Create a new GroupsManager instance
     * 
     * Auto-detects environment (GitLab Pages vs localhost) and configures
     * storage accordingly. Initializes default groups if using client storage.
     * 
     * @constructor
     */
    constructor() {
        // Auto-detect environment (GitLab Pages vs localhost)
        const isGitLabPages = window.location.hostname.includes('gitlab.io') || 
                             window.location.hostname.includes('gitlab-pages') ||
                             (window.location.hostname !== 'localhost' && 
                              window.location.hostname !== '127.0.0.1');
        const isLocalBackend = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
                               window.location.port === '3000';
        
        if (isGitLabPages || !isLocalBackend) {
            if (isGitLabPages) {
                console.log('🌐 GitLab Pages detected - Using client-side storage for groups');
            } else {
                console.log('💾 Local static site detected - Using client-side storage for groups');
            }
            this.API_URL = null;
            this.useClientSideStorage = true;
            this.groupsStorageKey = 'adriano_groups';
            this.postsStorageKey = 'adriano_posts';
        } else {
            console.log('💻 Localhost detected - Using backend API for groups');
            this.API_URL = 'http://localhost:3000/api';
            this.useClientSideStorage = false;
        }
        
        this.groups = [];
        this.posts = [];
        this.localPosts = [];
        this.workspaceReadOnly = false;
        this.workspaceReady = false;
        this.localSignInBound = false;
        this.lastReadableWorkspace = null;
        this.workspaceGroupRecordsReadable = true;
        this.workspaceNoteRecordsReadable = true;
        this.currentGroupFilter = null;
        this.init();
    }

    /**
     * Robust JSON fetcher with proxy fallback for external domains.
     * 
     * @param {string} url - Target URL
     * @param {Object} [options={}] - Fetch options
     * @returns {Promise<Object>} JSON response
     */
    async fetchJSON(url, options = {}) {
        try {
            // First attempt: direct fetch
            const response = await fetch(url, options);
            if (response.ok) return await response.json();
            throw new Error(`HTTP error! status: ${response.status}`);
        } catch (error) {
            console.warn(`Direct fetch failed for ${url}, trying proxies...`, error);
            
            // Second attempt: AllOrigins proxy
            try {
                const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
                const proxyRes = await fetch(proxyUrl);
                if (proxyRes.ok) {
                    const data = await proxyRes.json();
                    return typeof data.contents === 'string' ? JSON.parse(data.contents) : data.contents;
                }
            } catch (proxyError) {
                console.warn('AllOrigins proxy failed:', proxyError);
            }

            // Third attempt: corsproxy.io fallback
            try {
                const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(url)}`;
                const proxyRes = await fetch(proxyUrl, options);
                if (proxyRes.ok) return await proxyRes.json();
            } catch (proxyError) {
                console.error('All proxies failed:', proxyError);
            }

            throw error; // Rethrow original error if all fail
        }
    }

    starterTopics() {
        return [{ id: 1, name: 'Cosmic Explorers', description: 'Main community for all space enthusiasts', members: [], posts: [] }];
    }

    readWorkspaceRecord(key, accepts) {
        try {
            const raw = localStorage.getItem(key);
            if (raw === null) return { ok: true, missing: true };
            const rows = JSON.parse(raw);
            if (!Array.isArray(rows) || !rows.every(accepts)) return { ok: false };
            return { ok: true, missing: false, rows };
        } catch {
            return { ok: false };
        }
    }

    loadClientWorkspace() {
        // Read both existing keys before writing any defaults. Blocked or unreadable data is never replaced.
        const group = this.readWorkspaceRecord(this.groupsStorageKey, row => row && validGroupNumber(row.id) > 0);
        const note = this.readWorkspaceRecord(this.postsStorageKey, row => row && validGroupNumber(row.id) > 0 &&
            validGroupNumber(row.groupId) > 0 && (!row.comments || Array.isArray(row.comments) && row.comments.every(Boolean)));
        const pending = [];
        let ready = group.ok && note.ok;
        if (ready) {
            if (group.missing) pending.push([this.groupsStorageKey, JSON.stringify(this.starterTopics())]);
            if (note.missing) pending.push([this.postsStorageKey, JSON.stringify([])]);
            const created = [];
            try {
                for (const [key, value] of pending) {
                    // Another tab may have supplied a record between the initial read and this write.
                    if (localStorage.getItem(key) !== null) throw new Error('Groups storage changed during initialization');
                    localStorage.setItem(key, value);
                    created.push([key, value]);
                }
            } catch {
                ready = false;
                for (const [key, value] of created.reverse()) {
                    // Only undo the exact default just written here, never an existing or changed record.
                    try { if (localStorage.getItem(key) === value) localStorage.removeItem(key); } catch { /* read-only until retried */ }
                }
            }
        }
        this.workspaceReadOnly = !ready;
        if (ready) {
            this.groups = group.missing ? this.starterTopics() : group.rows;
            this.localPosts = note.missing ? [] : note.rows;
            this.workspaceGroupRecordsReadable = true;
            this.workspaceNoteRecordsReadable = true;
            this.rememberReadableWorkspace();
        } else {
            const last = this.lastReadableWorkspace;
            this.workspaceGroupRecordsReadable = group.ok && !group.missing || Boolean(last);
            this.workspaceNoteRecordsReadable = note.ok && !note.missing || Boolean(last);
            this.groups = group.rows ?? last?.groups ?? this.starterTopics();
            this.localPosts = note.rows ?? last?.posts ?? [];
        }
        this.setLocalPostView(this.currentGroupFilter);
        const warning = document.getElementById('groups-storage-notice');
        if (warning) warning.hidden = !this.workspaceReadOnly;
    }

    rememberReadableWorkspace() {
        this.lastReadableWorkspace = { groups: this.groups, posts: this.localPosts };
    }

    setLocalPostView(groupId) {
        this.posts = groupId ? this.localPosts.filter(post => Number(post.groupId) === groupId) : this.localPosts;
    }

    canUpdateLocalWorkspace() {
        return !this.useClientSideStorage || !this.workspaceReadOnly;
    }

    /**
     * Get groups from localStorage
     * 
     * @private
     * @returns {Array<Object>} Array of group objects
     */
    getGroupsFromStorage() {
        const groupsJson = localStorage.getItem(this.groupsStorageKey);
        return JSON.parse(groupsJson || '[]');
    }

    /**
     * Save groups to localStorage
     * 
     * @private
     * @param {Array<Object>} groups - Array of group objects to save
     * @returns {void}
     */
    saveGroupsToStorage(groups) {
        localStorage.setItem(this.groupsStorageKey, JSON.stringify(groups));
    }

    /**
     * Get posts from localStorage
     * 
     * @private
     * @returns {Array<Object>} Array of post objects
     */
    getPostsFromStorage() {
        const postsJson = localStorage.getItem(this.postsStorageKey);
        return JSON.parse(postsJson || '[]');
    }

    /**
     * Save posts to localStorage
     * 
     * @private
     * @param {Array<Object>} posts - Array of post objects to save
     * @returns {void}
     */
    savePostsToStorage(posts) {
        localStorage.setItem(this.postsStorageKey, JSON.stringify(posts));
    }

    /**
     * Initialize the groups manager
     * 
     * Loads groups and posts, renders UI, sets up event listeners,
     * and starts auto-refresh interval (30 seconds).
     * 
     * @public
     * @async
     * @returns {Promise<void>}
     */
    async init() {
        this.setStartupStatus('Opening the Groups workspace…');
        try {
            if (!window.authManager) throw new Error('Groups profile controls are unavailable.');
            this.trackEvent('g_ro_up_sm_an_ag_er_initialized');
            await this.loadGroups();
            await this.loadPosts();
            this.render();
            this.setupEventListeners();
            if (!this.localSignInBound) throw new Error('Groups sign-in controls are missing.');
            this.workspaceReady = true;
            this.updateComposerAvailability();
            this.setStartupContentAvailable(true);
            window.addEventListener('ita:auth-changed', () => {
                this.updateComposerAvailability();
                this.render();
            });

            // Auto-refresh every 30 seconds.
            this.refreshInterval = setInterval(() => this.refresh(), 30000);
            this.finishStartupNotice();
        } catch {
            this.workspaceReady = false;
            this.setStartupContentAvailable(false);
            this.updateComposerAvailability();
            const storageNotice = document.getElementById('groups-storage-notice');
            if (storageNotice) storageNotice.hidden = true;
            this.setStartupStatus('Groups could not open. Retry this page or open Members to manage your browser-local profile.');
        }
    }

    setStartupContentAvailable(available) {
        for (const id of ['groups-list', 'posts-container', 'local-note-filter']) {
            document.getElementById(id)?.toggleAttribute('inert', !available);
        }
        const legacy = document.querySelector('[data-legacy-group-filter]');
        if (legacy) legacy.hidden = !available || this.useClientSideStorage;
    }

    setStartupStatus(message) {
        const status = document.getElementById('groups-startup-status');
        if (status) status.textContent = message;
    }

    finishStartupNotice() {
        const notice = document.getElementById('groups-startup-notice');
        if (!notice) return;
        if (!notice.contains(document.activeElement)) {
            notice.hidden = true;
            return;
        }
        // Do not remove Members or Retry from beneath a visitor using it.
        this.setStartupStatus(this.workspaceReadOnly ? 'Groups has opened in read-only mode.' : 'The Groups workspace is ready.');
        const leave = event => {
            if (!notice.contains(event.relatedTarget)) {
                notice.hidden = true;
                notice.removeEventListener('focusout', leave);
            }
        };
        notice.addEventListener('focusout', leave);
    }

    trackEvent(eventName, data = {}) {
        try {
            if (typeof window !== 'undefined' && window.performanceMonitoring) {
                window.performanceMonitoring.recordMetric("g_ro_up_sm_an_ag_er_" + eventName, 1, data);
            }
        } catch (e) { /* Silent fail */ }
    }

    enableClientSideStorageFallback() {
        if (this.useClientSideStorage) {
            return;
        }

        console.log('📦 Backend API unavailable - Using client-side storage for groups');
        this.API_URL = null;
        this.useClientSideStorage = true;
        this.groupsStorageKey = 'adriano_groups';
        this.postsStorageKey = 'adriano_posts';
        this.loadClientWorkspace();
    }

    /**
     * Cleanup resources
     * 
     * Clears refresh interval to prevent memory leaks.
     * 
     * @public
     * @returns {void}
     */
    cleanup() {
        // Clear refresh interval
        if (this.refreshInterval) {
            clearInterval(this.refreshInterval);
            this.refreshInterval = null;
        }
    }

    /**
     * Load groups from storage or API
     * 
     * Loads from localStorage if on GitLab Pages, otherwise from backend API.
     * Creates default group if none exist.
     * 
     * @private
     * @async
     * @returns {Promise<void>}
     */
    async loadGroups() {
        try {
            console.log('📋 Loading groups...');
            
            if (this.useClientSideStorage) {
                // Load from localStorage
                this.loadClientWorkspace();
                console.log(`✓ Loaded ${this.groups.length} local topics`);
            } else {
                // Load from backend
                this.groups = await this.fetchJSON(`${this.API_URL}/groups`);
                console.log(`✓ Loaded ${this.groups.length} groups from backend`);
            }
        } catch (error) {
            if (!this.useClientSideStorage) {
                try {
                    this.enableClientSideStorageFallback();
                    console.log(`✓ Loaded ${this.groups.length} local topics`);
                    return;
                } catch (fallbackError) {
                    console.warn('✗ Backend unavailable and fallback failed:', fallbackError);
                }
            }

            console.warn('✗ Error loading groups:', error);
            // Fallback to default group
            if (this.groups.length === 0) {
                this.groups = [{
                    id: 1,
                    name: 'Cosmic Explorers',
                    description: 'Main community for all space enthusiasts',
                    members: [],
                    posts: []
                }];
            }
            this.showError('Failed to load groups');
        }
    }

    /**
     * Load posts from storage or API
     * 
     * Loads all posts or posts for a specific group.
     * Note: Currently only supports backend API, needs client-side storage support.
     * 
     * @private
     * @async
     * @param {number|null} [groupId=null] - Optional group ID to filter posts
     * @returns {Promise<void>}
     */
    async loadPosts(groupId = null) {
        try {
            console.log(`📰 Loading posts${groupId ? ` for group ${groupId}` : ''}...`);

            if (this.useClientSideStorage) {
                this.setLocalPostView(groupId);
                console.log(`✓ Loaded ${this.posts.length} local notes`);
                return;
            }

            const url = groupId
                ? `${this.API_URL}/posts?groupId=${groupId}`
                : `${this.API_URL}/posts`;

            this.posts = await this.fetchJSON(url);
            console.log(`✓ Loaded ${this.posts.length} posts`);
        } catch (error) {
            if (!this.useClientSideStorage) {
                try {
                    this.enableClientSideStorageFallback();
                    this.setLocalPostView(groupId);
                    console.log(`✓ Loaded ${this.posts.length} local notes`);
                    return;
                } catch (fallbackError) {
                    console.warn('✗ Backend unavailable and fallback failed:', fallbackError);
                }
            }

            console.warn('✗ Error loading posts:', error);
            this.showError('Failed to load posts');
        }
    }

    /**
     * Refresh groups and posts data
     * 
     * Reloads data and re-renders posts. Called automatically every 30 seconds.
     * 
     * @private
     * @async
     * @returns {Promise<void>}
     */
    async refresh(retryStorage = false) {
        const wasReadOnly = this.workspaceReadOnly;
        // Do not repeatedly attempt denied writes on the normal background timer.
        if (wasReadOnly && !retryStorage) return;
        const restore = retryStorage && document.activeElement?.id === 'retry-groups-storage';
        console.log('🔄 Refreshing data...');
        await this.loadGroups();
        await this.loadPosts(this.currentGroupFilter);
        if (this.useClientSideStorage && (retryStorage || wasReadOnly !== this.workspaceReadOnly)) {
            this.renderGroups();
            this.updateComposerAvailability();
        }
        this.renderPosts();
        if (restore && !this.workspaceReadOnly) document.getElementById('groups-topics-heading')?.focus({ preventScroll: true });
    }

    /**
     * Join a group
     * 
     * Adds current user to group members. Requires authentication.
     * Works with both client-side storage and backend API.
     * 
     * @public
     * @async
     * @param {number} groupId - ID of group to join
     * @returns {Promise<void>}
     */
    async joinGroup(groupId) {
        if (!this.canUpdateLocalWorkspace()) return false;
        if (!authManager || !authManager.isAuthenticated()) {
            if (typeof showModal === 'function') {
                showModal('login-modal');
            }
            return;
        }

        try {
            console.log(`👥 Joining group ${groupId}...`);
            
            if (this.useClientSideStorage) {
                // Client-side: Add user to group
                const groups = this.getGroupsFromStorage();
                const group = groups.find(g => g.id === groupId);
                if (group) {
                    const currentUser = authManager.getCurrentUser();
                    if (currentUser && !group.members.includes(currentUser.id)) {
                        group.members.push(currentUser.id);
                        this.saveGroupsToStorage(groups);
                        this.groups = groups;
                        this.rememberReadableWorkspace();
                        console.log('✓ Successfully joined group');
                        const oldJoinFocus = document.activeElement?.id === `group-join-${groupId}`;
                        this.setLocalWorkspaceStatus('Saved this group for your profile in this browser.');
                        this.render();
                        if (oldJoinFocus) document.getElementById(`group-state-${groupId}`)?.focus({ preventScroll: true });
                    }
                }
            } else {
                // Backend: Use API
                const data = await this.fetchJSON(`${this.API_URL}/groups/${groupId}/join`, {
                    method: 'POST',
                    headers: authManager.getHeaders(),
                });

                console.log('✓ Successfully joined group');
                await this.refresh();
                this.showSuccess('Successfully joined group!');
            }
            
        } catch (error) {
            console.error('✗ Error joining group:', error);
            this.showError(error.message || 'Failed to join group');
        }
    }

    /**
     * Create a new post in a group
     * 
     * Creates a post with author info, timestamp, and initial stats.
     * Requires authentication. Works with both client-side storage and backend API.
     * 
     * @public
     * @async
     * @param {number} groupId - ID of group to post in
     * @param {string} content - Post content text
     * @returns {Promise<void>}
     */
    async createPost(groupId, content) {
        if (!this.canUpdateLocalWorkspace()) return false;
        if (!authManager || !authManager.isAuthenticated()) {
            if (typeof showModal === 'function') {
                showModal('login-modal');
            }
            return false;
        }

        try {
            console.log(`✍ Creating post in group ${groupId}...`);
            
            if (this.useClientSideStorage) {
                // Client-side: Create post in localStorage
                const posts = this.getPostsFromStorage();
                const currentUser = authManager.getCurrentUser();
                
                if (!currentUser) {
                    throw new Error('You must be logged in to create a post');
                }
                
                const newPost = {
                    id: posts.length > 0 ? Math.max(...posts.map(p => p.id)) + 1 : 1,
                    groupId: parseInt(groupId, 10),
                    authorId: currentUser.id,
                    authorName: currentUser.username || currentUser.fullName || 'Anonymous',
                    content: content.trim(),
                    likes: 0,
                    comments: [],
                    views: 0,
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString()
                };
                
                posts.push(newPost);
                this.savePostsToStorage(posts);
                this.localPosts = posts;
                this.setLocalPostView(this.currentGroupFilter);
                this.rememberReadableWorkspace();
                console.log('✓ Post created successfully');
                this.setLocalWorkspaceStatus('Note saved in this browser.');
                this.render();
                return true;
            } else {
                // Backend: Use API
                const data = await this.fetchJSON(`${this.API_URL}/posts`, {
                    method: 'POST',
                    headers: authManager.getHeaders(),
                    body: JSON.stringify({ groupId, content }),
                });

                console.log('✓ Post created successfully');
                await this.refresh();
                this.showSuccess('Post created!');
                return true;
            }
            
        } catch (error) {
            console.error('✗ Error creating post:', error);
            // The local dialog already owns the draft error and focus recovery.
            if (!this.useClientSideStorage) this.showError(error.message || 'Failed to create post');
            return false;
        }
    }

    /**
     * Like a post
     * 
     * Increments post like count. Requires authentication.
     * Currently only supports backend API.
     * 
     * @public
     * @async
     * @param {number} postId - ID of post to like
     * @returns {Promise<void>}
     */
    async likePost(postId) {
        if (!authManager.isAuthenticated()) {
            showModal('login-modal');
            return;
        }

        try {
            const data = await this.fetchJSON(`${this.API_URL}/posts/${postId}/like`, {
                method: 'POST',
                headers: authManager.getHeaders(),
            });

            console.log(`👍 Post ${postId} liked`);
            
            // Update UI
            const likeButton = document.querySelector(`[data-post-id="${postId}"] .like-count`);
            if (likeButton) {
                likeButton.textContent = `${data.likes} Likes`;
            }
            
        } catch (error) {
            console.error('✗ Error liking post:', error);
        }
    }

    /**
     * Add a comment to a post
     * 
     * Creates a comment with author info and timestamp.
     * Requires authentication. Works with both client-side storage and backend API.
     * 
     * @public
     * @async
     * @param {number} postId - ID of post to comment on
     * @param {string} content - Comment content text
     * @returns {Promise<void>}
     */
    async addComment(postId, content) {
        if (!this.canUpdateLocalWorkspace()) return false;
        if (!authManager || !authManager.isAuthenticated()) {
            if (typeof showModal === 'function') {
                showModal('login-modal');
            }
            return;
        }

        try {
            if (this.useClientSideStorage) {
                // Client-side: Add comment in localStorage
                const posts = this.getPostsFromStorage();
                const post = posts.find(p => p.id === postId);
                const currentUser = authManager.getCurrentUser();
                
                if (!currentUser) {
                    throw new Error('You must be logged in to add a comment');
                }
                
                if (post) {
                    if (!post.comments) {
                        post.comments = [];
                    }
                    
                    const newComment = {
                        id: post.comments.length > 0 ? Math.max(...post.comments.map(c => c.id)) + 1 : 1,
                        authorId: currentUser.id,
                        authorName: currentUser.username || currentUser.fullName || 'Anonymous',
                        content: content.trim(),
                        createdAt: new Date().toISOString()
                    };
                    
                    post.comments.push(newComment);
                    this.savePostsToStorage(posts);
                    this.localPosts = posts;
                    this.setLocalPostView(this.currentGroupFilter);
                    this.rememberReadableWorkspace();
                    console.log(`💬 Comment added to post ${postId}`);
                    this.render();
                    return true;
                }
                return false;
            } else {
                // Backend: Use API
                const data = await this.fetchJSON(`${this.API_URL}/posts/${postId}/comments`, {
                    method: 'POST',
                    headers: authManager.getHeaders(),
                    body: JSON.stringify({ content }),
                });

                console.log(`💬 Comment added to post ${postId}`);
                await this.refresh();
            }
            
        } catch (error) {
            console.error('✗ Error adding comment:', error);
            if (!this.useClientSideStorage) this.showError(error.message || 'Failed to add comment');
            return false;
        }
    }

    /**
     * Filter posts by group
     * 
     * Sets current group filter and reloads posts for that group.
     * 
     * @public
     * @param {number|null} groupId - Group ID to filter by, or null for all posts
     * @returns {void}
     */
    filterByGroup(groupId) {
        this.currentGroupFilter = groupId;
        if (this.useClientSideStorage) {
            this.setLocalPostView(groupId);
            this.renderPosts();
        } else {
            this.loadPosts(groupId).then(() => this.renderPosts());
        }
    }

    /**
     * Setup event listeners for UI interactions
     * 
     * Handles create post button, submit post form, and group filter buttons.
     * 
     * @private
     * @returns {void}
     */
    localTopicOptions() {
        const options = new Map();
        if (this.workspaceGroupRecordsReadable) {
            for (const group of this.groups) {
                const id = validGroupNumber(group.id);
                if (id > 0 && !options.has(id)) {
                    options.set(id, String(group.name ?? '').trim() || `Topic ${id}`);
                }
            }
        }
        if (this.workspaceNoteRecordsReadable) {
            for (const post of this.localPosts) {
                const id = validGroupNumber(post.groupId);
                if (id > 0 && !options.has(id)) options.set(id, `Unavailable topic · saved ID ${id}`);
            }
        }
        return options;
    }

    updateLocalTopicFilter() {
        if (!this.useClientSideStorage) return;
        const selector = document.getElementById('local-note-topic');
        const view = document.getElementById('local-note-filter');
        const status = document.getElementById('local-note-filter-results');
        const legacy = document.querySelector('[data-legacy-group-filter]');
        if (!selector || !view || !status || !legacy) return;

        const options = this.localTopicOptions();
        const wanted = [['', 'All topics'], ...[...options].map(([id, label]) => [String(id), label])];
        const prior = [...selector.options];
        const active = document.activeElement === selector;
        const unavailable = !this.workspaceNoteRecordsReadable;
        const lostSelection = !unavailable && this.currentGroupFilter !== null && !options.has(this.currentGroupFilter);
        if (lostSelection) {
            this.currentGroupFilter = null;
            this.setLocalPostView(null);
        }

        legacy.hidden = true;
        view.hidden = false;
        if (prior.length !== wanted.length || wanted.some(([value, label], i) => prior[i].value !== value || prior[i].textContent !== label)) {
            selector.replaceChildren(...wanted.map(([value, label]) => new Option(label, value)));
        }
        selector.disabled = unavailable || !options.size;
        selector.value = this.currentGroupFilter !== null && options.has(this.currentGroupFilter) ? String(this.currentGroupFilter) : '';
        if (active && selector.disabled) {
            const retry = document.getElementById('retry-groups-storage');
            const notice = document.getElementById('groups-storage-notice');
            const next = unavailable && retry && notice && !notice.hidden ? retry : document.getElementById('groups-note-heading');
            next?.focus();
        }
        const count = this.posts.length;
        const message = unavailable
            ? 'Saved notes are unavailable. Retry local storage to check again.'
            : (lostSelection ? 'The previous topic is no longer available. ' : '') +
              (count ? `${count} readable ${count === 1 ? 'note' : 'notes'} shown.` :
               this.currentGroupFilter !== null ? 'No readable notes match this topic.' : 'No readable notes to show.');
        if (status.textContent !== message) status.textContent = message;
        return options;
    }

    updateComposerAvailability() {
        const button = document.getElementById('create-post-btn');
        if (button) {
            button.hidden = !this.workspaceReady || !this.canUpdateLocalWorkspace() || !authManager?.isAuthenticated?.() || !this.groups.length;
            button.textContent = this.useClientSideStorage ? 'Write a local note' : 'Create Post';
        }
        const intro = document.querySelector('.groups-notebook-intro');
        if (intro) intro.hidden = !this.useClientSideStorage;
        const login = document.getElementById('groups-profile-link');
        if (login) {
            login.disabled = !this.workspaceReady || !this.localSignInBound || !this.canUpdateLocalWorkspace();
            login.textContent = this.useClientSideStorage ? 'Sign in locally' : 'Login';
        }
        const retry = document.getElementById('retry-groups-storage');
        if (retry) retry.disabled = !this.workspaceReady;
        if (!this.workspaceReady || !this.canUpdateLocalWorkspace() || !authManager?.isAuthenticated?.()) {
            const dialog = document.getElementById('create-post-modal');
            if (dialog?.open) dialog.close();
        }
    }

    setupLocalSignIn() {
        const opener = document.getElementById('groups-profile-link');
        const dialog = document.getElementById('groups-local-login');
        const form = document.getElementById('groups-local-login-form');
        const name = document.getElementById('groups-local-login-name');
        const secret = document.getElementById('groups-local-login-secret');
        const error = document.getElementById('groups-local-login-status');
        const submit = document.getElementById('submit-groups-local-login');
        const cancel = document.getElementById('cancel-groups-local-login');
        if (!opener || !dialog || !form || !name || !secret || !error || !submit || !cancel) return false;
        const local = () => this.useClientSideStorage && authManager?.isLocalPlatform;
        opener.addEventListener('click', () => {
            if (!this.canUpdateLocalWorkspace()) return;
            if (!local()) {
                showModal('login-modal');
                return;
            }
            if (typeof dialog.showModal !== 'function') {
                this.setLocalWorkspaceStatus('The local sign-in dialog is unavailable. Open Members to continue.');
                return;
            }
            error.textContent = '';
            if (!dialog.open) dialog.showModal();
        });
        dialog.addEventListener('close', () => {
            secret.value = '';
            if (!opener.hidden) opener.focus({ preventScroll: true });
            else document.getElementById('create-post-btn')?.focus({ preventScroll: true });
        });
        cancel.addEventListener('click', () => dialog.close());
        dialog.addEventListener('cancel', event => {
            if (submit.disabled) event.preventDefault();
        });
        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (!local() || !this.canUpdateLocalWorkspace() || submit.disabled) return;
            error.textContent = '';
            submit.disabled = true;
            cancel.disabled = true;
            let ok = false;
            try {
                const result = await authManager.login(name.value, secret.value);
                if (!result?.success) {
                    error.textContent = result?.error || 'This browser could not sign in.';
                } else {
                    const saved = JSON.parse(localStorage.getItem('ita_local_session_v1') || 'null');
                    ok = Boolean(saved?.id && saved.id === result.user?.id);
                    if (!ok) {
                        authManager.logout();
                        error.textContent = 'Browser storage did not keep this sign-in. You are not signed in.';
                    }
                }
            } catch {
                if (authManager.isAuthenticated()) authManager.logout();
                error.textContent = 'This browser could not read or save the local sign-in.';
            } finally {
                submit.disabled = false;
                cancel.disabled = false;
            }
            secret.value = '';
            if (!ok) {
                secret.focus();
                return;
            }
            this.setLocalWorkspaceStatus('Signed in to the local workspace in this browser.');
            dialog.close();
        });
        return true;
    }

    setLocalWorkspaceStatus(message) {
        const status = document.getElementById('groups-workspace-status');
        if (status) status.textContent = message;
    }

    setupEventListeners() {
        this.localSignInBound = this.setupLocalSignIn();
        document.getElementById('retry-groups-storage')?.addEventListener('click', () => this.refresh(true));
        const notes = document.getElementById('posts-container');
        const topic = document.getElementById('local-note-topic');
        topic?.addEventListener('change', () => {
            if (!this.useClientSideStorage || topic.disabled) return;
            const id = topic.value ? validGroupNumber(topic.value) : null;
            if (id === null || this.localTopicOptions().has(id)) this.filterByGroup(id);
        });
        notes?.addEventListener('click', event => {
            const action = event.target.closest('button[data-note-topic]');
            if (!this.useClientSideStorage || !action || !topic || topic.disabled) return;
            const id = validGroupNumber(action.dataset.noteTopic);
            if (!this.localTopicOptions().has(id)) return;
            this.filterByGroup(id);
            if (!topic.disabled) topic.focus();
        });
        notes?.addEventListener('submit', async event => {
            const form = event.target.closest('form[data-local-note-reply]');
            if (!form || !this.useClientSideStorage) return;
            event.preventDefault();
            if (!this.canUpdateLocalWorkspace()) return;
            const id = validGroupNumber(form.dataset.localNoteReply);
            const input = form.elements.reply;
            const submit = form.querySelector('button');
            const status = document.getElementById(`local-reply-status-${id}`);
            if (!id || !input || !submit || submit.disabled || !status) return;
            const text = input.value.trim();
            if (!text) {
                status.textContent = 'Write a reply first.';
                input.focus();
                return;
            }
            submit.disabled = true;
            let saved = false;
            try { saved = await this.addComment(id, text); }
            finally { submit.disabled = false; }
            if (!saved) {
                status.textContent = 'The reply could not be saved. Your draft is still here.';
                input.focus();
                return;
            }
            const next = document.getElementById(`local-reply-status-${id}`);
            if (next) next.textContent = 'Reply saved in this browser.';
            document.getElementById(`comment-input-${id}`)?.focus({ preventScroll:true });
        });
        const trigger = document.getElementById('create-post-btn');
        const dialog = document.getElementById('create-post-modal');
        const form = document.getElementById('group-note-form');
        const select = document.getElementById('post-group-select');
        const note = document.getElementById('post-content');
        const submit = document.getElementById('submit-post-btn');
        const cancel = document.getElementById('cancel-group-note');
        const status = document.getElementById('group-note-status');
        if (trigger && dialog && form && select && note && submit && cancel && status) {
            let opener = null;
            trigger.addEventListener('click', () => {
                if (!this.canUpdateLocalWorkspace()) return;
                if (!authManager.isAuthenticated()) {
                    document.getElementById('groups-profile-link')?.focus();
                    return;
                }
                if (typeof dialog.showModal !== 'function') {
                    this.setLocalWorkspaceStatus('The note editor is unavailable in this browser.');
                    return;
                }
                opener = trigger;
                const preferred = select.value || String(this.currentGroupFilter || this.groups[0]?.id || '');
                select.replaceChildren(...this.groups.filter(group => validGroupNumber(group.id)).map(group =>
                    new Option(String(group.name || 'Local group'), String(group.id))));
                if ([...select.options].some(o => o.value === preferred)) select.value = preferred;
                status.textContent = '';
                if (!dialog.open) dialog.showModal();
            });
            cancel.addEventListener('click', () => dialog.close());
            dialog.addEventListener('close', () => {
                if (opener?.isConnected && !opener.hidden) opener.focus({ preventScroll: true });
                opener = null;
            });
            dialog.addEventListener('cancel', event => {
                if (submit.disabled) event.preventDefault();
            });
            form.addEventListener('submit', async event => {
                event.preventDefault();
                if (submit.disabled) return;
                const groupId = validGroupNumber(select.value);
                const content = note.value.trim();
                if (!groupId || !this.groups.some(g => Number(g.id) === groupId) || !content) {
                    status.textContent = 'Choose a group and write a note.';
                    if (!content) note.focus(); else select.focus();
                    return;
                }
                submit.disabled = true;
                cancel.disabled = true;
                let saved = false;
                try { saved = await this.createPost(groupId, content); }
                finally { submit.disabled = false; cancel.disabled = false; }
                if (!saved) {
                    status.textContent = 'The note could not be saved. Your draft is still here.';
                    note.focus();
                    return;
                }
                note.value = '';
                status.textContent = '';
                dialog.close();
            });
        }

        // Group filter buttons
        document.addEventListener('click', (e) => {
            if (e.target.classList.contains('filter-group-btn')) {
                const groupId = e.target.dataset.groupId;
                this.filterByGroup(groupId ? parseInt(groupId, 10) : null);
                
                // Update active state
                document.querySelectorAll('.filter-group-btn').forEach(btn => {
                    btn.classList.remove('active');
                });
                e.target.classList.add('active');
            }
        });
    }

    /**
     * Render all groups and posts
     * 
     * @private
     * @returns {void}
     */
    render() {
        this.renderGroups();
        this.renderPosts();
    }

    /**
     * Render groups list
     * 
     * Creates HTML for all groups with stats and join buttons.
     * 
     * @private
     * @returns {void}
     */
    renderGroups() {
        const container = document.getElementById('groups-list');
        if (!container) return;

        const user = authManager?.getCurrentUser?.();
        container.innerHTML = this.groups.map(group => {
            const id = validGroupNumber(group.id);
            const members = Array.isArray(group.members) ? group.members : [];
            const joined = Boolean(id && user && (this.useClientSideStorage
                ? members.includes(user.id) : user.groups?.includes(group.id)));
            const posts = this.useClientSideStorage
                ? this.localPosts.filter(post => Number(post.groupId) === id).length
                : Number(group.posts) || 0;
            return `
            <div class="group-card" data-entrance="slideUp">
                <h3>${groupsPlainText(group.name)}</h3>
                <p>${groupsPlainText(group.description)}</p>
                <div class="group-stats">
                    ${!this.workspaceGroupRecordsReadable ? '<span>Preview topic</span>' : `<span>${members.length} ${this.useClientSideStorage ? (members.length === 1 ? 'local member record' : 'local member records') : (members.length === 1 ? 'member' : 'members')}</span>`}
                    ${!this.workspaceNoteRecordsReadable ? '<span>Saved notes unavailable</span>' : `<span>${posts} ${this.useClientSideStorage ? (posts === 1 ? 'local note' : 'local notes') : (posts === 1 ? 'post' : 'posts')}</span>`}
                </div>
                ${user && id && !joined && this.canUpdateLocalWorkspace() ? `
                    <button type="button" class="join-group-btn" id="group-join-${id}" onclick="groupsManager.joinGroup(${id})">
                        ${this.useClientSideStorage ? 'Save to local profile' : 'Join Group'}
                    </button>
                ` : joined && this.workspaceGroupRecordsReadable ? `
                    <span class="member-badge" id="group-state-${id}" tabindex="-1">${this.useClientSideStorage ? 'Saved on this browser' : 'Member'}</span>
                ` : ''}
            </div>
            `;
        }).join('');
    }

    /**
     * Render posts list
     * 
     * Creates HTML for all posts with author, content, likes, comments, and actions.
     * Shows empty state if no posts exist.
     * 
     * @private
     * @returns {void}
     */
    renderPosts() {
        const container = document.getElementById('posts-container');
        if (!container) return;
        const localTopics = this.updateLocalTopicFilter();

        if (this.posts.length === 0) {
            container.innerHTML = `
                <div class="no-posts">
                    <p>${this.useClientSideStorage && this.currentGroupFilter !== null && this.workspaceNoteRecordsReadable
                        ? 'Choose another topic or All topics to view other readable notes.'
                        : this.workspaceReadOnly ? 'No saved notes could be shown here. Retry local storage to check again.' : this.useClientSideStorage ? (authManager.isAuthenticated() ? 'No local notes yet. Write a note when you are ready.' : 'No local notes yet. Open your local profile to write a note.') : (authManager.isAuthenticated() ? 'No posts yet. Be the first to post!' : 'No posts yet. Login to create posts.')}</p>
                </div>
            `;
            return;
        }

        container.innerHTML = this.posts.map(post => {
            const group = this.groups.find(g => g.id === post.groupId);
            const localId = validGroupNumber(post.groupId);
            const localTopic = localTopics?.get(localId);
            const date = new Date(post.createdAt).toLocaleDateString('en-US', {
                month: 'long',
                day: 'numeric',
                year: 'numeric'
            });

            return `
                <div class="post-card" data-post-id="${validGroupNumber(post.id)}" data-entrance="slideUp">
                    ${this.currentGroupFilter ? '' : `
                        <p class="post-group-tag">${this.useClientSideStorage
                            ? localTopic
                                ? `Saved to <button type="button" class="local-note-topic" data-note-topic="${localId}" aria-label="Filter notes for ${groupsPlainText(localTopic)}">${groupsPlainText(localTopic)}</button>`
                                : 'Saved to an unavailable topic'
                            : `Posted in <a href="#" onclick="groupsManager.filterByGroup(${localId}); return false;">${groupsPlainText(group?.name || 'Unknown Group')}</a>`}</p>
                    `}
                    
                    <div class="post-header">
                        <div class="post-author">
                            <span class="author-avatar">👤</span>
                            <div>
                                <strong>${groupsPlainText(post.authorName)}</strong>
                                <span class="post-date">${date}</span>
                            </div>
                        </div>
                    </div>
                    
                    <div class="post-content">
                        <p>${groupsPlainText(post.content)}</p>
                    </div>
                    
                    ${this.useClientSideStorage ? '' : `
                    <div class="post-actions">
                        <button class="like-btn" onclick="groupsManager.likePost(${validGroupNumber(post.id)})">
                            ❤️ <span class="like-count">${Number(post.likes) || 0} Likes</span>
                        </button>
                        <span class="comment-count">💬 ${post.comments?.length || 0} Comments</span>
                        <span class="view-count">👁️ ${Number(post.views) || 0} Views</span>
                    </div>`}
                    
                    ${post.comments && post.comments.length > 0 ? `
                        <div class="comments-section">
                            <h4>${this.useClientSideStorage ? 'Local replies' : 'Comments'}</h4>
                            ${post.comments.map(comment => `
                                <div class="comment">
                                    <strong>${groupsPlainText(comment.authorName)}</strong>
                                    <p>${groupsPlainText(comment.content)}</p>
                                    <span class="comment-date">${new Date(comment.createdAt).toLocaleDateString()}</span>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}
                    
                    ${authManager.isAuthenticated() && this.canUpdateLocalWorkspace() ? this.useClientSideStorage ? `
                        <form class="add-comment" data-local-note-reply="${validGroupNumber(post.id)}">
                            <input type="text" name="reply" aria-label="Local reply" placeholder="Write a local reply…" id="comment-input-${validGroupNumber(post.id)}" required>
                            <button type="submit" data-ita-charge>Save reply</button>
                        </form>
                        <p role="status" id="local-reply-status-${validGroupNumber(post.id)}"></p>
                    ` : `
                        <div class="add-comment">
                            <input type="text" placeholder="Add a comment..." id="comment-input-${validGroupNumber(post.id)}">
                            <button onclick="groupsManager.handleCommentSubmit(${validGroupNumber(post.id)})">Post</button>
                        </div>
                    ` : ''}
                </div>
            `;
        }).join('');

        // Trigger entrance animations
        setTimeout(() => {
            const cards = container.querySelectorAll('[data-entrance]');
            cards.forEach((card, index) => {
                card.style.animationDelay = `${index * 0.1}s`;
            });
        }, 100);
    }

    /**
     * Handle comment form submission
     * 
     * Extracts comment text from input and calls addComment.
     * 
     * @public
     * @param {number} postId - ID of post to comment on
     * @returns {void}
     */
    handleCommentSubmit(postId) {
        const input = document.getElementById(`comment-input-${postId}`);
        if (input && input.value.trim()) {
            this.addComment(postId, input.value.trim());
            input.value = '';
        }
    }

    /**
     * Show success notification
     * 
     * @private
     * @param {string} message - Success message
     * @returns {void}
     */
    showSuccess(message) {
        this.showNotification(message, 'success');
    }

    /**
     * Show error notification
     * 
     * @private
     * @param {string} message - Error message
     * @returns {void}
     */
    showError(message) {
        this.showNotification(message, 'error');
    }

    /**
     * Show notification to user
     * 
     * Creates a temporary notification that auto-dismisses after 3 seconds.
     * 
     * @private
     * @param {string} message - Notification message
     * @param {string} [type='info'] - Notification type: 'info', 'success', 'error'
     * @returns {void}
     */
    showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.textContent = message;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 1rem 1.5rem;
            background: ${type === 'success' ? '#4CAF50' : type === 'error' ? '#f44336' : '#2196F3'};
            color: white;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
            z-index: 10000;
            animation: slideIn 0.3s ease;
        `;
        
        document.body.appendChild(notification);
        
        setTimeout(() => {
            notification.style.animation = 'slideOut 0.3s ease';
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }
}

// Initialize groups manager when DOM is ready
let groupsManager;
const bootGroupsManager = () => {
    if (groupsManager) return;
    groupsManager = new GroupsManager();
    window.groupsManager = groupsManager;
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootGroupsManager, { once: true });
else bootGroupsManager();
