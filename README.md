# Video Call

Peer-to-peer video calls in the browser for up to 4 people, built with **WebRTC**, **Socket.IO** and **React**.
Audio and video go directly between browsers. A small Node.js server only introduces the participants to each
other.

![Four people in a call. One of them is muted with the camera off, and everyone sees the badges on their tile](docs/screenshots/call-4-people.png)

- Create a room and share its link (`/room/abc123`). Up to 4 people can join.
- Video grid that updates as people join and leave, with a connection status on every tile.
- Mute and camera-off buttons. Everyone else sees a **Muted** / **Camera off** badge on your tile.
- Leaving with **Leave call**, closing the tab, or crashing all remove you from everyone's grid within a fraction of a second.

## Run it

You need **Node.js 20.19+ or 22.12+**. Use two terminals:

```bash
# Terminal 1: signaling server, http://localhost:3001
cd server
npm install
npm start
```

```bash
# Terminal 2: React client, http://localhost:5173
cd client
npm install
npm run dev
```

Open http://localhost:5173, click **Start a new room**, then **Join call**. Use **Copy link** and open the link in
more tabs of the same browser, as many as 4 people.

**Demo tips**

- Use tabs of **one** browser. Chrome shares the camera between its own tabs, but a second browser may fail to open
  a webcam that's already in use.
