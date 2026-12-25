# College ERP (ERP-Cell) — Complete Project Documentation

A full-stack MERN (MongoDB, Express, React, Node.js) College ERP platform supporting **Admin**, **Teacher**, and **Student** portals with role-based access control (RBAC), fee & revenue management, attendance tracking, exam marks, multi-admin management, and production security hardening.

---

## 1. Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 7, React Router DOM 7, Axios, Recharts 3, Lucide React, React Hot Toast, React Spinners |
| **Backend** | Node.js, Express 4, Mongoose 8, JSON Web Token (`jsonwebtoken`), `bcryptjs`, `multer`, `resend` |
| **Security** | `helmet`, `cookie-parser`, `express-rate-limit`, `hpp`, signed double-submit CSRF, RFC 6238 TOTP MFA, AES-256-GCM secret encryption |
| **Database** | MongoDB (Atlas / MongoDB Server) |
| **Hosting** | Frontend: Vercel (`https://erp-cell.ionode.cloud`) · Backend: Ubuntu / Nginx / PM2 (`https://erp-cell.api.ionode.cloud`) |

---

## 2. Project Structure

```text
college-erp/
├── .gitignore
├── README.md
├── DOCUMENTATION.md
├── backend/
│   ├── .env.example
│   ├── .gitignore
│   ├── package.json
│   ├── server.js                 # Express app factory, security middleware, routes, error handler, timeouts
│   ├── seed.js                   # Development seed script (env-configured passwords, prod-guarded)
│   ├── cleanup.js                # Development cleanup script (prod-guarded)
│   ├── config/
│   │   └── db.js                 # MongoDB connection with strictQuery & pool/timeout options
│   ├── middleware/
│   │   ├── authMiddleware.js     # JWT cookie/Bearer verification, tokenVersion & active session checks
│   │   ├── roleMiddleware.js     # RBAC guard (allowRoles)
│   │   └── securityMiddleware.js # CSRF, input sanitization, rate limiters, cookie options, method filter
│   ├── models/
│   │   ├── User.js               # Auth accounts, bcrypt(12), lockout, tokenVersion, MFA fields
│   │   ├── RefreshToken.js       # Hashed refresh tokens, token family rotation & reuse detection (TTL)
│   │   ├── Student.js            # Student academic, parent/guardian, medical, bank, hostel & doc records
│   │   ├── Teacher.js            # Teacher profile, branch, subjects, bank & doc records
│   │   ├── Branch.js             # Academic branches, fee structure, seat capacity & subjects
│   │   ├── Fee.js                # Student fee totals, payment history & branch charges
│   │   ├── Attendance.js         # Session attendance per student/subject/date
│   │   ├── Mark.js               # Exam & assignment marks
│   │   └── Alert.js              # Expiring student payment alerts (MongoDB TTL index)
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── adminController.js
│   │   ├── studentController.js
│   │   ├── teacherController.js
│   │   ├── branchController.js
│   │   ├── feeController.js
│   │   ├── attendanceController.js
│   │   ├── markController.js
│   │   └── uploadController.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── adminRoutes.js
│   │   ├── studentRoutes.js
│   │   ├── teacherRoutes.js
│   │   ├── branchRoutes.js
│   │   ├── feeRoutes.js
│   │   ├── attendanceRoutes.js
│   │   ├── markRoutes.js
│   │   └── uploadRoutes.js
│   ├── utils/
│   │   └── security.js           # Sanitizer, ReDoS regex escaper, SSRF/XSS URL guard, TOTP, HMAC webhook, redaction
│   └── tests/
│       └── security.test.js      # Automated unit + HTTP security integration test suite (node:test)
└── frontend/
    ├── .env.example
    ├── .gitignore
    ├── index.html
    ├── package.json
    ├── vite.config.js            # Production source maps disabled (sourcemap: false)
    ├── vercel.json               # SPA rewrites + HTTP security headers
    └── src/
        ├── App.jsx               # Router & role-based ProtectedRoute definitions
        ├── main.jsx
        ├── index.css
        ├── App.css
        ├── api/
        │   └── axios.js          # withCredentials, in-memory CSRF token, 401 refresh & 403 CSRF retry
        ├── context/
        │   ├── AuthContext.jsx   # Session bootstrap via /auth/session, login, MFA verify, logout
        │   └── useAuth.js
        ├── components/
        │   ├── Layout.jsx        # Role-specific sidebar navigation & logout
        │   ├── PageLoader.jsx
        │   └── FileDropZone.jsx  # Client-side MIME/extension/size check + /api/uploads upload
        └── pages/
            ├── Login.jsx         # Sign-in, admin forgot-password trigger, 2FA MFA challenge step
            ├── ResetPassword.jsx # Strong password reset form
            ├── Students.jsx      # Student management (admin full CRUD, teacher branch-scoped view)
            ├── Attendance.jsx    # Attendance marking, history, session edit/delete & reports
            ├── Marks.jsx         # Marks recording & branch marks view
            ├── CreateClass.jsx   # Teacher class attendance creation
            ├── StudentDashboard.jsx
            ├── TeacherDashboard.jsx
            ├── MyFees.jsx
            ├── MyAttendance.jsx
            └── Admin/
                ├── Dashboard.jsx     # Admin KPIs, 4 Recharts graphs & branch overview table
                ├── Teachers.jsx      # Teacher CRUD & credential reset
                ├── Branches.jsx      # Branch & fee structure CRUD
                ├── Fees.jsx          # Branch fees, student payments & payment alerts
                └── AdminConsole.jsx  # Multi-admin creation & credential management
```

