# ReliefSync Deployment Guide

## 1. Database Setup (MongoDB Atlas)
1. Create a free M0 cluster on MongoDB Atlas.
2. Create a database user with read/write access and whitelist Render outbound IPs (or `0.0.0.0/0` during hackathon testing).
3. Copy the connection string: `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/reliefsync?retryWrites=true&w=majority`.
4. Seed demo data against Atlas:
   ```bash
   MONGODB_URI="your_atlas_uri" npm run seed
   ```

## 2. Backend Deployment (Render)
1. Push this repository to GitHub.
2. In Render, choose **New Blueprint** (uses `render.yaml`) or **New Web Service** pointing to the `server` root directory.
3. Configure environment variables on Render:
   - `NODE_ENV=production`
   - `MONGODB_URI` (MongoDB Atlas connection string)
   - `JWT_SECRET` (64+ character random secret)
   - `CLIENT_URL` (your Vercel frontend origin, e.g. `https://reliefsync.vercel.app`)
   - `DEMO_MODE=true` (or `false` for non-demo deployment)
   - Optional SMTP settings (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`)
4. Render verifies health automatically via `GET /api/health`.

## 3. Frontend Deployment (Vercel)
1. Import the GitHub repository in Vercel and set **Root Directory** to `client`.
2. `client/vercel.json` automatically configures SPA rewrites (`/(.*) -> /index.html`).
3. Set Vercel environment variables:
   - `VITE_API_URL=https://<your-render-service>.onrender.com/api`
   - `VITE_SOCKET_URL=https://<your-render-service>.onrender.com`
   - `VITE_DEMO_MODE=true`
4. Deploy and update `CLIENT_URL` on Render to match your live Vercel URL so CORS and HTTP-only cookies work across origins (`SameSite=None; Secure`).

## Troubleshooting
- **Cookies not sticking across Vercel & Render:** Ensure `CLIENT_URL` on Render matches the exact `https://...` Vercel origin without a trailing slash, and `NODE_ENV=production` is set so cookies use `SameSite=None; Secure`.
- **Socket.IO fails to connect:** Verify `VITE_SOCKET_URL` uses `https://` and Render WebSockets are enabled (default on Render Web Services).
- **MongoDB transactions error locally:** Local standalone `mongod` without `--replSet` automatically falls back cleanly in `server/utils/transaction.js`; MongoDB Atlas supports full multi-document transactions natively.
