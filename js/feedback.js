// Sounds, vibration and keeping the screen on.
import { settings } from './store.js';

const VIBRATION = { guessed: 40, skipped: 15, timeUp: [60, 60, 60], win: [40, 60, 40, 60, 80] };
const buffers = {};
let audio;
let wakeLock;

/** Phones allow sound only after a tap, so this is called from the button that starts a game. */
export function prepareSounds() {
  if (!window.AudioContext) return;
  audio ??= new AudioContext();
  audio.resume();
  for (const name of ['guessed', 'skipped', 'tick', 'timeUp', 'win']) {
    if (buffers[name]) continue;
    buffers[name] = fetch(`sounds/${name}.wav`)
      .then((response) => response.arrayBuffer())
      .then((data) => audio.decodeAudioData(data))
      .catch(() => { delete buffers[name]; });
  }
}

export async function play(event) {
  if (settings.isVibrationOn && VIBRATION[event]) navigator.vibrate?.(VIBRATION[event]);
  if (!settings.isSoundOn || !audio) return;
  // A phone call or another app can stop the sound.
  if (audio.state !== 'running') audio.resume();
  const buffer = await buffers[event];
  if (!buffer) return;
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.connect(audio.destination);
  source.start();
}

/** The screen must not lock while a child is thinking. */
export async function keepScreenOn(isOn) {
  try {
    if (isOn) wakeLock = await navigator.wakeLock?.request('screen');
    else await wakeLock?.release();
  } catch {
    // Low battery or an old browser: the screen locks as usual.
  }
}
