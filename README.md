# Silent Emergency Communication System

A quiet, mobile-first web application that lets a person discreetly send an SOS message containing their emergency reason, timestamp, and current location (when available) to saved emergency contacts, a one-time phone number, or both.

> **Important:** This tool supplements personal communication and does **not** replace official emergency services. If you are in immediate danger and can safely do so, contact your local emergency number (e.g., **112**, **911**, or **999**).

## Features

- **Saved emergency contacts**: Add, edit, and remove contacts with international phone validation (`libphonenumber-js`), send to all saved contacts or choose specific recipients, and automatically deduplicate matching phone numbers across formats.
- **One-time recipient**: Enter a phone number for the current emergency only, used alone or alongside selected saved contacts. It is never saved unless you explicitly click **Save as contact**.
- **Emergency reasons**: Fire, Flood, Medical Emergency, Accident, Personal Safety, and Other (with an optional short description up to 120 characters).
- **Location & message preview**: Requests device geolocation discreetly, shows coordinates, accuracy, and a clickable map link before sending, and allows sending **without location** if permission is denied, unavailable, or times out.
- **Discreet sending flow**: Calm, high-contrast interface (with optional low-glare dark mode), no alarm sounds or flashing effects, a 1.5s **press-and-hold** SOS control (plus a **tap-to-confirm** accessibility option), full message preview, and honest per-recipient delivery reporting.
- **Twilio SMS backend + honest Demo Mode**: Uses server-side environment variables for Twilio credentials. When credentials are not configured, runs in a clearly labelled **Demo Mode** that never claims a real message was sent, with a fallback link to open the draft in the device's Messages app (`sms:`).
- **Privacy by design**: Contacts stay in the browser's `localStorage`; one-time numbers and emergency location are held only in temporary memory during the send flow and are never stored on disk or written to server logs.

## Local Setup

```bash
npm install
npm run dev
```

- Frontend dev server: `http://localhost:5173` (proxies `/api/*` to the backend)
- Backend API server: `http://127.0.0.1:3001`

### Production Build & Run

```bash
npm run build
npm start
```

The Node.js server serves both the built app (`dist/`) and `/api/*` endpoints from `PORT` (default `3001`).

### Configuring Real SMS Delivery (Twilio)

1. Copy `.env.example` to `.env`.
2. Fill in your Twilio credentials (kept strictly server-side):

```env
PORT=3001
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your_auth_token_here
TWILIO_FROM_NUMBER=+15551234567
# Optional alternative to TWILIO_FROM_NUMBER:
# TWILIO_MESSAGING_SERVICE_SID=MGxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
FORCE_DEMO_MODE=false
```

3. Restart the server. The app's **Setup & Privacy** tab and header will automatically show `Twilio SMS ready`.

> **Trial Account Note:** Twilio trial accounts can only send SMS to verified phone numbers. Attempts to message unverified numbers will be reported honestly as failed with the provider error message.

## Verification

```bash
npm run check      # TypeScript check
npm run test:api   # Backend phone validation, deduplication, and message formatting checks
npm run build      # TypeScript + Vite production build
```

## Notes

- Mobile browsers require **HTTPS** (or `localhost`) for geolocation access.
- Server endpoints intentionally avoid logging phone numbers, coordinates, or message bodies.
