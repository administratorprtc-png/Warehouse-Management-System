/**
 * Audio feedback generator using custom MP3 file with Web Audio API fallback.
 */

// Cache instance Audio agar responsif dan instan tanpa delay loading
let scannerAudio: HTMLAudioElement | null = null

function getScannerAudio(): HTMLAudioElement {
  if (!scannerAudio) {
    scannerAudio = new Audio('/scanner-sound.mp3')
    scannerAudio.preload = 'auto'
  }
  return scannerAudio
}

let audioCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  try {
    if (!audioCtx) {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (AudioContextClass) {
        audioCtx = new AudioContextClass()
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume()
    }
    return audioCtx
  } catch {
    return null
  }
}

/**
 * Mainkan suara scanner fisik dari file Scanner Sound.mp3.
 * Jika browser memblokir atau file belum siap, fallback ke synthesized Web Audio beep.
 */
export function playSuccessBeep() {
  try {
    const audio = getScannerAudio()
    audio.currentTime = 0
    const playPromise = audio.play()
    if (playPromise !== undefined) {
      playPromise.catch(() => {
        // Fallback jika diblokir policy autoplay browser sebelum ada klik
        playSynthesizedSuccessBeep()
      })
    }
  } catch {
    playSynthesizedSuccessBeep()
  }
}

function playSynthesizedSuccessBeep() {
  const ctx = getAudioContext()
  if (!ctx) return

  try {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(900, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(1400, ctx.currentTime + 0.08)

    gain.gain.setValueAtTime(0.25, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.08)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(ctx.currentTime)
    osc.stop(ctx.currentTime + 0.09)
  } catch {
    // Ignore error
  }
}

/** Double buzz for duplicate scan warning */
export function playDuplicateBuzz() {
  const ctx = getAudioContext()
  if (!ctx) return

  try {
    const now = ctx.currentTime
    // Pulse 1
    const osc1 = ctx.createOscillator()
    const gain1 = ctx.createGain()
    osc1.type = 'sawtooth'
    osc1.frequency.setValueAtTime(160, now)
    gain1.gain.setValueAtTime(0.3, now)
    gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.1)
    osc1.connect(gain1)
    gain1.connect(ctx.destination)
    osc1.start(now)
    osc1.stop(now + 0.1)

    // Pulse 2
    const osc2 = ctx.createOscillator()
    const gain2 = ctx.createGain()
    osc2.type = 'sawtooth'
    osc2.frequency.setValueAtTime(160, now + 0.13)
    gain2.gain.setValueAtTime(0.3, now + 0.13)
    gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.23)
    osc2.connect(gain2)
    gain2.connect(ctx.destination)
    osc2.start(now + 0.13)
    osc2.stop(now + 0.24)
  } catch {
    // Ignore audio errors
  }
}

/** Low descending error tone */
export function playErrorTone() {
  const ctx = getAudioContext()
  if (!ctx) return

  try {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'triangle'
    osc.frequency.setValueAtTime(320, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.2)

    gain.gain.setValueAtTime(0.3, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(ctx.currentTime)
    osc.stop(ctx.currentTime + 0.21)
  } catch {
    // Ignore audio errors
  }
}
