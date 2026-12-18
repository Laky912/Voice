# VOICE

Minimalist Minecraft-name-based social communication app concept, with a dark violet interface.

## Current prototype

- Responsive login and registration screens.
- Minecraft-style username validation (3–16 letters, numbers, underscores).
- Local demo account storage and session persistence.
- Home, friends and messages navigation.
- Browser microphone permission test.
- Local screen-capture preview using `getDisplayMedia`.

## Important limitations

This repository currently contains a **frontend prototype**, not a production communication service. Accounts are stored in the current browser's local storage and passwords are not securely handled. Do not use real passwords or sensitive information. Messages and friend discovery are not yet synchronized between users. Microphone capture and screen sharing are local previews only; they are not broadcast to friends.

## Next implementation stage

To make VOICE work across different devices, connect:
- Supabase Auth / Postgres / Realtime for secure accounts, friendships and messages.
- LiveKit (or a self-hosted WebRTC SFU) for multi-user voice rooms and screen sharing.
- Server-side authorization and rate limits.

The requested Minecraft nickname can remain the public username; authentication should use a secure identity provider or properly hashed credentials on the server, never plaintext passwords in browser storage.

## Run locally

Open `index.html` in a modern browser. Microphone and screen capture generally require HTTPS or localhost.

## GitHub Pages

The static prototype can be published with GitHub Pages from the `main` branch, root folder. Backend-dependent functionality will remain unavailable until configured.
