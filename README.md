# ReliefSync – Real-Time Crisis Aid & Volunteer Logistics Dispatcher

> **Hackathon Demonstration Notice:** ReliefSync is a hackathon demonstration application built to showcase real-time disaster coordination and is **not an official emergency service**. For real emergencies, contact your local emergency hotline immediately.

## Overview

**ReliefSync** is a full-stack Progressive Web Application (PWA) designed to connect disaster-affected citizens, verified field volunteers, relief depots, and incident commanders on a unified real-time logistics platform.

## Problem Statement

During floods, cyclones, earthquakes, and local emergencies, response efforts suffer from fragmented communication, unverified volunteers, manual spreadsheet tracking of relief supplies, lack of delivery accountability, and dropped mobile connectivity in the field.

## Proposed Solution

ReliefSync provides:
- **Zero-Friction SOS Intake:** Quick citizen/guest SOS submission with Browser Geolocation, draggable OpenStreetMap pin, duplicate warning checks, and private token-protected tracking.
- **Incident Command Center:** Live geospatial command map with marker clustering, priority queues, 100-point intelligent volunteer matching, and Recharts analytics.
- **Atomic Inventory Control:** Depot stock reservation on dispatch, atomic deduction upon verified delivery, automatic release on cancellation/reassignment, and low-stock alerts.
- **OTP-Verified Delivery:** Cryptographically hashed 6-digit recipient OTPs (5-minute expiry, 3-attempt limit, 60-second resend cooldown) plus an audited commander exception flow.
- **Offline PWA Field Resilience:** Application shell caching via `vite-plugin-pwa` and IndexedDB task caching + idempotent sync queue via Dexie.js.

## Key Features

- Role-based access control (**Citizen**, **Volunteer**, **Administrator / Incident Commander**; admin self-registration is blocked)
- Secure HTTP-only cookie JWT authentication, bcrypt password hashing, Helmet headers, CORS, rate limiting, and CSRF origin checks
- Real-time updates & notifications via authenticated Socket.IO rooms
- Google Maps directions integration without paid API keys
- CSV report exports and full activity audit logs

## Technology Stack

- **Frontend:** React 18, Vite, Tailwind CSS, React Router DOM, Axios, Socket.IO Client, React Leaflet, OpenStreetMap, Leaflet MarkerCluster, Recharts, Lucide React, React Hot Toast, Dexie.js, Vite PWA Plugin
- **Backend:** Node.js, Express.js, MongoDB & Mongoose, Socket.IO, JWT, bcryptjs, Nodemailer, Express Validator, Helmet, Express Rate Limit, Multer
- **Testing:** Vitest, Supertest, MongoMemoryReplSet, React Testing Library

## System Architecture

```mermaid
flowchart TD
    Citizen["Citizen PWA"] -->|REST + Tracking Token| API["Express.js API"]
    Volunteer["Volunteer Field PWA + Dexie.js"] -->|REST + Idempotent Sync| API
    Admin["Incident Command Dashboard"] -->|REST + Dispatch| API
    Citizen <-->|Socket.IO| RT["Socket.IO Server"]
    Volunteer <-->|Socket.IO| RT
    Admin <-->|Socket.IO| RT
    API --> Core["Matching, Inventory, OTP, Status & Sync Services"]
    Core --> DB["MongoDB (2dsphere + Transactions)"]
```

## Database Relationship Diagram

```mermaid
erDiagram
    User ||--o| VolunteerProfile : has
    User ||--o{ SOSRequest : submits
    User ||--o{ Notification : receives
    User ||--o{ SyncOperation : queues
    User ||--o{ ActivityLog : logs
    SOSRequest ||--o{ Assignment : dispatches
    SOSRequest ||--o{ StatusHistory : records
    VolunteerProfile ||--o{ Assignment : fulfills
    DistributionCenter ||--o{ InventoryItem : stores
    InventoryItem ||--o{ InventoryTransaction : tracks
    Assignment ||--|| DeliveryVerification : verifies
```

## Application Workflow

