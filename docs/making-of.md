# Making REVERB

**[Play ↗](https://reverb-hanging-orchard.williamzxng.chatgpt.site/)** · [Gallery](gallery.md) · [Check the fight](#checking-the-fight) · [Back to the README](../README.md)

[Open the charged hit](https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=679&orbit) and drag around to the side. Look at the gap between Reed’s blade and the Sump King’s leg. From the gameplay camera, a shower of sparks can hide a sword that falls short. From here you can see exactly where the edge lands.

That camera became one of the most useful tools for building the game.

## Finding the distance

![An early study of a small fighter dwarfed by a guardian at a flooded turbine](images/drowned-turbine.jpg)

The first idea was a small swordsman facing a machine the size of a building. That composition worked in a wide painting. Move the camera behind the swordsman and the most important part of the fight disappears above the frame. How do you time a parry against a hand you can’t see?

The answer came in two parts. The King grew longer arms and folded down over narrow legs. His face moved close to the line of the incoming strike. The arena became an elevated railway, with a stranded carriage on one side and a tree on the other. You can judge the scale from the train and the distance from the rails.

| Character direction · Round 6 | Environment direction · Round 7 |
| --- | --- |
| ![Reed’s narrow white silhouette against the King’s broad, low shell](images/characters.jpg) | ![The hanging carriage and the tree frame a clear strip of railway](images/orchard.jpg) |

The [concept gallery](https://reverb-hanging-orchard.williamzxng.chatgpt.site/showcase/#concepts) covers eight rounds of AI-generated artwork and the final model sheets. Once the designs were settled, the first playable version put the fight on a flat track against a painted background. That made it possible to try the opening leap before building the valley.

The work was split between Codex agents covering combat, animation, the environment and sound. A shared input recording gave each pass the same starting conditions. If the new lighting buried the warning in the rain, it was possible to go straight back to the same leap and compare it.

## Building the machines in JavaScript

The browser constructs both characters from code. A joint is a Three.js group with a position and orientation. Parts built relative to that joint inherit its movement. Turn a forearm and the wrist comes with it. Turn the wrist and the forearm stays put.

| Reed’s grip | The King’s palm |
| --- | --- |
| ![A close view of Reed’s articulated glove around the hilt](images/grip.webp) | ![The Sump King’s palm and individual finger assemblies](images/palm.webp) |

**Reed.** The four-view sheet established the helmet profile, exposed spine and places where the plates could overlap. The [model builder](../src/reed.js) creates shells, rods, cables and bearings. The [glove](../src/reed-glove.js) has a pivot at the centre of the closed fist. Fingers can open around that pivot while the sword and its contact markers keep a stable reference.

**The Sump King.** The [shell](../src/king-shell.js) starts with a series of cross-sections. Each gives the nose, crown and rear edge a slightly different height and reach. Joining those profiles produces the buckled sheet metal. A break between two sections separates the central pump cover from the shoulder guards. Watch the guards open as the [arm cylinders rotate](../src/king-motion.js) during a swing.

**How the arms find the grip.** The animator gives the hand a target and the elbow a preferred direction. With the shoulder position and lengths of the two arm segments, [inverse kinematics](../src/reed-motion.js) works backwards to place the elbow. Near full extension, a small change of hand position can cause a large change in elbow direction. Easing the last part of the reach and carrying the previous bend forward keeps the arm from flipping.

A useful failure showed up in the ready pose. The sword pointed out to the side even though the hand was correctly attached. The original pose had favoured a clear silhouette from behind, and a test was protecting that angle. The fix brought the grip forward and raised the tip. The separate guard pose still has room to absorb an incoming blow.

| Running in | Returning a cut | Clearing a sweep |
| --- | --- | --- |
| ![Reed and the red scarf seen from the side](images/reed-portrait.jpg) | ![Reed follows the blade through the rising draw](images/follow.jpg) | ![Reed attacks from above the King’s low swing](images/air.jpg) |

The [scarf, braid and sheath](../src/reed-cloth.js) follow the body with different amounts of delay. The scarf also responds to the [same wind](../src/air.js) that moves through the orchard. Look at the silhouette after a sudden stop. The feet settle while the ends of the scarf are still catching up.

## What the King knows

The King starts waking when the distance closes to 19.6 metres. He engages at 11.35 metres. That gap gives the machinery time to start up before the white targeting ring appears.

His [combat logic](../src/duel.js) chooses a leap at long range and sequences of attacks up close. Partway through takeoff, it stores a landing position. By then a sidestep can carry Reed away from the landing. Try moving early on one attempt and waiting until the King leaves the ground on the next.

The King can also catch an incoming sword. He needs a free hand, a frontal attack and time to react. He waits while a tap could still become a held draw. A fully charged release, an airborne cut or a counter gets past that catch.

| What to try | What the simulation checks |
| --- | --- |
| Tap Parry once | The initial deflection window lasts 183 milliseconds. A successful deflection restores up to 28 guard points. |
| Tap repeatedly | Another attempt within 420 milliseconds of the previous attempt shortens the window to 96 milliseconds. A successful parry clears that penalty. |
| Keep Parry down | After the deflection window closes, the raised blade can still block. Blocks spend guard. Lower the blade between attacks to recover faster. |
| Jump over a sweep | Reed has to be high enough when the arm reaches him. A jump can clear a low sweep and still leave him vulnerable to an overhead slam. |

The [red flare](../src/optics.js) uses time remaining until contact. With the default settings, it starts rising about 350 milliseconds before impact. The sound cue follows at 305 milliseconds. Anchoring both to impact keeps the warning useful when the King speeds up.

## Five frames to impact

Open [frame 674](https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=674). In the game’s console, enter `step 5`, then choose **Orbit**. You’ve just watched the quickest part of a fully charged cut.

| Replay frame | What happens |
| --- | --- |
| [623](https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=623&orbit) | The recorded player presses Strike. The first movement is shared with a normal attack. |
| [664](https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=664&orbit) | Reed has gathered the blade at his hip. The hilt lights up at full charge. |
| [674](https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=674&orbit) | The player releases the button. |
| [679](https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=679&orbit) | The cut hits the King’s left leg. The impact briefly holds both poses. |
| [690](https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=690&orbit) | The blade has swept through and its trail shows the arc of the swing. |

The [game loop](../src/main.js) collects elapsed time on each browser animation frame. It spends that time in steps of 1/120 second. At a steady 60 frames per second, two combat steps fit into one picture. A fully charged draw reaches contact in ten steps, about 83 milliseconds. The rest of the movement has its own timing so the wrist and shoulders can finish the cut.

There are two questions to answer at contact.

1. **Did it land?** The duel checks timing, range, evasion and defence. It commits the result before drawing either fighter.
2. **Where should the blade meet the armour?** The [contact solver](../src/edge-contact.js) samples the curved edge, rules out distant groups of triangles using bounding boxes and checks the remaining surfaces. Where possible, it uses another point along the edge before adjusting Reed’s pose. A visual adjustment cannot turn a miss into damage.

The [replay](../src/replay.js) stores player actions with frame numbers. Seeking resets the fight and runs those actions again. The [console](../src/console.js) skips intermediate GPU draws but still advances the poses, cloth and contact calculations. That’s why you can rotate a paused shot, inspect a wrist, then step into the next pose.

## Drawing a wet railway in a browser

![The King lifts off under the canopy, with the suspended train and mist beyond the track](images/gather.jpg)

**The ground rises.** The platform climbs 1.46 metres from the approach to the terrace. [One height profile](../src/grade.js) supplies the JavaScript used to place the fighters and the GLSL used to shade the track. This keeps the foot positions and puddles on the same slope.

**The puddles need another view.** A [mirror camera](../src/reflections.js) reflects the main camera across a plane that follows the incline. It renders each frame at a lower resolution and leaves out details such as falling leaves and individual raindrops. Reusing an old reflection would make it slide across the ramp as the camera moved. The [paving shader](../src/paving.js) mixes the reflected image into wet areas and distorts it around rain impacts and feet.

**Thousands of parts can share a draw call.** Each rigid vertex carries a joint number. The [vertex shader](../src/rig-batch.js) uses that number to pick a transformation matrix. Bolts, finger segments and armour can travel through the GPU together while following different joints. At build time, [meshoptimizer](../scripts/detail.mjs) produces simpler triangle lists for lower detail settings. The game loads them from `public/rig-lod.bin`.

**The browser has a budget.** High, Balanced and Performance change the number of pixels, shadow detail and post-processing. Adaptive watches frame times and adjusts [rendering quality](../src/render.js). The same combat clock runs at every setting.

## Giving the hits weight

The [sound system](../src/foley.js) prepares small buffers from recorded metal impacts and synthetic resonances. The [King’s motor](../src/king-voice.js) changes as he loads up for a strike. The [blade and armour](../src/duel-voices.js) produce different sounds for a deflection and a caught sword.

The ending is easiest to hear with your eyes closed. A palm hits the track, then the knees, then the hull. The simulation triggers [each sound](../src/king-fall.js) separately as the joints give way. [Compare the two mixes](https://reverb-hanging-orchard.williamzxng.chatgpt.site/showcase/#sound) and listen for how long the metal rings between impacts.

## Checking the fight

After [installing the project](../README.md#run-locally), run

```sh
npm test
npm run contacts
npm run build
npm run playtest -- --no-captures
```

The first two commands run in Node.js. The browser playtest requires Google Chrome and opens the newly built offline file. It covers mouse, keyboard, emulated touch, replay takeover, rotation, photo mode, victory and defeat.

The [contact audit](../scripts/contact-audit.mjs) uses an independent [geometry probe](../scripts/armor-probe.mjs). The winning replay contains 14 strikes, eight deflections, two catches by the King and one held block. At 30, 60 and 120 Hz, all 75 measured blade gaps rounded to 0 mm. The largest measured spark offset was 7 mm. Those numbers describe the sampled contacts in this replay. They don’t cover every angle a player can create.

To inspect an awkward case, open [the simultaneous hit](https://reverb-hanging-orchard.williamzxng.chatgpt.site/?cue=trade&orbit). Reed’s descending cut and the King’s slam land on the same simulation step. Look for both points of contact.

The repository includes the game, tests, production scripts and selected artwork. Some production scripts use local material outside the repository. Recreating the comparison films, review page and evolution reel requires archived builds and master captures. You can [browse the finished comparisons](https://reverb-hanging-orchard.williamzxng.chatgpt.site/showcase/) online.

[Play REVERB](https://reverb-hanging-orchard.williamzxng.chatgpt.site/) · [Gallery](gallery.md) · [Back to the README](../README.md)