---

## 3. User Roles & Capabilities

### Admin (`role: 'admin'`)
- **Dashboard (`/dashboard`)**: KPI cards (total students, teachers, branches, revenue collected/pending), 4 analytics charts, and a branch summary table.
- **Admin Console (`/admin-console`)**: View all admin accounts, copy login IDs, create multiple admin accounts with strong manual passwords, and toggle password visibility in-session using the eye button (pre-existing accounts stored as one-way `bcrypt` hashes can be assigned a new password inline).
- **Students (`/students`)**: Full CRUD, credential regeneration (cryptographically random strong password), and validated photo/document upload.
- **Teachers (`/teachers`)**: Full CRUD, credential regeneration, and validated photo/document upload.
- **Branches (`/branches`)**: Create/update/soft-delete academic branches, fee structures, seat capacities, and subject lists.
- **Fees (`/fees`)**: View all student fees, record payments (`Cash`, `Online`, `Cheque`, `Bank Transfer`), add branch-wide fee charges, and dispatch persistent payment alerts.
- **Attendance (`/attendance`) & Marks (`/marks`)**: View and manage attendance and marks across all branches.

### Teacher (`role: 'teacher'`)
- **Teacher Dashboard (`/teacher-dashboard`)**: View profile, branch students, attendance summaries, and manage class sessions.
- **Create Class (`/create-class`) & Attendance (`/attendance`)**: Mark, update, and delete attendance sessions strictly within their own assigned branch.
- **Marks (`/marks`)**: Record individual or bulk marks strictly for students in their own assigned branch.
- **Students (`/students`)**: View students in their own branch (banking and national ID fields are automatically stripped).

### Student (`role: 'student'`)
- **Student Dashboard (`/student-dashboard`)**: Overview of personal profile, fee status, attendance percentage, recent marks, and active payment alerts.
- **My Fees (`/my-fees`)**: Payment progress bar and merged payment/charge transaction history.
- **My Attendance (`/my-attendance`)**: Overall attendance stats, subject-wise breakdown, and session records.

---

## 4. Database Models (MongoDB + Mongoose)

