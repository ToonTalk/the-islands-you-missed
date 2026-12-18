# THE ISLANDS YOU MISSED | a pocket instrument for BBC micro:bit V2
#
# Start flat. Press B to drop a pebble. Tap A once, then B again.
# The new dot closes the gap between two channels. Listen for the split.
#
# Tilt to move the blinking cursor. A toggles a channel. Hold A and
# tilt to draw a stroke, or start on an existing channel to erase it.
# B plays from the cursor, nearest island first. Press B again to stop.
# Tap the gold logo to exchange land and water. Hold it to clear.
# Reset restores the opening map. Everything happens in memory.

from microbit import (Image, accelerometer, button_a, button_b, display,
                      pin_logo, running_time, set_volume, sleep, speaker)
import audio

# A set bit is a drawn channel. Islands live in the spaces between.
ALL = (1 << 25) - 1
OPENING = (1 << 2) | (1 << 7) | (1 << 17) | (1 << 22)
NOTES = (294, 330, 370, 440, 494, 587, 659, 740, 880, 988, 1175, 1319, 1480)


def neighbours(i):
    # No diagonal shortcuts across a line, or around the edge of the board.
    mask = 0
    if i % 5:
        mask |= 1 << (i - 1)
    if i % 5 < 4:
        mask |= 1 << (i + 1)
    if i >= 5:
        mask |= 1 << (i - 5)
    if i < 20:
        mask |= 1 << (i + 5)
    return mask


LINKS = tuple(neighbours(i) for i in range(25))


