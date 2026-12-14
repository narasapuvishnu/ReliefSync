# ReliefSync System Architecture

## High-Level Architecture

```mermaid
flowchart TD
    Citizen["Citizen / Victim (React PWA)"] -->|HTTPS + Cookies / Guest Token| API["Express.js REST API"]
    Volunteer["Volunteer Field App (React PWA + Dexie.js)"] -->|REST + Offline Sync Queue| API
    Admin["Incident Commander Dashboard (React + Leaflet)"] -->|REST + Live Commands| API

    Citizen <-->|Socket.IO Auth Rooms| Socket["Socket.IO Real-Time Engine"]
    Volunteer <-->|Socket.IO Auth Rooms| Socket
    Admin <-->|Socket.IO Auth Rooms| Socket

    API --> Services["Domain Services: Matching, Inventory, OTP, Sync, Status"]
    Services --> Mongo["MongoDB Atlas (2dsphere Geospatial + Transactions)"]
    Services --> Mailer["Nodemailer SMTP / Fallback"]
```

## Database Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o| VolunteerProfile : "has volunteer profile"
    User ||--o{ SOSRequest : "submits"
    User ||--o{ Notification : "receives"
    User ||--o{ SyncOperation : "queues offline sync"
    User ||--o{ ActivityLog : "performs"

    SOSRequest ||--o{ Assignment : "dispatched via"
    SOSRequest ||--o{ StatusHistory : "tracks transitions"
    SOSRequest ||--o{ DeliveryVerification : "verified by"

    VolunteerProfile ||--o{ Assignment : "assigned to"
    DistributionCenter ||--o{ InventoryItem : "stocks"
    DistributionCenter ||--o{ Assignment : "pickup depot"

    InventoryItem ||--o{ InventoryTransaction : "records movements"
    Assignment ||--|| DeliveryVerification : "secured by OTP"
```

## Volunteer Matching Algorithm (100 Points)

1. **Geospatial Pre-Filter (`$geoNear` on `2dsphere` index):**
   - Coordinates stored in GeoJSON `[longitude, latitude]` order.
   - Filters strictly for `verificationStatus: "approved"`, `availability: "available"`, `isSuspended: false`, `activeAssignmentCount < maxConcurrentAssignments`, and distance within `serviceRadiusKm`.
2. **Weighted Scoring Model:**
   - **Distance Proximity (40 pts):** Linearly scales from 40 at 0 km down to 0 at `serviceRadiusKm`.
   - **Skill Compatibility (30 pts):** Maps emergency type and required relief items to required skills (`First Aid`, `Medical Assistance`, `Food Distribution`, `Logistics`, `Transportation`, `Communication`, `General Assistance`).
   - **Current Workload (15 pts):** Rewards responders with zero active assignments.
   - **Previous Completion Reliability (10 pts):** Scaled from `reliabilityScore` (defaults to `85` for new volunteers).
   - **Transportation Suitability (5 pts):** Evaluates vehicle suitability against the disaster type (e.g., boat/van for floods, ambulance/car for medical emergencies).

## Offline Synchronization & PWA Architecture

- **Application Shell:** Pre-cached via `vite-plugin-pwa` + Workbox (`dist/sw.js`). Public OpenStreetMap tiles are explicitly configured `NetworkOnly` to avoid bulk tile caching.
- **IndexedDB Storage (Dexie.js):**
  - `cachedTasks`: Stores minimal authorized assignment details for offline field viewing.
  - `syncQueue`: Stores offline mutations (`accept_assignment`, `start_delivery`, `report_issue`, `pending_otp_confirmation`) with UUID `idempotencyKey`s.
  - `offlineMeta`: Tracks `lastSynced_<userId>` timestamp.
- **Security & Privacy:** All user-specific IndexedDB tables are cleared immediately on logout. OTP delivery verification is forbidden while offline; an offline confirmation attempt queues a `pending_otp_confirmation` reminder requiring online recipient verification.
