# Video Call

Peer-to-peer video calls in the browser, built with **WebRTC**, **Socket.IO** and **React**.

> Work in progress: phase 1 (1-to-1 calls) is done. Phase 2 adds rooms with 3–4 people,
> after which this README gets screenshots and a "how it works" section.

## Run it

You need Node.js 20.19+ (or 22.12+). Use two terminals.

**Terminal 1: signaling server** (http://localhost:3001)

```bash
cd server
npm install
npm start
```

**Terminal 2: React client** (http://localhost:5173)

```bash
cd client
npm install
npm run dev
```

Open http://localhost:5173, click **Start a new room**, then **Join call**. Copy the
link and open it in a second tab of the same browser.

Two tabs on one laptop will feed back into each other's microphones: mute one tab
or wear headphones.

Camera access (`getUserMedia`) only works on secure pages: `https://` or
`http://localhost`. That's why the demo runs on localhost.
