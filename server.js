const express = require('express');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const path = require('path');

const crypto = require('crypto');

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

app.use(session({
  store: new pgSession({ pool, createTableIfMissing: true }),
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 30 * 24 * 60 * 60 * 1000, httpOnly: true, sameSite: 'lax', secure: 'auto' }
}));

app.set('Cache-Control', 'no-cache');
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  next();
});

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username VARCHAR(50) UNIQUE NOT NULL,
      display_name VARCHAR(100) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      bio TEXT DEFAULT '',
      avatar_url TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS posts (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS likes (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      post_id INTEGER REFERENCES posts(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(user_id, post_id)
    );
    CREATE TABLE IF NOT EXISTS follows (
      id SERIAL PRIMARY KEY,
      follower_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      following_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(follower_id, following_id)
    );
  `);
}

function requireAuth(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: 'Not authenticated' });
  next();
}

app.post('/api/register', async (req, res) => {
  try {
    const { username, email, password, display_name } = req.body;
    if (!username || !email || !password) return res.status(400).json({ error: 'All fields required' });
    const hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      'INSERT INTO users (username, email, password_hash, display_name) VALUES ($1, $2, $3, $4) RETURNING id, username, display_name, email',
      [username, email, hash, display_name || username]
    );
    req.session.userId = result.rows[0].id;
    res.json({ user: result.rows[0] });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Username or email already exists' });
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const result = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
    if (!result.rows.length) return res.status(401).json({ error: 'Invalid credentials' });
    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });
    req.session.userId = user.id;
    res.json({ user: { id: user.id, username: user.username, display_name: user.display_name, email: user.email, bio: user.bio, avatar_url: user.avatar_url } });
  } catch (e) {
    res.status(500).json({ error: 'Login failed' });
  }
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/me', requireAuth, async (req, res) => {
  try {
    const result = await pool.query('SELECT id, username, display_name, email, bio, avatar_url, created_at FROM users WHERE id = $1', [req.session.userId]);
    if (!result.rows.length) return res.status(404).json({ error: 'User not found' });
    res.json({ user: result.rows[0] });
  } catch (e) {
    res.status(500).json({ error: 'Failed to get user' });
  }
});

app.post('/api/me', requireAuth, async (req, res) => {
  try {
    const { display_name, bio } = req.body;
    if (!display_name) return res.status(400).json({ error: 'Display name required' });
    const result = await pool.query(
      'UPDATE users SET display_name = $1, bio = $2 WHERE id = $3 RETURNING id, username, display_name, email, bio, avatar_url',
      [display_name, bio || '', req.session.userId]
    );
    res.json({ user: result.rows[0] });
  } catch (e) {
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

app.get('/api/feed', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT p.*, u.username, u.display_name, u.avatar_url,
        (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as like_count,
        EXISTS(SELECT 1 FROM likes WHERE post_id = p.id AND user_id = $1) as liked
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.user_id = $1 OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = $1)
      ORDER BY p.created_at DESC
      LIMIT 50
    `, [req.session.userId]);
    res.json({ posts: result.rows });
  } catch (e) {
    res.status(500).json({ error: 'Failed to load feed' });
  }
});

