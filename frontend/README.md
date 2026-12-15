# Grand Palais Hotel Booking — Frontend

The guest-facing hotel booking website, built with React, TypeScript, and Vite.

**Live application:** https://grandpalais.vercel.app  
**Source repository:** https://github.com/Elvmeen/hotel-booking-api

## Pages

| Route | Purpose |
|---|---|
| `/` | Hotel landing page |
| `/rooms` | Browse and filter rooms |
| `/rooms/:id` | Room details and booking |
| `/login` | Sign in |
| `/register` | Create a customer account |
| `/dashboard` | View and manage bookings |

## Stack

- React 19 and Vite 7
- TypeScript
- Tailwind CSS
- shadcn/ui
- TanStack Query
- Wouter routing
- React Hook Form and Zod

## Local development

Requires Node.js 20+ and pnpm.

```bash
pnpm install
pnpm dev
pnpm build
```

## API configuration

The default `VITE_API_URL` is an empty string. This makes the frontend call the API on the same hostname:

- `GET /api/rooms`
- `POST /api/auth/login`
- `POST /api/auth/register`
- `GET /api/bookings`

This is the production configuration on Vercel. Set `VITE_API_URL` only when running the frontend against a separate backend origin.

Database-backed pages require the backend's `DB_PASS` environment variable to be configured in Vercel.
