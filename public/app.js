const app = document.getElementById('app');
let currentUser = null;
let currentView = 'feed';

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...opts.headers },
    ...opts,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function timeAgo(date) {
  const seconds = Math.floor((Date.now() - new Date(date)) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

function getInitial(name) {
  return (name || '?')[0].toUpperCase();
}

function renderPost(post) {
  const liked = post.liked === true || post.liked === 't';
  return `
    <div class="post-card" data-post-id="${post.id}">
      <div class="post-header">
        <div class="post-avatar">${getInitial(post.display_name)}</div>
        <div class="post-meta">
          <div class="name"><a href="#" onclick="viewProfile('${post.username}'); return false;">${post.display_name}</a></div>
          <div class="username">@${post.username} · ${timeAgo(post.created_at)}</div>
        </div>
      </div>
      <div class="post-content">${escapeHtml(post.content)}</div>
      <div class="post-actions">
        <button class="post-action ${liked ? 'liked' : ''}" onclick="toggleLike(${post.id}, this)">
          ${liked ? '&#9829;' : '&#9825;'} <span>${post.like_count}</span>
        </button>
      </div>
    </div>
  `;
}

function escapeHtml(text) {
  const d = document.createElement('div');
  d.textContent = text;
  return d.innerHTML;
}

function renderAuth(mode = 'login') {
  app.innerHTML = `
    <div class="auth-page">
      <div class="auth-card">
        <div class="logo">fllqr</div>
        <h1>${mode === 'login' ? 'Welcome back' : 'Join fllqr'}</h1>
        <p class="subtitle">${mode === 'login' ? 'Sign in to your account' : 'Create your account'}</p>
        <form id="auth-form">
          ${mode === 'register' ? `
            <div class="form-group">
              <label>Display Name</label>
              <input type="text" name="display_name" placeholder="Your name" required>
            </div>
            <div class="form-group">
              <label>Email</label>
              <input type="email" name="email" placeholder="you@example.com" required>
            </div>
          ` : ''}
          <div class="form-group">
            <label>Username</label>
            <input type="text" name="username" placeholder="username" required>
          </div>
          <div class="form-group">
            <label>Password</label>
            <input type="password" name="password" placeholder="password" required>
          </div>
          <div id="auth-error" class="error-msg" style="display:none;"></div>
          <button type="submit" class="btn btn-primary" style="margin-top:16px;">
            ${mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
        <div class="switch-link">
          ${mode === 'login'
            ? `Don't have an account? <a href="#" onclick="renderAuth('register'); return false;">Sign up</a>`
            : `Already have an account? <a href="#" onclick="renderAuth('login'); return false;">Sign in</a>`
          }
        </div>
      </div>
    </div>
  `;

  document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const body = Object.fromEntries(form);
    const errEl = document.getElementById('auth-error');
    try {
      const endpoint = mode === 'login' ? '/api/login' : '/api/register';
      const data = await api(endpoint, { method: 'POST', body: JSON.stringify(body) });
      currentUser = data.user;
      renderApp();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    }
  });
}

function renderApp() {
  app.innerHTML = `
    <div class="app-header">
      <div class="header-inner">
        <div class="logo">fllqr</div>
        <div class="header-actions">
          <button onclick="viewProfile('${currentUser.username}')">@${currentUser.username}</button>
          <button onclick="switchView('edit-profile')">Edit Profile</button>
          <button onclick="logout()">Logout</button>
        </div>
      </div>
      <div class="nav-tabs">
        <button class="nav-tab ${currentView === 'feed' ? 'active' : ''}" onclick="switchView('feed')">Feed</button>
        <button class="nav-tab ${currentView === 'explore' ? 'active' : ''}" onclick="switchView('explore')">Explore</button>
        <button class="nav-tab ${currentView === 'search' ? 'active' : ''}" onclick="switchView('search')">Search</button>
      </div>
    </div>
    <div class="container" id="content"></div>
  `;
  loadView();
}

function switchView(view) {
  currentView = view;
  renderApp();
}

async function loadView() {
  const content = document.getElementById('content');
  if (currentView === 'feed') {
    content.innerHTML = `
      <div class="compose-box">
        <textarea id="compose-input" placeholder="What's on your mind?" rows="3"></textarea>
        <div class="compose-actions">
          <button class="btn btn-primary btn-sm" onclick="createPost()">Post</button>
        </div>
      </div>
      <div id="posts-list"><div class="loading">Loading...</div></div>
    `;
    try {
      const data = await api('/api/feed');
      const list = document.getElementById('posts-list');
      if (!data.posts.length) {
        list.innerHTML = '<div class="empty-state"><h3>Your feed is empty</h3><p>Follow people or create your first post!</p></div>';
      } else {
        list.innerHTML = data.posts.map(renderPost).join('');
      }
    } catch (e) {
      document.getElementById('posts-list').innerHTML = '<div class="empty-state"><p>Failed to load feed</p></div>';
    }
  } else if (currentView === 'explore') {
    content.innerHTML = '<div id="posts-list"><div class="loading">Loading...</div></div>';
    try {
      const data = await api('/api/explore');
      const list = document.getElementById('posts-list');
      if (!data.posts.length) {
        list.innerHTML = '<div class="empty-state"><h3>No posts yet</h3><p>Be the first to post something!</p></div>';
      } else {
        list.innerHTML = data.posts.map(renderPost).join('');
      }
    } catch (e) {
      document.getElementById('posts-list').innerHTML = '<div class="empty-state"><p>Failed to load posts</p></div>';
    }
  } else if (currentView === 'search') {
    content.innerHTML = `
      <div class="search-box">
        <input type="text" id="search-input" placeholder="Search users..." oninput="searchUsers()">
      </div>
      <div class="container" id="search-results"></div>
    `;
  } else if (currentView === 'edit-profile') {
    content.innerHTML = `
      <div class="auth-card" style="margin: 20px auto; max-width: 500px;">
        <h1>Edit Profile</h1>
        <form id="edit-profile-form">
          <div class="form-group">
            <label>Display Name</label>
            <input type="text" name="display_name" value="${escapeHtml(currentUser.display_name)}" required>
          </div>
          <div class="form-group">
            <label>Bio</label>
            <textarea name="bio" class="compose-box" style="width:100%; min-height:100px; padding:12px; margin:0; border:1px solid var(--border); border-radius:10px; background:var(--bg); color:var(--text); font-family:inherit;">${escapeHtml(currentUser.bio || '')}</textarea>
          </div>
          <div id="edit-error" class="error-msg" style="display:none;"></div>
          <div id="edit-success" style="display:none; color:var(--success); text-align:center; margin-top:8px;">Profile updated!</div>
          <button type="submit" class="btn btn-primary" style="margin-top:16px;">Save Changes</button>
        </form>
      </div>
    `;
    document.getElementById('edit-profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = new FormData(e.target);
      const body = Object.fromEntries(form);
      const errEl = document.getElementById('edit-error');
      const successEl = document.getElementById('edit-success');
      try {
        const data = await api('/api/me', { method: 'POST', body: JSON.stringify(body) });
        currentUser = data.user;
        errEl.style.display = 'none';
        successEl.style.display = 'block';
        setTimeout(() => { successEl.style.display = 'none'; }, 3000);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = 'block';
        successEl.style.display = 'none';
      }
    });
  }
}

async function createPost() {
  const input = document.getElementById('compose-input');
  const content = input.value.trim();
  if (!content) return;
  try {
    const data = await api('/api/posts', { method: 'POST', body: JSON.stringify({ content }) });
    input.value = '';
    const list = document.getElementById('posts-list');
    const empty = list.querySelector('.empty-state');
    if (empty) list.innerHTML = '';
    list.insertAdjacentHTML('afterbegin', renderPost(data.post));
  } catch (e) {
    alert(e.message);
  }
}

async function toggleLike(postId, btn) {
  try {
    const data = await api(`/api/posts/${postId}/like`, { method: 'POST' });
    btn.classList.toggle('liked', data.liked);
    btn.innerHTML = `${data.liked ? '&#9829;' : '&#9825;'} <span>${data.like_count}</span>`;
  } catch (e) { /* ignore */ }
}

let searchTimeout;
async function searchUsers() {
  clearTimeout(searchTimeout);
  const q = document.getElementById('search-input').value.trim();
  const results = document.getElementById('search-results');
  if (!q) { results.innerHTML = ''; return; }
  searchTimeout = setTimeout(async () => {
    try {
      const data = await api(`/api/search?q=${encodeURIComponent(q)}`);
      if (!data.users.length) {
        results.innerHTML = '<div class="empty-state"><p>No users found</p></div>';
      } else {
        results.innerHTML = data.users.map(u => `
          <div class="search-result" onclick="viewProfile('${u.username}')">
            <div class="avatar">${getInitial(u.display_name)}</div>
            <div>
              <div style="font-weight:600;">${escapeHtml(u.display_name)}</div>
              <div style="color:var(--text-muted);font-size:13px;">@${u.username}</div>
            </div>
          </div>
        `).join('');
      }
    } catch (e) { results.innerHTML = ''; }
  }, 300);
}

async function viewProfile(username) {
  currentView = 'profile';
  const content = document.getElementById('content');
  if (!content) { renderApp(); return; }
  content.innerHTML = '<div class="loading">Loading...</div>';
  try {
    const data = await api(`/api/users/${username}`);
    const u = data.user;
    const isMe = u.id === currentUser.id;
    const following = u.is_following === true || u.is_following === 't';
    content.innerHTML = `
      <div style="padding:8px 0;">
        <button class="btn btn-outline btn-sm" onclick="switchView('feed')" style="margin-bottom:12px;">&larr; Back</button>
      </div>
      <div class="profile-header">
        <div class="profile-avatar">${getInitial(u.display_name)}</div>
        <h2>${escapeHtml(u.display_name)}</h2>
        <div class="username">@${u.username}</div>
        ${u.bio ? `<p style="margin:8px 0;color:var(--text-muted);">${escapeHtml(u.bio)}</p>` : ''}
        <div class="profile-stats">
          <div class="profile-stat"><div class="count">${u.post_count}</div><div class="label">Posts</div></div>
          <div class="profile-stat"><div class="count">${u.follower_count}</div><div class="label">Followers</div></div>
          <div class="profile-stat"><div class="count">${u.following_count}</div><div class="label">Following</div></div>
        </div>
        ${!isMe ? `<button class="btn ${following ? 'btn-outline' : 'btn-primary'} btn-sm" onclick="toggleFollow(${u.id}, '${u.username}')">
          ${following ? 'Unfollow' : 'Follow'}
        </button>` : ''}
      </div>
      <div id="profile-posts">
        ${data.posts.length ? data.posts.map(renderPost).join('') : '<div class="empty-state"><p>No posts yet</p></div>'}
      </div>
    `;
  } catch (e) {
    content.innerHTML = '<div class="empty-state"><p>User not found</p></div>';
  }
}

async function toggleFollow(userId, username) {
  try {
    await api(`/api/follow/${userId}`, { method: 'POST' });
    viewProfile(username);
  } catch (e) { /* ignore */ }
}

async function logout() {
  await api('/api/logout', { method: 'POST' });
  currentUser = null;
  renderAuth();
}

async function init() {
  try {
    const data = await api('/api/me');
    currentUser = data.user;
    renderApp();
  } catch (e) {
    renderAuth();
  }
}

init();