app.get('/api/explore', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT p.*, u.username, u.display_name, u.avatar_url,
        (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as like_count,
        EXISTS(SELECT 1 FROM likes WHERE post_id = p.id AND user_id = $1) as liked
      FROM posts p
      JOIN users u ON p.user_id = u.id
      ORDER BY p.created_at DESC
      LIMIT 50
    `, [req.session.userId]);
    res.json({ posts: result.rows });
  } catch (e) {
    res.status(500).json({ error: 'Failed to load explore' });
  }
});

app.post('/api/posts', requireAuth, async (req, res) => {
  try {
    const { content } = req.body;
    if (!content || !content.trim()) return res.status(400).json({ error: 'Content required' });
    const result = await pool.query(
      'INSERT INTO posts (user_id, content) VALUES ($1, $2) RETURNING *',
      [req.session.userId, content.trim()]
    );
    const post = result.rows[0];
    const userResult = await pool.query('SELECT username, display_name, avatar_url FROM users WHERE id = $1', [req.session.userId]);
    res.json({ post: { ...post, ...userResult.rows[0], like_count: '0', liked: false } });
  } catch (e) {
    res.status(500).json({ error: 'Failed to create post' });
  }
});

app.post('/api/posts/:id/like', requireAuth, async (req, res) => {
  try {
    const postId = req.params.id;
    const existing = await pool.query('SELECT id FROM likes WHERE user_id = $1 AND post_id = $2', [req.session.userId, postId]);
    if (existing.rows.length) {
      await pool.query('DELETE FROM likes WHERE user_id = $1 AND post_id = $2', [req.session.userId, postId]);
    } else {
      await pool.query('INSERT INTO likes (user_id, post_id) VALUES ($1, $2)', [req.session.userId, postId]);
    }
    const count = await pool.query('SELECT COUNT(*) FROM likes WHERE post_id = $1', [postId]);
    res.json({ liked: !existing.rows.length, like_count: count.rows[0].count });
  } catch (e) {
    res.status(500).json({ error: 'Failed to toggle like' });
  }
});

app.post('/api/follow/:id', requireAuth, async (req, res) => {
  try {
    const followingId = parseInt(req.params.id);
    if (followingId === req.session.userId) return res.status(400).json({ error: 'Cannot follow yourself' });
    const existing = await pool.query('SELECT id FROM follows WHERE follower_id = $1 AND following_id = $2', [req.session.userId, followingId]);
    if (existing.rows.length) {
      await pool.query('DELETE FROM follows WHERE follower_id = $1 AND following_id = $2', [req.session.userId, followingId]);
      res.json({ following: false });
    } else {
      await pool.query('INSERT INTO follows (follower_id, following_id) VALUES ($1, $2)', [req.session.userId, followingId]);
      res.json({ following: true });
    }
  } catch (e) {
    res.status(500).json({ error: 'Failed to toggle follow' });
  }
});

app.get('/api/users/:username', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT u.id, u.username, u.display_name, u.bio, u.avatar_url, u.created_at,
        (SELECT COUNT(*) FROM posts WHERE user_id = u.id) as post_count,
        (SELECT COUNT(*) FROM follows WHERE following_id = u.id) as follower_count,
        (SELECT COUNT(*) FROM follows WHERE follower_id = u.id) as following_count,
        EXISTS(SELECT 1 FROM follows WHERE follower_id = $1 AND following_id = u.id) as is_following
      FROM users u WHERE u.username = $2
    `, [req.session.userId, req.params.username]);
    if (!result.rows.length) return res.status(404).json({ error: 'User not found' });
    const posts = await pool.query(`
      SELECT p.*, u.username, u.display_name, u.avatar_url,
        (SELECT COUNT(*) FROM likes WHERE post_id = p.id) as like_count,
        EXISTS(SELECT 1 FROM likes WHERE post_id = p.id AND user_id = $1) as liked
      FROM posts p JOIN users u ON p.user_id = u.id
      WHERE p.user_id = $2 ORDER BY p.created_at DESC LIMIT 50
    `, [req.session.userId, result.rows[0].id]);
    res.json({ user: result.rows[0], posts: posts.rows });
  } catch (e) {
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

app.get('/api/search', requireAuth, async (req, res) => {
  try {
    const q = req.query.q;
    if (!q) return res.json({ users: [] });
    const result = await pool.query(
      `SELECT id, username, display_name, avatar_url FROM users WHERE username ILIKE $1 OR display_name ILIKE $1 LIMIT 20`,
      [`%${q}%`]
    );
    res.json({ users: result.rows });
  } catch (e) {
    res.status(500).json({ error: 'Search failed' });
  }
});

app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

initDB().then(() => {
  app.listen(5000, '0.0.0.0', () => {
    console.log('fllqr running on http://0.0.0.0:5000');
  });
}).catch(err => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});
