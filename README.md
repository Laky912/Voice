# VOICE

Minimalist Minecraft-name-based social communication app concept, with a dark violet interface.

## Repository status

The current branch contains the responsive frontend prototype and the first Supabase database migration.

## Frontend prototype

- Responsive login and registration screens.
- Minecraft-style username validation (3–16 letters, numbers, underscores).
- Home, friends and messages navigation.
- Browser microphone permission test.
- Local screen-capture preview using `getDisplayMedia`.

The current `index.html` is still a local-only prototype. It does not yet authenticate against Supabase or synchronize messages. Do not use real passwords in this demo.

## Supabase database setup

1. Create a Supabase project.
2. Open **SQL Editor** and run [supabase/schema.sql](supabase/schema.sql).
3. In **Authentication → Providers → Email**, enable Email/Password. For a username-only experience, the planned client auth adapter will map each validated nickname to a non-deliverable internal identity; this requires email confirmation to be disabled for that provider. Do not use a real email address as a substitute without deciding on the account recovery policy.
4. Copy the project URL and publishable/anon key from **Project Settings → API**.
5. Keep the service-role key private. Never commit it or expose it in browser code.

The schema creates:
- `profiles` with unique Minecraft-style nicknames.
- `friend_requests` with pending/accepted/rejected states.
- `messages` for direct messages.
- Row Level Security policies for profile access, friend requests and direct messages.
- A trigger that creates a profile from Auth user metadata.
- Realtime publication entries for messages and friend requests.

## Planned realtime media

Supabase is for identity, friendships and messages. Group voice and screen broadcasting need a WebRTC SFU such as LiveKit. The browser's local microphone and screen previews are not transmitted to other users yet.

## Run the current prototype

Open `index.html` in a modern browser. Microphone and screen capture generally require HTTPS or localhost.

## GitHub Pages

The static prototype can be published with GitHub Pages from the `main` branch, root folder. Backend-dependent functionality will remain unavailable until the Supabase project is configured and the frontend adapter is implemented.