- **`User`**: `name`, `loginId` (unique, lowercase), `password` (`bcrypt` cost 12), `role` (`admin` | `student` | `teacher`), `refId`, `isActive`, `tokenVersion`, `failedLoginAttempts`, `lockUntil`, `mfaEnabled`, `mfaSecret` (AES-256-GCM, `select: false`), `mfaTempSecret` (`select: false`), `mfaBackupCodes` (SHA-256 hashed, `select: false`), `resetPasswordToken` (`select: false`), `resetPasswordExpire` (`select: false`). Sensitive fields are stripped in `toJSON` / `toObject`.
- **`RefreshToken`**: `user`, `tokenHash` (SHA-256), `familyId`, `jti`, `expiresAt` (TTL index), `revokedAt`, `replacedByHash`, `createdByIp`, `userAgent`.
- **`Branch`**: `name`, `code` (unique uppercase), `description`, `duration`, `totalSeats`, `feeStructure` (`totalFee`, `tuitionFee`, `examFee`, `labFee`, `otherFee`), `subjects[]`, `isActive`.
- **`Student`**: Academic details (`name`, `email`, `rollNo`, `admissionNo`, `branch`, `semester`, `academicYear`, `className`, `section`), parent/guardian info, medical info, bank/ID details, school history, addresses, hostel info, `photoUrl`/`docUrl`, `userId`, `isActive`.
- **`Teacher`**: Professional details (`name`, `email`, `employeeId`, `branch`, `subjects[]`, `qualification`, `experience`, `salary`, `contractType`, `shift`, `workLocation`), personal/medical/bank details, `photoUrl`/`docUrl`, social links, `userId`, `isActive`.
- **`Fee`**: `student` (unique), `branch`, `totalAmount`, `paidAmount`, `dueAmount` (auto-calculated in `pre('save')`), `payments[]`, `charges[]`, `academicYear`.
- **`Attendance`**: `student`, `branch`, `subject`, `date`, `startTime`, `endTime`, `status` (`Present` | `Absent` | `Late`), `marks`, `markedBy`. Unique compound index on `{ student, subject, date }`.
- **`Mark`**: `student`, `branch`, `subject`, `examType` (`Assignment` | `Mid-Term` | `Final` | `Quiz` | `Practical` | `Other`), `marks`, `maxMarks`, `date`, `remarks`, `markedBy`.
- **`Alert`**: `student`, `title`, `message`, `type` (`fee` | `attendance` | `general`), `expiresAt` (TTL index `expireAfterSeconds: 0`).

---

## 5. Authentication & Security Architecture

