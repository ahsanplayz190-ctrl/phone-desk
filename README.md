# PhoneDesk Mobile PWA

Standalone installable React + Vite + TypeScript PWA for controlling a PhoneDesk Windows host from a mobile browser.

## Local Standalone Usage

```bash
npm install
npm run dev
```

Build and preview production bundle:

```bash
npm run build
npm run preview
```

## Deploy to Vercel

1. Import `ahsanplayz190-ctrl/phone-desk` in Vercel (leave **Root Directory** as `./` when deploying this standalone website repo, or `web` if deploying from the full monorepo).
2. Keep **Framework Preset** as `Vite`, **Build Command** as `npm run build`, and **Output Directory** as `dist`.
3. Add environment variables in Vercel Project Settings:
   - `VITE_SIGNALING_URL`: Your deployed signaling server `wss://` URL (for example `wss://signal.example.com`).
   - `VITE_STUN_URLS`: Optional comma-separated STUN URLs (for example `stun:stun.l.google.com:19302`).
4. Deploy. Also add your Vercel origin (for example `https://your-app.vercel.app`) to `ALLOWED_ORIGINS` on the signaling server.

> Note: Vercel serves the PWA over HTTPS for **Internet mode** (`wss://` signaling + WebRTC STUN/TURN). For **Same-Wi-Fi LAN mode**, scan the QR code shown inside the PhoneDesk desktop app to open the LAN-hosted PWA over local HTTP.
