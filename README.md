# VOICE

A minimalist, dark-violet social communication app for friends. The interface uses Minecraft nicknames as public identities, with private messages and group calls.

## Included in this repository

- Vite frontend with responsive desktop/mobile layout.
- Supabase Auth adapter for nickname + password sign-in.
- Profiles, friend requests, accepted friendships and private direct messages.
- Realtime updates for friend requests and direct messages.
- Group call creation and invitations.
- LiveKit client integration for voice, camera and screen sharing.
- Supabase Edge Function that issues short-lived LiveKit room tokens only to authenticated room members.
- Row Level Security policies for all public tables.

## Setup (one time)

### 1. Install and configure the frontend

Requirements: Node.js 22+ and npm.

```bash
npm install
cp .env.example .env
npm run dev
```

Put your Supabase Project URL and publishable key in `.env`. Never use a `service_role` or secret key in the frontend.

### 2. Configure Supabase Auth

This app offers nickname + password rather than asking the player to type an email. It maps the nickname to an internal address under `voice.invalid` for Supabase Email/Password Auth.

In Supabase Dashboard:
- Enable **Authentication → Sign In / Providers → Email**.
- Disable email confirmations for this username-only mode.
- Set a strong password policy and rate limits.
- Understand that this mode has no email-based password recovery. If account recovery is required, add a verified email or another identity provider before launch.

Do not use this internal-address pattern for an app that requires email verification or email recovery.

### 3. Create the database

Open Supabase **SQL Editor** and run the complete [schema](supabase/schema.sql). It creates the profile trigger, friendships, messages, call rooms, call invitations, RLS policies and Realtime publication entries.

### 4. Configure LiveKit

Create a LiveKit Cloud project (or operate a compatible LiveKit server). In the LiveKit dashboard copy:
- WebSocket URL (for example `wss://your-project.livekit.cloud`)
- API key
- API secret

Deploy the Edge Function `livekit-token` from `supabase/functions/livekit-token/index.ts` using the Supabase CLI or Dashboard. Set these function secrets:
- `LIVEKIT_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`

The function also uses Supabase's injected `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Keep the LiveKit API secret server-side only. The function validates the caller's Supabase session and active call membership before issuing a one-hour room token.

### 5. Build and deploy

```bash
npm run build
npm run preview
```

Deploy the generated `dist/` directory to a static host (Cloudflare Pages, Netlify, Vercel or another HTTPS host). GitHub Pages can host the built frontend, but it does not run the Vite dev server.

## Security notes

- Every public database table has RLS enabled.
- Messages are readable/writable only by accepted friends.
- Friend requests can be answered only by the recipient.
- Call tokens are created server-side after checking room membership.
- The LiveKit API secret and any Supabase service-role key must never be committed or shipped to the browser.
- The public nickname is stored in profile metadata; authorization relies on Auth user IDs, not editable nickname metadata.

## Current status

The app source and integrations are committed. Live sign-in, database synchronization and media calls become operational after the Supabase and LiveKit setup above. This repository cannot test external service credentials that have not been supplied.
