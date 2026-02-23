# fllqr - Social Media App

## Overview
A social media application where users can register, create posts, follow other users, like posts, and browse a feed. Built with Node.js/Express and PostgreSQL.

## Project Architecture
- **Backend**: Node.js + Express (server.js) serving both API and static frontend
- **Frontend**: Vanilla HTML/CSS/JS SPA in `public/`
- **Database**: PostgreSQL (Replit built-in)
- **Auth**: Session-based with bcrypt password hashing, sessions stored in PostgreSQL

## Key Files
- `server.js` - Express server with all API routes and DB initialization
- `public/index.html` - SPA entry point
- `public/app.js` - Frontend application logic (client-side routing, API calls)
- `public/styles.css` - Dark theme styling

## API Routes
- `POST /api/register` - Create account
- `POST /api/login` - Sign in
- `POST /api/logout` - Sign out
- `GET /api/me` - Current user info
- `GET /api/feed` - Posts from followed users
- `GET /api/explore` - All posts
- `POST /api/posts` - Create post
- `POST /api/posts/:id/like` - Toggle like
- `POST /api/follow/:id` - Toggle follow
- `GET /api/users/:username` - User profile
- `GET /api/search?q=` - Search users

## Database Tables
- `users` - User accounts
- `posts` - User posts
- `likes` - Post likes
- `follows` - User follow relationships

## Running
- Server runs on port 5000 (0.0.0.0)
- `node server.js` starts the application