### Session & Token Lifecycle
1. **CSRF Bootstrap**: Before any state-changing request (`POST`, `PUT`, `PATCH`, `DELETE`), [axios.js](file:///c:/Users/jyoti/Desktop/Robo%20Project/Hostinger%20Production/college-erp/frontend/src/api/axios.js) fetches `GET /api/auth/csrf-token`, which sets an `HttpOnly` `csrf_secret` cookie and returns `csrfToken` held strictly in JS memory. Every state-changing request attaches `X-CSRF-Token`, verified with `crypto.timingSafeEqual`.
2. **`HttpOnly` Cookie Auth**: `POST /api/auth/login` sets:
   - `access_token` (`HttpOnly`, `15m`, `Path=/`, `SameSite=None; Secure` in production, `SameSite=Lax` in development).
   - `refresh_token` (`HttpOnly`, `7d`, `Path=/api/auth`, stored as a SHA-256 hash in `RefreshToken`).
   - JWTs are never stored in `localStorage` and never returned in JSON bodies.
3. **Refresh Rotation & Reuse Detection**: `POST /api/auth/refresh` rotates the refresh token within its `familyId`. Presenting an already-revoked refresh token immediately revokes the entire session family (`401`).
4. **Immediate Logout & Reset Invalidation**: `POST /api/auth/logout` revokes the active `RefreshToken` family and clears auth cookies. Password resets and credential regenerations also increment `user.tokenVersion`, immediately invalidating active access tokens.
5. **Startup Session Check**: [AuthContext.jsx](file:///c:/Users/jyoti/Desktop/Robo%20Project/Hostinger%20Production/college-erp/frontend/src/context/AuthContext.jsx) calls `GET /api/auth/session` (returns `200` with `authenticated` and `hasRefresh` flags) to avoid `401` console errors on `/login`, and silently calls `/api/auth/refresh` if only a refresh cookie remains.

### Multi-Factor Authentication (TOTP MFA)
- `POST /api/auth/mfa/setup` generates an RFC 6238 Base32 secret encrypted at rest with AES-256-GCM (`MFA_ENCRYPTION_KEY` or `JWT_SECRET`).
- `POST /api/auth/mfa/verify-setup` confirms the 6-digit code and issues 8 single-use backup codes (stored SHA-256 hashed).
- During login, MFA-enabled accounts receive an `HttpOnly` `mfa_pending` challenge cookie (`5m`) and `{ mfaRequired: true }`; `POST /api/auth/mfa/verify` completes login.

### Input, Injection, Upload & HTTP Hardening
- **NoSQL Injection & ReDoS**: `sanitizeInputs` strips `$`-prefixed keys, dotted keys, and `__proto__`/`constructor`/`prototype` across `req.body`, `req.query`, and `req.params`. All IDs are checked with `isValidObjectId`, search queries use `escapeRegex`, and `hpp()` blocks parameter pollution.
- **Mass Assignment & BOLA/IDOR**: Controllers whitelist allowed fields via `pickAllowedFields` and enforce branch ownership for teachers across students, fees, attendance, and marks.
- **File Uploads & SSRF/XSS**: `POST /api/uploads` uses `multer` (`5MB` max), checks MIME type, extension, and file magic bytes (JPEG, PNG, WEBP, PDF), saves under random UUID filenames in `backend/uploads/`, and serves files with `X-Content-Type-Options: nosniff`. All `photoUrl`/`docUrl`/social links are checked by `isSafeUrlOrFilename` against `javascript:`, `data:`, private/loopback IPs (`127.0.0.1`, `169.254.169.254`, `10.x`, `192.168.x`, `172.16-31.x`), and dangerous extensions (`.svg`, `.html`, `.exe`, etc.).
- **Rate Limiting & Brute-Force Lockout**: `authLimiter` (15 requests / 15 min) + 5-failure account lockout (`423`, 15 min); `apiLimiter` (300 requests / 15 min).
- **HTTP & Error Hygiene**: `helmet` CSP/HSTS/XFO, strict `CORS` allowlist (`optionsSuccessStatus: 200`), `100kb` payload limit, `30s` request timeout, `405` on unsupported methods (`TRACE`, etc.), redacted error logs, generic production error messages without stack traces, and `sourcemap: false` in Vite.
- **Webhook Helper**: `verifyWebhookSignature` in [security.js](file:///c:/Users/jyoti/Desktop/Robo%20Project/Hostinger%20Production/college-erp/backend/utils/security.js) validates HMAC-SHA256 signatures and rejects timestamps older than 5 minutes.

---

## 6. Backend API Reference

All routes are prefixed with `/api`. State-changing methods (`POST`, `PUT`, `PATCH`, `DELETE`) require the `csrf_secret` cookie and matching `X-CSRF-Token` header.

### Auth (`/api/auth`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/csrf-token` | Public | Issues `csrf_secret` `HttpOnly` cookie and returns `csrfToken` |
| `GET` | `/session` | Public | Non-401 startup check (`authenticated`, `hasRefresh`, `user`) |
| `POST` | `/login` | Public (rate-limited) | Authenticates user, sets auth cookies or `mfaRequired` challenge |
| `POST` | `/mfa/verify` | Pending MFA (rate-limited) | Verifies TOTP / backup code and completes login |
| `POST` | `/mfa/setup` | Authenticated | Generates encrypted TOTP secret & `otpauthUrl` |
| `POST` | `/mfa/verify-setup` | Authenticated | Enables MFA and returns 8 one-time backup codes |
| `POST` | `/mfa/disable` | Authenticated | Disables MFA after verifying password + MFA code |
| `POST` | `/refresh` | Refresh Cookie | Rotates refresh token & issues fresh `access_token` |
| `POST` | `/logout` | Public/Auth | Revokes refresh token family and clears auth cookies |
| `GET` | `/me` | Authenticated | Returns current user (`401` if unauthenticated) |
| `POST` | `/forgot-password` | Public (rate-limited) | Sends admin password reset email via Resend (generic response) |
| `PUT` | `/reset-password/:resettoken` | Public (rate-limited) | Validates strong password, resets password, revokes sessions |

### Admin Console (`/api/admins`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | `admin` | Lists all admin accounts (supports `?search=`) |
| `POST` | `/` | `admin` | Creates a new admin account (`name`, `loginId`, optional/custom strong `password`) |
| `POST` | `/:id/credentials` | `admin` | Resets/sets an admin password and revokes active sessions |
| `PATCH` | `/:id/status` | `admin` | Toggles active/disabled status (blocks self & last active admin) |
| `DELETE` | `/:id` | `admin` | Deletes an admin account (blocks self & last active admin) |

### Students (`/api/students`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/stats` | `admin` | Total active students & per-branch aggregation |
| `GET` | `/me` | `student` | Logged-in student profile |
| `GET` | `/` | `admin`, `teacher` | Paginated student list (teachers strictly scoped to own branch, PII stripped) |
| `GET` | `/:id` | `admin`, `teacher` | Single student (teachers scoped to own branch, banking/ID stripped) |
| `POST` | `/` | `admin` | Creates student, user login, and branch fee record |
| `PUT` | `/:id` | `admin` | Updates allowlisted student fields |
| `DELETE` | `/:id` | `admin` | Soft-deletes student, deactivates user, revokes sessions |
| `POST` | `/:id/credentials` | `admin` | Generates new random strong password & revokes old sessions |

### Teachers (`/api/teachers`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/me` | `teacher` | Logged-in teacher profile |
| `GET` | `/` | `admin` | Paginated teacher list |
| `GET` | `/:id` | `admin` | Single teacher details |
| `POST` | `/` | `admin` | Creates teacher & user login with random strong password |
| `PUT` | `/:id` | `admin` | Updates allowlisted teacher fields |
| `DELETE` | `/:id` | `admin` | Soft-deletes teacher, deactivates user, revokes sessions |
| `POST` | `/:id/credentials` | `admin` | Generates new random strong password & revokes old sessions |

### Branches (`/api/branches`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Authenticated | Active branches with student & teacher counts |
| `GET` | `/:id` | Authenticated | Branch details (students see own branch metadata only; teachers scoped to own branch) |
| `POST` | `/` | `admin` | Creates branch |
| `PUT` | `/:id` | `admin` | Updates allowlisted branch fields |
| `DELETE` | `/:id` | `admin` | Soft-deletes branch (blocked if active students exist) |

### Fees (`/api/fees`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/alerts` | `student` | Active non-expired alerts for logged-in student |
| `GET` | `/summary` | `admin` | Revenue totals, monthly breakdown & per-branch fee breakdown |
| `GET` | `/me` | `student` | Logged-in student fee record |
| `GET` | `/` | `admin` | All fee records (supports `?branch=` & `?search=`) |
| `GET` | `/student/:studentId` | `admin`, `teacher` | Student fee details (teachers scoped to own branch) |
| `POST` | `/payment` | `admin` | Records a student fee payment |
| `POST` | `/branch-add-fee` | `admin` | Adds an additional fee charge to all students in a branch |
| `POST` | `/send-alert` | `admin` | Creates 7-day payment alerts for unpaid students |

### Attendance (`/api/attendance`), Marks (`/api/marks`) & Uploads (`/api/uploads`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/attendance/me` | `student` | Logged-in student attendance & subject summary |
| `GET` | `/api/attendance/student/:studentId` | `admin`, `teacher` | Student attendance (teachers scoped to own branch) |
| `GET` | `/api/attendance/branch/:branchId` | `admin`, `teacher` | Branch attendance records (teachers scoped to own branch) |
| `POST` | `/api/attendance/mark` | `teacher`, `admin` | Marks attendance (validates student branch ownership) |
| `PUT` | `/api/attendance/session` | `teacher`, `admin` | Updates session attendance (teachers scoped to own branch) |
| `DELETE` | `/api/attendance/session` | `teacher`, `admin` | Deletes a session (teachers scoped to own branch) |
| `GET` | `/api/marks/me` | `student` | Logged-in student marks |
| `GET` | `/api/marks/branch/:branchId` | `admin`, `teacher` | Branch marks (teachers scoped to own branch) |
| `POST` | `/api/marks` | `teacher`, `admin` | Records single student mark (branch-scoped for teachers) |
| `POST` | `/api/marks/bulk` | `teacher`, `admin` | Bulk-records marks (branch-scoped for teachers) |
| `POST` | `/api/uploads` | `admin` | Magic-byte validated image/PDF upload (max 5MB) |
| `GET` | `/api/uploads/:filename` | Authenticated | Serves uploaded file safely with `nosniff` |

---

## 7. Admin Dashboard Analytics

[Dashboard.jsx](file:///c:/Users/jyoti/Desktop/Robo%20Project/Hostinger%20Production/college-erp/frontend/src/pages/Admin/Dashboard.jsx) renders 4 Recharts visualizations:
1. **Monthly Revenue (`ComposedChart`)**: Gradient `Bar` + `Line` trend overlay.
2. **Students by Branch (`PieChart` Donut)**: Donut chart (`innerRadius={52}`, `outerRadius={86}`) with centered total student count.
3. **Fee Collection by Branch (`BarChart`)**: Stacked bars (`Collected` vs `Pending`).
4. **Seat Capacity vs Enrolled (`BarChart`)**: Compares `studentCount` against `totalSeats` per branch.

---

## 8. Environment Variables

### Backend (`backend/.env` — see [backend/.env.example](file:///c:/Users/jyoti/Desktop/Robo%20Project/Hostinger%20Production/college-erp/backend/.env.example))
| Variable | Purpose |
| :--- | :--- |
| `PORT` | Express HTTP port (default `5000`) |
| `NODE_ENV` | `development` or `production` |
| `MONGODB_URI` | MongoDB connection string (use a least-privilege `readWrite` user scoped to `college-erp`) |
| `JWT_SECRET` | 64+ char random hex secret for signing JWTs (startup exits if `< 32` chars) |
| `JWT_ACCESS_EXPIRE` | Short-lived access token lifetime (default `15m`) |
| `JWT_REFRESH_EXPIRE` | Refresh token lifetime (default `7d`) |
| `MFA_ENCRYPTION_KEY` | 64-char random hex key for AES-256-GCM encryption of TOTP secrets |
| `CORS_ORIGINS` | Comma-separated allowed browser origins (e.g. `https://erp-cell.ionode.cloud`) |
| `FRONTEND_URL` | Base URL used in password reset email links |
| `COOKIE_DOMAIN` | Optional cookie domain for cross-subdomain cookies (e.g. `.ionode.cloud`) |
| `RESEND_API_KEY` | Resend API key for admin password reset emails |
| `EMAIL_FROM` | Verified sender address for emails |
| `WEBHOOK_SECRET` | HMAC-SHA256 secret for webhook verification |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Optional dev-only seed credentials |

### Frontend (`frontend/.env` & `frontend/.env.production`)
| Variable | Purpose |
| :--- | :--- |
| `VITE_API_URL` | Backend `/api` base URL (`http://localhost:5000/api` for dev; `https://erp-cell.api.ionode.cloud/api` for production). Never store secrets in `VITE_*` variables. |

---

## 9. Local Development & Testing

```powershell
# 1. Backend setup & security test suite (uses isolated in-memory stubs, never touches live DB)
cd backend
npm install
npm test
npm run dev

# 2. Frontend setup, lint & production build
cd ../frontend
npm install
npm run dev
npm run build
```

---

## 10. Production Deployment Checklist

### Backend (Hostinger / Ubuntu VPS + Nginx + PM2)
1. Ensure `backend/.env` has `NODE_ENV=production`, rotated secrets (`MONGODB_URI`, `JWT_SECRET`, `MFA_ENCRYPTION_KEY`, `RESEND_API_KEY`), `CORS_ORIGINS=https://erp-cell.ionode.cloud`, and `FRONTEND_URL=https://erp-cell.ionode.cloud`.
2. Install production dependencies inside `backend/`:
   ```bash
   cd backend
   npm ci --omit=dev
   ```
3. Run `backend/server.js` via PM2 (replacing any legacy `server/server.js` process) and proxy Nginx `https://erp-cell.api.ionode.cloud` to `http://127.0.0.1:5000`.
4. Restrict MongoDB Atlas IP access list to the backend server IP and use a DB user scoped to `readWrite` on `college-erp` only.

### Frontend (Vercel)
1. In **Vercel Project → Settings → General → Root Directory**, set **`frontend`** (not the legacy `client-temp`).
2. Confirm `VITE_API_URL` is `https://erp-cell.api.ionode.cloud/api` (or unset, as `frontend/.env.production` / `axios.js` defaults to it in production).
3. Redeploy without build cache and verify [vercel.json](file:///c:/Users/jyoti/Desktop/Robo%20Project/Hostinger%20Production/college-erp/frontend/vercel.json) security headers and absence of `.map` files in `dist/`.