1. **Citizen raises SOS** (authenticated or quick guest flow with private `trackingToken`)
2. **Command Center receives real-time Socket.IO alert** and plots incident on the **Live Command Map**
3. **Matching engine** uses MongoDB `$geoNear` (`2dsphere` index) to score top-5 nearby verified, available volunteers
4. **Commander reserves relief inventory** at a distribution center and **dispatches a volunteer**
5. **Volunteer accepts & starts delivery** (cached offline in IndexedDB if connectivity drops)
6. **Recipient shares 6-digit OTP** from their private tracking page or email
7. **Volunteer verifies OTP** -> status updates to `Delivered`, reserved stock deducts atomically, volunteer availability restores, and analytics update live

## Volunteer Matching Algorithm

Candidates are filtered by `verificationStatus: "approved"`, `availability: "available"`, `isSuspended: false`, active workload capacity, and service radius via MongoDB `$geoNear`, then ranked out of **100 points**:
- **Distance Proximity:** 40 points
- **Skill Compatibility:** 30 points
- **Current Workload:** 15 points
- **Previous Completion Reliability:** 10 points (default 85% for new volunteers)
- **Transportation Suitability:** 5 points

Commanders can also override recommendations with a mandatory recorded audit reason.

## Offline Synchronization

- Volunteer tasks are cached in IndexedDB (`ReliefSyncOfflineDB.cachedTasks`) whenever synced online.
- Offline actions (`accept_assignment`, `start_delivery`, `report_issue`) are stored in `syncQueue` with unique `idempotencyKey` values and flushed automatically when `navigator.onLine` returns via `POST /api/sync`.
- Server deduplicates repeated `idempotencyKey`s via the `SyncOperation` collection.
- Delivery OTP verification cannot be finalized offline; offline completion attempts queue a `pending_otp_confirmation` reminder requiring online server verification.
- Sensitive user-specific cached records are cleared on logout, and public OpenStreetMap tiles are not bulk-cached.

## Local Installation & Setup

### Prerequisites
- Node.js >= 18
- MongoDB (local `mongod` or MongoDB Atlas URI)

### 1. Install All Dependencies
```bash
npm run install:all
```

### 2. Configure Environment Variables
Copy the example files and set your own secrets/passwords:
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```
Edit `server/.env` to set `MONGODB_URI`, `JWT_SECRET`, and local demo seed passwords (`SEED_ADMIN_PASSWORD`, `SEED_VOLUNTEER_PASSWORD`, `SEED_CITIZEN_PASSWORD`).

### 3. Seed Tirupati Demo Data
```bash
npm run seed
```
Seeds 1 administrator, 15 verified volunteers, 5 pending volunteers, 20 citizens, 30 SOS requests, 5 distribution centers, 10+ inventory items, ongoing & completed deliveries, notifications, and activity logs around **Tirupati, Andhra Pradesh, India**.

### 4. Run Locally
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000/api`
- Health Check: `http://localhost:5000/api/health`

### Root Scripts
- `npm run install:all` — install root, server, and client dependencies
- `npm run dev` — run backend and frontend concurrently
- `npm run seed` — populate Tirupati demonstration dataset
- `npm run build` — build production React PWA bundle
- `npm run test` — run backend & frontend Vitest suites
- `npm start` — start production Node server

## Documentation & Deployment

- [System Architecture](docs/architecture.md)
- [REST API Documentation](docs/api-documentation.md)
- [Deployment Guide (Vercel, Render, MongoDB Atlas)](docs/deployment.md)

## Known Limitations & Future Enhancements

- **Email Delivery:** Without SMTP credentials configured, Nodemailer uses `jsonTransport` fallback (recipients can still view OTP directly on their private tracking page).
- **Tile Caching:** Dynamic map tiles are network-only per OpenStreetMap tile usage policy; offline fallback switches to text address & coordinates.
- **Future Enhancements:** Multi-agency federation, SMS gateway integration (Twilio/MSG91), and automated drone/ambulance telemetry ingestion.
