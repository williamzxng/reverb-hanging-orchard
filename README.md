# REVERB · Hanging Orchard

**[Play the game ↗](https://reverb-hanging-orchard.williamzxng.chatgpt.site/)**  ·  [Your first parry](#your-first-parry)  ·  [Making of](docs/making-of.md)  ·  [Gallery](docs/gallery.md)  ·  [Run locally](#run-locally)

REVERB is a single boss fight on a flooded railway. You play as Reed, a mechanical duellist with a sword and a red scarf. At the far end of the tracks, the Sump King is starting to wake up.

Watch his three red lenses. They tell you when to raise your blade.

[![Reed runs up the flooded track towards the Sump King under the broken station roof](docs/images/approach.jpg)](https://reverb-hanging-orchard.williamzxng.chatgpt.site/)

Play in your browser with a keyboard, mouse or touchscreen. You can also [watch the duel with sound](https://reverb-hanging-orchard.williamzxng.chatgpt.site/showcase/#duel) and open any frame in 3D.

## Your first parry

Hold **W** or push the stick forward. Keep moving as the King wakes up. Let go when the small white targeting ring appears. The camera follows him into the air. Wait for the flash.

<table>
  <tr>
    <th width="33%" align="left">1. Read the eyes</th>
    <th width="33%" align="left">2. Parry</th>
    <th width="33%" align="left">3. Counter</th>
  </tr>
  <tr>
    <td><a href="https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=354&amp;orbit"><img src="docs/images/flare.jpg" alt="A red streak crosses the King’s lenses as he dives towards Reed"></a></td>
    <td><a href="https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=372&amp;orbit"><img src="docs/images/deflection.jpg" alt="Sparks spread from the point where Reed catches the descending arm"></a></td>
    <td><a href="https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=396&amp;orbit"><img src="docs/images/counter.jpg" alt="Reed cuts back across the King as the landing hand hits the track"></a></td>
  </tr>
  <tr valign="top">
    <td>Listen for a short mechanical intake. The red flare reaches its brightest just before the hand comes down.</td>
    <td>Tap <strong>K</strong> or <strong>Parry</strong> as the flare starts to fade. A clean deflection rings out and restores some of your blue guard bar.</td>
    <td>Tap <strong>J</strong> or <strong>Strike</strong> while the King is still recovering. Watch his free hand before going in for a second hit.</td>
  </tr>
</table>

Select any picture above to orbit that moment. To try the timing yourself, press **T** at the start or choose **Pause → Watch duel from start**. Move or attack to take over the replay.

## From concept art to a playable fight

The first guardian was so tall that a camera behind Reed would have given you a great view of its ankles. Eight rounds of concept art brought the fight down to a scale where you can see the King’s eyes, the incoming hand and the ground you have left to dodge.

<table>
  <tr>
    <th width="50%" align="left">Character concept · Round 6</th>
    <th width="50%" align="left">The two Three.js models</th>
  </tr>
  <tr>
    <td><img src="docs/images/characters.jpg" alt="Character study of Reed and the Sump King shown side by side"></td>
    <td><img src="docs/images/lineup.webp" alt="The working 3D rigs posed together, showing the King’s long arms and Reed’s scarf"></td>
  </tr>
</table>

The character designs came from round six and the [autumn railway](docs/images/orchard.jpg) from round seven. Four views of each machine helped place the joints. The browser builds the armour around those joints in JavaScript. The King’s shoulder plates swing clear of his arms when he reaches down, and Reed’s scarf keeps travelling after his body stops.

[Compare the drawings and rigs](https://reverb-hanging-orchard.williamzxng.chatgpt.site/showcase/#models) · [See the first playable build beside the finished game](https://reverb-hanging-orchard.williamzxng.chatgpt.site/showcase/#builds)

## Playing on desktop and mobile

| Action | Keyboard or mouse | Touch |
| --- | --- | --- |
| Move around the King | WASD or arrow keys | Drag the stick |
| Strike | J or left click | Tap Strike |
| Charge a cut | Hold J or left mouse, then release | Hold Strike, then release |
| Parry or guard | Tap or hold K or right mouse | Tap or hold Parry |
| Roll | Space | Roll |
| Jump and cut in the air | Q, then J | Jump, then Strike |
| Repair | E | Heal |
| Pause or restart | Esc or R | Pause or Pause → Restart |

**Guard** absorbs a blow at the cost of the blue bar. If it runs out, Reed staggers. **Parry** just before impact to recover guard and build pressure on the King. When the gold bar fills, hold **Strike** until the hilt flashes, then let go.

On a slower device, try **Pause → Graphics → Adaptive**. The same menu has controls for rain, camera movement and flashes.

## How it works

A fully charged cut takes five frames to land at 60 frames per second. You can follow that one swing all the way from a button release to the reflection in the water.

<table>
  <tr>
    <th width="33%" align="left">Frame 664 · Hold</th>
    <th width="33%" align="left">Frame 679 · Contact</th>
    <th width="33%" align="left">Frame 690 · Follow-through</th>
  </tr>
  <tr>
    <td><a href="https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=664&amp;orbit"><img src="docs/images/charged.jpg" alt="The hilt flashes while Reed holds the charge low at his hip"></a></td>
    <td><a href="https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=679&amp;orbit"><img src="docs/images/release.jpg" alt="A bright impact sits on the King’s armour at the end of the draw"></a></td>
    <td><a href="https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=690&amp;orbit"><img src="docs/images/follow.jpg" alt="The edge clears the King and the curved trail hangs in the air"></a></td>
  </tr>
</table>

- **Timing.** The [replay](src/replay.js) releases Strike on [frame 674](https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=674). The [combat simulation](src/duel.js) runs at 120 steps per second. Ten steps later, it checks whether the cut connects.
- **Animation.** Once a hit counts, the [contact solver](src/edge-contact.js) finds the closest part of the curved blade to the armour and adjusts the pose. Orbit the hit from the side to see where the sparks start.
- **Rendering.** Three.js sends the scene to the GPU through WebGL 2. A [second camera](src/reflections.js) draws a lower-resolution view of the same pose for the puddles. A [shader](src/paving.js) breaks up that reflection with ripples.
- **Sound.** [Web Audio](src/audio.js) layers short recordings of metal with synthesised resonances. A blade turned aside by the King’s palm has a lower knock than a successful parry.

[Go deeper into modelling, animation, combat and browser rendering](docs/making-of.md) · [Browse the artwork and build history](docs/gallery.md)

## Run locally

Install [Node.js](https://nodejs.org/) 22.12 or newer and use a browser with WebGL 2 and hardware acceleration enabled.

Download and unzip the [source code](https://github.com/williamzxng/reverb-hanging-orchard/archive/refs/heads/main.zip), or clone the repository. Open a terminal in the project folder and run

```sh
npm ci
npm run dev
```

Open the local address printed in the terminal. Press **Ctrl+C** to stop the server.

Use `npm test` for the automated tests and `npm run build` to create the web build in `dist/`. Run `npm run preview` to try it. The build also produces **`dist/REVERB.html`**, a single file you can move to another computer and play offline.

[Testing and frame inspection](docs/making-of.md#checking-the-fight) · [Report a problem or suggest a feature](https://github.com/williamzxng/reverb-hanging-orchard/issues)

## Credits

Created by [William Zeng](https://github.com/williamzxng) with Codex. Built with [Three.js](https://threejs.org/), [meshoptimizer](https://github.com/zeux/meshoptimizer) and [Vite](https://vite.dev/).

The sound effects use [CC0 recordings](docs/foley-credits.txt) by Jan Schupke, StarNinjas, rubberduck and Iwan Gabovitch from OpenGameArt.
