# S.H.E.E.P

VR horror game in the browser. Open the page in the Quest browser and press **Enter VR**, or press **Play with mouse** on a computer.

**In VR:** swing your arms and push off the floor to move. The right stick turns. The Pen is upstairs. There, touch SELECT to be MAW or MARROW, spawn a dummy, squeeze to grab it with both hands and pull it apart.

**Mouse:** WASD, Space, left and right click are your two hands, scroll while holding a sheep to pick what the other hand grabs, F throws, hold E to grow spears and press E to pull one out, P goes to The Pen, R back to the start, Esc pauses.

**Together:** press **Host a room** and give the four letters (or the link) to your friends, who type them in and press **Join**. Up to 8 players. The host has to stay: when the host leaves, the room closes. Touch the map on the board in The Fold to vote. One player becomes the monster they picked in the monster hall, the others have 4 minutes to survive. Alone, a vote gives you dummies to hunt.

Players connect straight to each other, so they can see each other's IP address: play with people you know. There is no relay server, so some networks cannot connect. There is no voice chat.

Static files, no build step. It needs https (or localhost) for VR.

Self test, from the browser console on a local copy: `(await import('./test.js')).run()`. `together.js` keeps several pages playing together for tests. `fakexr.js` is a made-up headset for trying Enter VR without one.

Uses [three.js](https://threejs.org) (MIT), [Rapier](https://rapier.rs) (Apache 2.0), [Trystero](https://trystero.dev) (MIT) and [noble-secp256k1](https://github.com/paulmillr/noble-secp256k1) (MIT). The farm's sky is Kloppenheim 02 from [Poly Haven](https://polyhaven.com/a/kloppenheim_02) (CC0), darkened. Sounds are CC0, listed in CREDITS.txt.