- Several tabs on one laptop will feed audio back into each other: mute all but one, or wear headphones.
- The join screen can pause for a second or two the first time it loads (see [A Chrome quirk](#a-chrome-quirk)).

## How it works

### The big picture

```mermaid
flowchart LR
    S["Signaling server<br/>Express + Socket.IO<br/>(room state, message relay)"]
    A[Browser A] <-->|"join / leave / mute state<br/>offer / answer / ICE"| S
    B[Browser B] <-->|Socket.IO| S
    C[Browser C] <-->|Socket.IO| S
    A <==>|"audio + video<br/>(WebRTC, direct)"| B
    B <==> C
    A <==> C
```

WebRTC can send media straight from one browser to another, but two browsers can't find each other on their own.
Before connecting they need to swap two kinds of metadata: an **SDP offer/answer** (which media and codecs each
side has) and **ICE candidates** (the network addresses each side can be reached at). The signaling server carries
those messages. It never touches the audio or video.

Each participant has a direct connection to every other participant (a **mesh**). With 4 people that's 6
connections, and each person uploads their video 3 times. That's why rooms are capped at 4. A bigger call would need
a media server (an SFU) that receives each stream once and forwards it.

### Signaling: what happens when someone joins

```mermaid
sequenceDiagram
    participant A as Alice (already in the room)
    participant S as Signaling server
    participant B as Bob (joining)

    B->>S: join-room
    S->>B: room-state (Alice, and her mic/camera state)
    S->>A: user-joined (Bob)
    Note over A: new RTCPeerConnection for Bob<br/>createOffer + setLocalDescription
    A->>S: offer (to Bob)
    S->>B: offer (from Alice)
    Note over B: new RTCPeerConnection for Alice<br/>setRemoteDescription + createAnswer<br/>+ setLocalDescription
    B->>S: answer (to Alice)
    S->>A: answer (from Bob)
    Note over A: setRemoteDescription
    par ICE candidates, both directions
        A->>S: ice-candidate (to Bob)
        S->>B: ice-candidate (from Alice)
    and
        B->>S: ice-candidate (to Alice)
        S->>A: ice-candidate (from Bob)
    end
    A-->>B: audio + video, directly between the browsers
    B-->>A: audio + video, directly between the browsers
```

- **The person already in the room always makes the offer, and the newcomer only answers.** If both sides could
  offer, they might do it at the same moment and the two offers would collide. With one fixed offerer per pair,
  that can't happen, even when several people join at once.
- **The server forwards signaling messages without reading them.** Each message says who it's for (`to`). The
  server sends it to that socket and adds `from`.
- **ICE candidates are sent as soon as the browser finds them** ("trickle ICE"), so connecting doesn't wait for every
  network path to be discovered. A candidate can arrive before the offer or answer has been fully applied. That's
  safe, because Socket.IO keeps messages in order and the browser queues `addIceCandidate` until
  `setRemoteDescription` is done.

### Room management and state sync

The server keeps the room state in one place: `roomId → Map(socketId → { audio, video })`. Clients keep their own
copy in sync. They get a **snapshot** when they join, then **incremental events**:

| Event            | Direction                        | What happens                                                                  |
| ---------------- | -------------------------------- | ----------------------------------------------------------------------------- |
| `join-room`      | client → server                  | Server checks capacity (4) and adds the socket to the room                     |
| `room-state`     | server → newcomer                | Snapshot: who is already here, and their mic/camera state                     |
| `user-joined`    | server → everyone else           | Each of them **creates an `RTCPeerConnection` and sends an offer**             |
| `media-state`    | client → server → everyone else  | Mute / camera change. Others show or hide the badges                           |
| `leave-room`     | client → server                  | Clean leave: the user clicked **Leave call**                                   |
| `disconnect`     | built into Socket.IO             | Ungraceful leave: tab closed, browser crashed, network gone                    |
| `user-left`      | server → everyone else           | Each of them **closes that connection and removes the tile**                   |
| `room-full`      | server → client                  | A 5th person is turned away (and their camera is released)                     |
| `offer`, `answer`, `ice-candidate` | client → server → one client | Relayed unchanged, as described above                             |

On each client the connections live in a `Map` of peer ID → `RTCPeerConnection`. What the UI shows lives in a
separate React state `Map` of peer ID → `{ stream, connectionState, audio, video }`. A new entry appears on
`room-state` or `user-joined`, and the entry is torn down on `user-left`. The video grid renders one tile per entry,
so it re-renders by itself as people come and go.

**Leaving.** **Leave call** navigates away, so the call component unmounts. The hook's cleanup then sends
`leave-room`, disconnects the socket, closes every peer connection and stops the camera. If the tab is closed
or crashes instead, the WebSocket closes and the server gets `disconnect`. Both paths go through the same
`leaveRoom()` function, so the others get `user-left` either way. If the network silently drops without closing the
socket, Socket.IO's heartbeat notices within about 45 seconds by default. Until then, that participant's tile shows
**Disconnected**, from WebRTC's own connection state.

## Which code backs which resume bullet

| Resume bullet | Where it lives |
| --- | --- |
| **1. Implemented WebRTC peer-connection workflows for direct audio and video communication between participants** | [`useWebRTC.js`](client/src/hooks/useWebRTC.js): camera and mic via `getUserMedia` ([L97](client/src/hooks/useWebRTC.js#L97)); `createPeerConnection` adds tracks, sends ICE candidates, receives remote tracks, tracks `connectionState` ([L50–76](client/src/hooks/useWebRTC.js#L50-L76)); offer ([L135–141](client/src/hooks/useWebRTC.js#L135-L141)); answer ([L155–161](client/src/hooks/useWebRTC.js#L155-L161), [L164–166](client/src/hooks/useWebRTC.js#L164-L166)); incoming ICE candidates ([L176–184](client/src/hooks/useWebRTC.js#L176-L184)); mute and camera off with `track.enabled` ([L203–217](client/src/hooks/useWebRTC.js#L203-L217)). [`VideoTile.jsx`](client/src/components/VideoTile.jsx) attaches each stream to a `<video>` through a ref. |
| **2. Developed Socket.IO signaling handlers for exchanging connection metadata and coordinating peer discovery** | [`server/index.js`](server/index.js): `offer` / `answer` / `ice-candidate` relay ([L93–103](server/index.js#L93-L103)); peer discovery in `join-room`, which sends `room-state` to the newcomer and `user-joined` to the others ([L43–64](server/index.js#L43-L64)). Client side: the matching `socket.on(...)` handlers in [`useWebRTC.js`](client/src/hooks/useWebRTC.js#L113-L184). |
| **3. Implemented event-driven room management for participant join/leave events, signaling, and state synchronization** | Server: room state ([L24](server/index.js#L24)), join with a capacity check ([L43–64](server/index.js#L43-L64)), clean leave and ungraceful disconnect ([L70–75](server/index.js#L70-L75)) through one `leaveRoom()` ([L108–120](server/index.js#L108-L120)), mic/camera state sync ([L80–85](server/index.js#L80-L85)). Client: `room-state` snapshot ([L128–130](client/src/hooks/useWebRTC.js#L128-L130)), connection set up on `user-joined` ([L135–141](client/src/hooks/useWebRTC.js#L135-L141)), torn down on `user-left` ([L144](client/src/hooks/useWebRTC.js#L144), [`removePeer` L79–87](client/src/hooks/useWebRTC.js#L79-L87)), `media-state` ([L147](client/src/hooks/useWebRTC.js#L147)), leave on unmount ([L191–198](client/src/hooks/useWebRTC.js#L191-L198)), and the grid that renders the `peers` Map ([`Call.jsx` L48](client/src/components/Call.jsx#L48)). |

## Why the demo runs on localhost

Browsers only allow camera and microphone access (`navigator.mediaDevices.getUserMedia`) on **secure pages**. That
means HTTPS, plus one exception for local development: `http://localhost`. If you open the dev server from another
device as `http://192.168.x.x:5173`, `navigator.mediaDevices` doesn't exist and the app shows an error instead. So
the demo runs on localhost, with several tabs standing in for several people.

Deploying it for real would need:

1. **HTTPS for the client.** Build it with `npm run build` and serve `client/dist` from any static host with HTTPS.
2. **HTTPS for the signaling server.** Socket.IO then connects over `wss://`. Point the client at it with
   `VITE_SIGNALING_SERVER_URL=https://...` at build time, and restrict the server's CORS `origin` to the client's
   domain instead of `*`.
3. **A TURN server.** STUN (already configured) lets most peers find a direct route. Some networks, such as strict
   corporate firewalls, block direct connections, and then media has to be relayed through a TURN server, for example
   coturn or a hosted one.

## A Chrome quirk

Chrome starts its WebRTC engine the first time a page creates an `RTCPeerConnection`. On my laptop that froze the page
for about **2.6 seconds**; later connections take a few milliseconds. Without a workaround, the first person to join
sat in "Connecting…" while the other tab was frozen. So the join screen creates and closes one throwaway connection
([`Room.jsx`](client/src/pages/Room.jsx#L9-L15)), and the pause happens before anyone is waiting for it.

## Known limitations

- **Up to 4 people**, because of the mesh design (see above).
- **No TURN server**, so peers on restrictive networks may not connect.
- **No accounts or names.** Anyone with the link can join, and participants show up as "Guest" plus a short ID. The
  server also doesn't check that the `to` of a relayed message is in the sender's room.
- **Room state lives in memory.** Restarting the server forgets every room. Clients reconnect and rejoin
  automatically, but tiles for people who never come back stay until the page is reloaded.

## Project structure

```
server/
  index.js                    Express + Socket.IO: room state, join/leave, signaling relay
client/
  src/
    hooks/useWebRTC.js        getUserMedia, one RTCPeerConnection per participant, Socket.IO events
    pages/Home.jsx            start or join a room
    pages/Room.jsx            "Join call" screen, then the call
    components/Call.jsx       header, video grid, controls
    components/VideoTile.jsx  one participant: video, badges, connection status
    components/Controls.jsx   mute, camera, leave
    components/ConnectionStatus.jsx
docs/screenshots/             images used in this README
```

The screenshots were taken with Chrome's built-in fake camera, which explains the green test pattern.

| Home | Three people |
| --- | --- |
| ![Home page](docs/screenshots/home.png) | ![A call with three people](docs/screenshots/call-3-people.png) |
