# Grand Palais Hotel Booking

A hotel booking application with a React guest-facing website, a CodeIgniter REST API, JWT authentication, an admin dashboard, and a Supabase PostgreSQL database.

<p align="left">
  <a href="https://grandpalais.vercel.app"><strong>Open the live application →</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Elvmeen/hotel-booking-api">Source code</a>
  &nbsp;·&nbsp;
  <a href="https://vercel.com/aminu-muhammads-projects-4923e5d5/grandpalais">Vercel project</a>
</p>

## Project status

- **Frontend hosting:** Vercel
- **API hosting:** Vercel container service
- **Backend:** PHP 8.1, Apache, CodeIgniter 3
- **Database:** Supabase PostgreSQL through the IPv4 session pooler
- **Frontend:** React 19, TypeScript, Vite 7
- **Authentication:** Separate customer-portal and administrator-portal JWT sessions

The frontend and API use the same production hostname. The Vite client leaves `VITE_API_URL` empty by default and sends API requests to `/api/*` on the current host.

## Live routes

| Page | URL |
|---|---|
| Guest homepage | [grandpalais.vercel.app](https://grandpalais.vercel.app/) |
| Browse rooms | [grandpalais.vercel.app/rooms](https://grandpalais.vercel.app/rooms) |
| Sign in | [grandpalais.vercel.app/login](https://grandpalais.vercel.app/login) |
| Register | [grandpalais.vercel.app/register](https://grandpalais.vercel.app/register) |
| API rooms endpoint | [grandpalais.vercel.app/api/rooms](https://grandpalais.vercel.app/api/rooms) |
| PHP admin sign-in | [grandpalais.vercel.app/admin/login](https://grandpalais.vercel.app/admin/login) |

The API and booking functions require the Vercel production environment variable `DB_PASS` to be set to the Supabase database password. The site can build and serve its frontend before that secret is configured, but database-backed features will not work until it is added.

## Features

- Browse rooms and view live availability for selected dates.
- Register and sign in with separate customer and administrator sessions.
- Complete a clearly labelled demo payment before submitting a reservation.
- Receive payment receipts and booking status emails when Resend is configured.
- Extend confirmed stays online, with availability checks and incremental demo payment.
- Admin dashboard for room quantities, physical room numbers, bookings, users, and email alerts.
- Daily checkout reminder emails through a protected Vercel cron job.
- Rotating homepage gallery with up to five administrator-managed images.
- Separate frontend and PHP backend services under one Vercel project.

## Repository layout

```text
.
├── application/              # CodeIgniter 3 backend
│   ├── controllers/api/      # Authentication, rooms, bookings, users
│   ├── models/               # PostgreSQL data access
│   └── views/admin/          # PHP admin dashboard
├── assets/                   # PHP admin assets
├── database/                 # PostgreSQL migrations for Supabase
├── docker/                   # Apache/PHP startup configuration
├── frontend/                 # React + Vite guest application
├── Dockerfile.vercel         # Vercel PHP container entrypoint
├── supabase_schema.sql       # Non-destructive PostgreSQL baseline schema
└── vercel.json               # Vercel frontend/backend routing
```

## Deployment configuration

The Vercel project is connected to this repository. It builds two services:

1. **frontend** — Vite static build from `frontend/`.
2. **backend** — PHP/Apache container built from `Dockerfile.vercel`.

Vercel routes `/api/*`, `/admin/*`, `/assets/*`, and `/uploads/*` to the PHP backend. Other paths are served by the React frontend.

### Required Vercel environment variables

Configure the runtime secrets for **Production**. Keep production database and email secrets out of Preview unless you deliberately want preview deployments to access live records or send real emails. `JWT_SECRET` and `ENCRYPTION_KEY` should be configured for both Production and Preview.

| Variable | Required | Purpose |
|---|---:|---|
| `DB_PASS` | Yes | Supabase PostgreSQL password |
| `DB_USER` | No | Supabase pooler user; defaults to `postgres` |
| `JWT_SECRET` | Recommended | Private JWT signing secret |
| `ENCRYPTION_KEY` | Recommended | CodeIgniter encryption key |
| `RESEND_API_KEY` | Yes for email | Resend API key for receipts and booking notifications |
| `RESEND_FROM_EMAIL` | Recommended | Verified sender address |
| `RESEND_REPLY_TO` | Recommended | Hotel reply-to address |
| `CRON_SECRET` | Yes for checkout reminders | Protects the daily scheduled checkout reminder endpoint |

The Vercel project already has private values for `JWT_SECRET`, `ENCRYPTION_KEY`, and `CRON_SECRET`. Set `DB_PASS` to the database password from the Supabase project settings. Do not commit database passwords or secret keys to Git.

[Open the Vercel environment-variable settings](https://vercel.com/aminu-muhammads-projects-4923e5d5/grandpalais/settings/environment-variables).

After adding or changing an environment variable, create a new production deployment so the running container receives it.

## Local development

### Requirements

- PHP 8.1+
- Composer 2
- Node.js 20+
- pnpm
- PostgreSQL 14+ (or a Supabase project)

### Backend

Install the PHP dependencies:

```bash
composer install
```

Set the backend environment variables in your local environment:

```bash
export DB_PASS="your-postgres-password"
export DB_USER="postgres"
export JWT_SECRET="replace-with-a-long-random-secret"
export ENCRYPTION_KEY="replace-with-a-random-32-byte-key"
```

The production database connection uses the Supabase IPv4 session pooler. For a local PostgreSQL database, update the hostname and database settings in `application/config/database.php` for your local environment.

### Frontend

```bash
cd frontend
pnpm install
pnpm dev
```

For a local frontend connected to a separate API, set `VITE_API_URL` to the backend origin. Leave it empty when frontend and API share one host.

Build the frontend:

```bash
pnpm build
```

## Database setup and first admin

The live Supabase project already contains the application tables. The root-level `supabase_schema.sql` is a non-destructive baseline for a fresh database. It uses `CREATE TABLE IF NOT EXISTS` and does not drop existing tables or data.

The current database starts without room inventory or user accounts. Register through the website first. To grant admin access to that account, run the following statement in the Supabase SQL Editor, replacing the email with the account you registered:

```sql
UPDATE public.users
SET role = 'admin'
WHERE email = 'your-account@example.com';
```

Do not use a public demo password for a production administrator.

## API overview

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/register` | Register a customer |
| `POST` | `/api/auth/login` | Sign in and receive a JWT |
| `GET` | `/api/auth/me` | Get the current account |
| `GET` | `/api/rooms` | List rooms |
| `GET` | `/api/rooms/{id}` | Get a room |
| `GET` | `/api/rooms/available` | Search available rooms |
| `GET` | `/api/bookings` | List the current user's bookings |
| `POST` | `/api/bookings` | Create a booking |
| `PUT` | `/api/bookings/{id}` | Update booking status (use `status: cancelled` to cancel) |

Protected API requests use:

```http
Authorization: Bearer <JWT>
```

## Security and operations

- Keep `DB_PASS`, `JWT_SECRET`, and `ENCRYPTION_KEY` in Vercel environment variables.
- Rotate credentials if they have ever been committed to source control.
- Use HTTPS for all production traffic.
- Grant the first administrator role only to a trusted account.
- Review database migrations before running them against a live project.
- Do not run old destructive SQL scripts against an existing database.

## License

MIT
