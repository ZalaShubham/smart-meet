# SmartMeet — Smart Meeting Invitation, Attendance & Verification Management System

SmartMeet is a full-stack **MERN** web application built for organizations, societies, communities, clubs, and educational institutions (50–10,000 members) to manage meeting invitations, verify attendance using rotating cryptographic QR codes and live selfies, automatically detect absent members, track repeat absentees, and dispatch automated WhatsApp and email notifications.

---

## Table of Contents

- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Database Schema Overview](#database-schema-overview)
- [Core API Endpoints](#core-api-endpoints)
- [Local Installation & Setup](#local-installation--setup)
- [Running Tests](#running-tests)
- [Deployment Guide (Vercel + Render + MongoDB Atlas)](#deployment-guide-vercel--render--mongodb-atlas)

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite, Tailwind CSS, React Router DOM, Axios, React Hook Form, Recharts, Lucide React, Socket.IO Client, `html5-qrcode`, `@simplewebauthn/browser` |
| **Backend** | Node.js, Express.js, MongoDB, Mongoose, JWT + HttpOnly Refresh Rotation, `bcrypt`, Socket.IO, `qrcode`, `exceljs`, `pdfkit`, `nodemailer`, `multer`, `zod`, `helmet`, `express-rate-limit`, `@simplewebauthn/server` |
| **Face & Liveness** | `@vladmandic/human` (WASM/CPU backend on Node 22 + WebGL in browser), `@mediapipe/tasks-vision`, `jpeg-js`, `pngjs`, AES-256-GCM encrypted embeddings |
| **Testing** | Jest, Supertest, `mongodb-memory-server` |

---

## Project Structure

```text
smart-meet/
├── vercel.json                     # Monorepo Vercel build & SPA rewrite config
├── README.md
├── backend/
│   ├── .env.example
│   ├── jest.config.js
│   ├── package.json
│   ├── src/
│   │   ├── app.js                  # Express app, security middleware & API routes
│   │   ├── server.js               # HTTP server + Socket.IO initialization
│   │   ├── config/                 # env.js, db.js, roles.js
│   │   ├── controllers/            # MVC controllers (auth, users, orgs, members, meetings, attendance, analytics, notifications, reports, audit, passkeys)
│   │   ├── middleware/             # authMiddleware, errorMiddleware, rateLimitMiddleware, sanitizeMiddleware, uploadMiddleware, validateMiddleware
│   │   ├── models/                 # 13 Mongoose schemas
│   │   ├── routes/                 # Express v1 routers
│   │   ├── services/               # tokenService, auditService, emailService, memberImportExportService, selfieStorageService, notificationService, attendanceSummaryService, reportService
│   │   ├── sockets/                # socketServer.js (Socket.IO live rooms)
│   │   ├── utils/                  # AppError, asyncHandler, apiResponse, crypto, seedAdmin
│   │   └── validators/             # Zod schemas
│   └── tests/                      # Jest + Supertest integration suites
└── frontend/
    ├── .env.example
    ├── vercel.json                 # Frontend SPA rewrite config
    ├── package.json
    └── src/
        ├── components/ui/          # Reusable UI primitives (Button, Input, Badge, Modal, ConfirmModal, Skeleton, EmptyState)
        ├── context/                # AuthContext, ThemeContext, ToastContext
        ├── hooks/                  # useDebounce
        ├── layouts/                # AuthLayout, DashboardLayout
        ├── pages/                  # auth/, checkin/, dashboard/, admin/, member/, shared/
        ├── routes/                 # AppRoutes, ProtectedRoute
        ├── services/               # Axios client + domain API services
        └── utils/                  # Role helpers & date formatting
```

---

## Database Schema Overview

- **`User`**: Authentication identity, `bcrypt` password hash, role (`super_admin | meeting_admin | member`), custom permissions, failed login lockout state, and hashed refresh token sessions.
- **`Organization`**: Organization/society/club metadata with unique uppercase `code`.
- **`Member`**: Directory profile with compound unique indexes on `{ organizationId, memberId }` and `{ organizationId, mobile }`, plus WhatsApp/Email opt-out flags.
- **`GuestAttendee`**: Temporary guest records stored separately from invited members.
- **`Meeting`**: Schedule, venue, grace period, QR validity, status (`draft | scheduled | active | completed | cancelled`), and customizable invitation template.
- **`Invitation`**: Unique `{ meetingId, memberId }` invitation & RSVP/excuse state.
- **`QRToken`**: SHA-256 hashed dynamic QR tokens with expiration, revocation, and one-time replay tracking.
- **`Attendance`**: Unique `{ meetingId, memberId }` check-in record, selfie storage key, consent flag, optional GPS risk signal, review status, and audited manual override fields.
- **`Notification`**: WhatsApp/Email delivery log with deduplication key, retry counter, and provider message ID.
- **`ConsentRecord`**: Timestamped consent log for selfie verification, GPS signals, and notifications.
- **`MemberAttendanceSummary`**: Precomputed attendance percentage, category (`Excellent`, `Good`, `Average`, `Needs Improvement`), consecutive absences, and Repeat Absentee follow-ups.
- **`PasskeyCredential`**: WebAuthn public-key credentials (zero raw biometric data stored).
- **`AuditLog`**: Immutable administrative and security event trail.

---

## Core API Endpoints (`/api/v1`)

| Module | Key Endpoints | Access |
| :--- | :--- | :--- |
| **Health** | `GET /health` | Public |
| **Auth** | `GET /auth/bootstrap-status`, `POST /auth/bootstrap`, `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET/PATCH /auth/me`, `PATCH /auth/change-password`, `POST /auth/logout-all` | Public / Authenticated |
| **Users & Roles** | `GET /users/summary`, `GET /users/roles-permissions`, `GET/POST /users`, `PATCH /users/:id/role`, `PATCH /users/:id/status` | Super / Meeting Admin |
| **Organizations** | `GET /organizations`, `POST /organizations`, `PATCH /organizations/:id` | Super / Meeting Admin |
| **Members & Guests** | `GET/POST /members`, `PATCH /members/:id`, `PATCH /members/bulk-status`, `GET /members/import-template`, `POST /members/import`, `GET /members/export`, `GET/POST /members/guests` | Super / Meeting Admin |
| **Meetings & Invitations** | `GET/POST /meetings`, `GET/PATCH/DELETE /meetings/:id`, `POST /meetings/:id/duplicate`, `POST /meetings/:id/invitations`, `POST /meetings/:id/send-invitations`, `PATCH /meetings/invitations/:invitationId`, `GET /meetings/my/invitations` | Admin / Member |
| **QR & Attendance** | `POST /attendance/meeting/:meetingId/qr/start`, `POST /attendance/meeting/:meetingId/qr/stop`, `GET /attendance/qr/verify`, `POST /attendance/check-in`, `GET /attendance/meeting/:meetingId`, `PATCH /attendance/:id/review`, `POST /attendance/manual`, `GET /attendance/selfie/:key` | Public Check-in / Admin |
| **Analytics & Absenteeism** | `POST /analytics/meetings/:meetingId/detect-absent`, `GET /analytics/absent`, `GET /analytics/present`, `GET /analytics/summaries`, `POST /analytics/repeat-absentees/:memberId/follow-up`, `GET /analytics/dashboard`, `GET /analytics/my-history` | Admin / Member |
| **Notifications** | `GET /notifications/config-status`, `GET /notifications`, `POST /notifications/send`, `POST /notifications/meetings/:meetingId/absent`, `POST /notifications/:id/retry`, `GET/POST /notifications/webhooks/whatsapp` | Admin / Webhook |
| **Reports & Audit** | `GET /reports/export?type=...&format=xlsx\|pdf\|csv`, `GET /audit-logs` | Admin |
| **Face & Liveness** | `GET /face/status`, `POST /face/enroll`, `POST /face/challenge`, `POST /face/liveness`, `POST /face/verify`, `DELETE /face/profile`, `GET /face/history`, `PATCH /face/history/:id/review` | Member / Admin |
| **Passkeys** | `GET /passkeys`, `POST /passkeys/register/options`, `POST /passkeys/register/verify`, `POST /passkeys/auth/options`, `POST /passkeys/auth/verify` | Authenticated |

---

## Local Installation & Setup

### 1. Configure Environment Variables
```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```
Update `backend\.env` with:
- `MONGO_URI` (local MongoDB or MongoDB Atlas URI)
- Strong random secrets for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `SELFIE_SIGNING_SECRET`
- Optional SMTP (`SMTP_*`) and Meta WhatsApp Business Cloud API (`WHATSAPP_*`) credentials

### 2. Install Dependencies
```powershell
cd backend; npm install
cd ..\frontend; npm install
```

### 3. Seed Super Admin (Optional)
```powershell
cd backend
npm run seed:admin
```
*(Alternatively, open `http://localhost:5173/login` on an empty database to use the one-time **Create Super Admin** setup screen.)*

### 4. Start Development Servers
```powershell
# Terminal 1 — Backend API (http://localhost:5000)
cd backend
npm run dev

# Terminal 2 — Frontend Vite App (http://localhost:5173)
cd frontend
npm run dev
```

---

## Running Tests

```powershell
cd backend
npm test
```

Runs Jest + Supertest against an in-memory MongoDB instance (`mongodb-memory-server`) covering authentication, RBAC, organizations, Excel/CSV import-export, dynamic QR rotation/replay prevention, selfie check-in, idempotent absent detection, report exports, and audit logs.

---

## Deployment Guide (Vercel + Render + MongoDB Atlas)

### 1. Database (MongoDB Atlas)
1. Create a free M0 or production cluster on MongoDB Atlas.
2. Add your backend host IP (or `0.0.0.0/0` with strong credentials) in Network Access.
3. Copy the SRV connection string into `MONGO_URI`.

### 2. Backend (Render / Node.js Hosting)
- **Root Directory**: `backend`
- **Build Command**: `npm install`
- **Start Command**: `npm start`
- **Required Environment Variables**:
  - `NODE_ENV=production`
  - `MONGO_URI=<your-atlas-uri>`
  - `CLIENT_URL=https://<your-vercel-domain>.vercel.app`
  - `JWT_ACCESS_SECRET=<64-char-hex>`
  - `JWT_REFRESH_SECRET=<64-char-hex>`
  - `SELFIE_SIGNING_SECRET=<64-char-hex>`
  - `COOKIE_SECURE=true`
  - `COOKIE_SAME_SITE=none` *(required when frontend and backend are on different domains)*
  - `WEBAUTHN_RP_ID=<your-vercel-domain>.vercel.app`
  - `WEBAUTHN_ORIGIN=https://<your-vercel-domain>.vercel.app`
  - Optional: `SMTP_*` and `WHATSAPP_*` credentials

### 3. Frontend (Vercel)
- Connect your GitHub repository to Vercel (the included root `vercel.json` handles building `frontend/` automatically).
- Add Environment Variable in Vercel:
  - `VITE_API_BASE_URL=https://<your-backend-service>.onrender.com/api/v1`
- Deploy!
