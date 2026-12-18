# The Islands You Missed

Draw a channel of light on a BBC micro:bit V2. Each island of unlit squares plays a phrase. The shape of the island decides the tune.

**[Play in the browser](https://toontalk.github.io/the-islands-you-missed/)** · [How to play](https://toontalk.github.io/the-islands-you-missed/guide.html) · [Download the V2 HEX](https://toontalk.github.io/the-islands-you-missed/The-Islands-You-Missed.hex)

On the opening map, play once with **B**, press **A** in the centre and play again. One extra light splits the island. Listen for the gap between the two phrases.

| Action | Simulator | micro:bit V2 |
| --- | --- | --- |
| Move the starting point | Arrow keys | Tilt |
| Draw or erase | Click, tap, drag or hold A and move | Press A or hold it while tilting |
| Play or stop | Play button or B | B |
| Swap land and water | Invert, I or tap the logo | Tap the gold logo |
| Clear | Hold the logo or press C | Hold the gold logo |
| Restore the opening | Reset or R | Press reset on the back |

## Run it

Open `index.html` locally or serve this folder as a static website. The simulator uses Web Audio, and all its assets are included. No build step or account is needed.

## Install on a micro:bit V2

Back up your program and saved data first. Installation can erase the files on the board. Connect the micro:bit with a USB data cable.

* **Direct install.** Open the [live site](https://toontalk.github.io/the-islands-you-missed/) in Chrome or Edge. Click **Install on micro:bit**, then **Choose board & install**. Select your board and click **Connect**. Keep it connected until the page says **Installed!**
* **Manual install.** Choose **Download HEX** and copy `The-Islands-You-Missed.hex` to the MICROBIT drive. Let the transfer finish.

Both methods use the same file. It includes `main.py` and [micro:bit MicroPython 2.1.2](https://github.com/microbit-foundation/micropython-microbit-v2/releases/tag/v2.1.2). To modify the program, open `main.py` in the [micro:bit Python Editor](https://python.microbit.org/).

The site bundles the USB entry point of the [Foundation’s connection library](https://microbit-foundation.github.io/microbit-connection/) v1.0.3, with licence notices in the bundle. The browser verifies the HEX file’s SHA-256 digest before requesting USB access. When publishing a new HEX, also update `sha256` in `install.js`. The direct installer runs on HTTPS or localhost and checks for V2 before flashing.

## How the music works

`score.js` and `main.py` perform the same breadth-first traversal. Starting from the closest unlit cell, a ripple spreads through edge-sharing neighbours. Each front produces one note. The topmost, then leftmost, cell chooses its pitch in D major pentatonic. The number of newly reached cells determines the duration. Each island ends with a pause of 255 ms.

The simulator synthesises a decaying triangle wave. The physical board has its own speaker and audio engine, so the timbre will differ.

The page uses [Jersey 10](assets/jersey-license.txt) and [DM Sans](assets/dm-sans-license.txt) under the SIL Open Font License.