def nearest(land, drop):
    best = 10
    for i in range(25):
        if land & (1 << i):
            d = abs(i % 5 - drop % 5) + abs(i // 5 - drop // 5)
            if d < best:
                start = i
                best = d
    return start


def score(ink, drop):
    # Breadth-first search is also the instrument's clock. All the cells
    # the ripple reaches together light up together and sound one note.
    land = ALL ^ ink
    song = []
    while land:
        front = 1 << nearest(land, drop)
        phrase = []
        while front:
            land ^= front
            spread = width = 0
            for i in range(25):
                if front & (1 << i):
                    if width == 0:
                        crest = i       # topmost, then leftmost, plays
                    width += 1
                    spread |= LINKS[i]
            following = spread & land
            # D major pentatonic. North climbs two steps, east climbs one.
            degree = 2 * (4 - crest // 5) + crest % 5
            ticks = 2 + min(3, width - 1)
            if not following:
                ticks += 1
            phrase.append((front, crest, NOTES[degree], 85 * ticks))
            front = following
        song.append(phrase)
    return song


def axis(value, old):
    # Five absolute positions with hysteresis to keep a resting hand steady.
    limits = (-510, -190, 190, 510)
    if old < 4 and value > limits[old] + 32:
        return old + 1
    if old > 0 and value < limits[old - 1] - 32:
        return old - 1
    return old


def move(i, x, y):
    # Take one orthogonal step so even a fast diagonal stroke stays solid.
    dx = axis(x, i % 5) - i % 5
    dy = axis(y, i // 5) - i // 5
    if not dy or (dx and abs(x) >= abs(y)):
        return i + dx
    return i + dy * 5


def pluck(hz, span, accent):
    # A tiny descending attack followed by a triangle-wave decay.
    note = audio.SoundEffect(freq_start=hz + hz // 64, freq_end=hz,
                             duration=span - 24, vol_start=240 if accent else 185,
                             vol_end=0, waveform=audio.SoundEffect.WAVEFORM_TRIANGLE,
                             shape=audio.SoundEffect.SHAPE_LINEAR)
    audio.play(note, wait=False, pin=None)


class Instrument:
    def __init__(self):
        self.ink = OPENING
        self.cursor = 12
        self.x = self.y = 0
        self.a = self.b = self.drawing = False
        self.touch = -1
        self.step_at = self.reveal = 0
        self.song = None
        self.frame = Image(5, 5)
        self.last = None

    def show(self, dim, level, wave=0, dot=-1, light=0):
        # Rebuild a frame only when its contents change.
        view = (dim, level, wave, dot, light)
        if view == self.last:
            return
        self.last = view
        for i in range(25):
            bit = 1 << i
            value = level if dim & bit else 0
            if wave & bit:
                value = 6
            if i == dot:
                value = light
            self.frame.set_pixel(i % 5, i // 5, value)
        display.show(self.frame)

    def stop(self):
        if self.song is not None:
            audio.stop()
            self.song = None

    def play(self, now):
        self.song = score(self.ink, self.cursor)
        self.part = self.beat = self.glow = 0
        self.due = now

    def sound(self, now):
        if now < self.due:
            return
        if not self.song:
            # No land left. Let the entire map blink once in silence.
            if self.part == 0:
                self.show(ALL, 1)
                self.part = 1
                self.due = now + 260
            else:
                self.song = None
                self.show(ALL, 4)
            return
        if self.part == len(self.song):
            self.song = None
            self.show(self.ink, 4)
            return
        phrase = self.song[self.part]
        if self.beat == len(phrase):
            # Reveal the whole island before beginning the next one.
            self.show(self.glow, 4)
            self.part += 1
            self.beat = self.glow = 0
            self.due = now + 255
            return
        wave, crest, hz, span = phrase[self.beat]
        self.show(self.glow, 1, wave, crest, 9)
        pluck(hz, span, self.beat == 0)
        self.glow |= wave
        self.due = now + span
        self.beat += 1

    def logo(self, now, down):
        if down:
            if self.touch < 0:
                self.stop()
                self.touch = now
            elapsed = now - self.touch
            if elapsed >= 1100:
                self.ink = 0
                self.show(0, 0, 0, self.cursor, 6)
            elif elapsed >= 300:
                # A rising tide previews the clear gesture.
                rows = 1 + (elapsed - 300) // 160
                self.show(self.ink, 2, ALL ^ ((1 << (25 - rows * 5)) - 1))
            else:
                self.show(self.ink, 4)
            return True
        if self.touch >= 0:
            if now - self.touch < 1100:
                self.ink ^= ALL
            else:
                self.ink = 0
            self.touch = -1
            self.reveal = now + 480
        return False

    def tick(self, now, x, y, a, b, touch):
        pressed_a, pressed_b = a and not self.a, b and not self.b
        self.a, self.b = a, b
        self.x = (2 * self.x + x) // 3
        self.y = (2 * self.y + y) // 3
        if self.logo(now, touch):
            self.drawing = False
            return
        if pressed_b:
            self.drawing = False
            if self.song is None:
                self.play(now)
            else:
                self.stop()
        elif pressed_a:
            self.stop()
            self.drawing = True
            self.add = not (self.ink & (1 << self.cursor))
        if self.song is not None:
            self.sound(now)
            return

        if not a:
            self.drawing = False
        # On the button edge, act on exactly the point the player can see.
        if pressed_a:
            self.step_at = now + 95
        if now >= self.step_at:
            dest = move(self.cursor, self.x, self.y)
            if dest != self.cursor:
                self.cursor = dest
                self.step_at = now + 52
                self.reveal = 0
        bit = 1 << self.cursor
        if self.drawing:
            if self.add:
                self.ink |= bit
            else:
                self.ink &= ~bit
            self.reveal = now + 420
            self.show(self.ink, 4, 0, self.cursor, 9 if self.add else 1)
        elif now < self.reveal:
            self.show(self.ink, 4)
        else:
            base = 4 if self.ink & bit else 0
            pulse = (9, 9, 9, 7, 5, base, base, base, base, base)[(now // 85) % 10]
            self.show(self.ink, 4, 0, self.cursor, pulse)


def main():
    speaker.on()
    set_volume(154)
    instrument = Instrument()
    print("The Islands You Missed | ready")
    while True:
        x, y, _ = accelerometer.get_values()
        instrument.tick(running_time(), x, y, button_a.is_pressed(),
                        button_b.is_pressed(), pin_logo.is_touched())
        sleep(15)


main()
