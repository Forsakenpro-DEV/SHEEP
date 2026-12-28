# S.H.E.E.P

VR horror game in the browser. Open the page in the Quest browser and press **Enter VR**, or press **Play with mouse** on a computer.

**In VR:** swing your arms and push off the floor to move. A or X goes to The Pen, B or Y back to the start, the right stick turns. In The Pen, touch SELECT to be MAW, spawn a dummy, squeeze to grab it with both hands and pull it apart.

**Mouse:** WASD, Space, left and right click are your two hands, F throws, P goes to The Pen, R back to the start, Esc pauses.

Static files, no build step. It needs https (or localhost) for VR.

Self test, from the browser console on a local copy: `(await import('./test.js')).run()`. `fakexr.js` is a made-up headset for trying Enter VR without one.

Uses [three.js](https://threejs.org) (MIT) and [Rapier](https://rapier.rs) (Apache 2.0). Sounds are CC0, listed in CREDITS.txt.
