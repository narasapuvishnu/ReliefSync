# ReliefSync REST API Documentation

Base URL: `/api` (local default: `http://localhost:5000/api`)

## Authentication
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | Public | Register Citizen or Volunteer (admin registration blocked with `403`). |
| `POST` | `/auth/login` | Public | Authenticate and set HTTP-only JWT cookie. |
| `POST` | `/auth/logout` | Public | Clear session cookie. |
| `GET` | `/auth/me` | Authenticated | Return current user and volunteer profile. |
| `PATCH` | `/auth/profile` | Authenticated | Update user or volunteer profile details. |
| `POST` | `/auth/forgot-password` | Public | Generate hashed reset token and send email. |
| `POST` | `/auth/reset-password` | Public | Reset password with valid token. |
| `POST` | `/auth/verify-email` | Public | Verify email token. |

## SOS Requests
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/sos` | Public / Citizen | Submit SOS (supports JSON or `multipart/form-data` image); guest requests are rate-limited and return a private `trackingToken`. |
| `GET` | `/sos` | Admin | List all SOS requests with filters (`status`, `urgency`, `emergencyType`, `search`). |
| `GET` | `/sos/my-requests` | Citizen / Admin | List requests submitted by the logged-in user. |
| `GET` | `/sos/:id` | Authorized / Token | View SOS details and status timeline (requires owner, assigned volunteer, admin, or valid `trackingToken`). |
| `PATCH` | `/sos/:id/status` | Admin | Transition SOS status with state-machine validation. |
| `PATCH` | `/sos/:id/cancel` | Owner / Token / Admin | Cancel SOS and atomically release reserved inventory. |

## Volunteers
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/volunteers` | Admin | List volunteer profiles with filters. |
| `GET` | `/volunteers/nearby` | Admin | Query nearby verified available volunteers via `$geoNear`. |
| `GET` | `/volunteers/recommend/:requestId` | Admin | Compute top-5 matching volunteers (100-point score). |
| `PATCH` | `/volunteers/availability` | Volunteer | Toggle `available` / `offline` (requires admin approval). |
| `PATCH` | `/volunteers/location` | Volunteer | Consent-based GeoJSON `[lng, lat]` update. |
| `PATCH` | `/volunteers/:id/verify` | Admin | Approve, reject, or suspend a volunteer. |

## Assignments & Dispatch
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/assignments` | Admin | Atomically assign volunteer, reserve inventory, and update SOS status. |
| `GET` | `/assignments/my-tasks` | Volunteer | Fetch active, pending, and completed assignments. |
| `PATCH` | `/assignments/:id/accept` | Volunteer | Accept assignment invitation. |
| `PATCH` | `/assignments/:id/decline` | Volunteer | Decline with reason, release inventory, mark SOS `Reassignment Required`. |
| `PATCH` | `/assignments/:id/start` | Volunteer | Transition delivery to `En Route`. |
| `PATCH` | `/assignments/:id/report-issue` | Volunteer / Admin | Flag `Delivery Issue`. |
| `PATCH` | `/assignments/:id/reassign` | Admin | Release active assignment and reserved stock for reassignment. |

## Delivery OTP Verification
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/delivery/:id/generate-otp` | Volunteer | Generate 6-digit OTP digest (5m expiry) and notify recipient privately. |
| `POST` | `/delivery/:id/resend-otp` | Volunteer | Resend OTP after 60s cooldown. |
| `GET` | `/delivery/:id/recipient-otp` | Recipient / Token | Display active OTP on recipient tracking page (`403` for volunteers). |
| `POST` | `/delivery/:id/verify-otp` | Volunteer | Validate OTP (max 3 attempts), mark Delivered, deduct reserved stock, free volunteer. |
| `POST` | `/delivery/:id/commander-exception` | Admin | Audited commander-assisted delivery completion when recipient lacks OTP access. |

## Inventory, Analytics, Notifications & Offline Sync
- `GET/POST/PATCH/DELETE /api/inventory`, `GET /api/inventory/low-stock`, `GET /api/inventory/transactions`, `GET/POST /api/inventory/centers`
- `GET /api/analytics/dashboard`, `/requests`, `/deliveries`, `/volunteers`, `/export-csv`, `/activity-logs`
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`
- `POST /api/sync`, `GET /api/sync/status`
- `GET /api/public/stats`, `GET /api/health`
