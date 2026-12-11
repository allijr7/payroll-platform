// No look-alike characters (0 O 1 l I), so a password read out loud or typed from a screen survives
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

// A uniformly random whole number from 0 to max-1, from the browser's secure random source.
// Plain "random % max" would favour the first few characters; throwing away the uneven tail avoids that.
export function secureRandomInt(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max
  const buffer = new Uint32Array(1)
  let value: number
  do {
    globalThis.crypto.getRandomValues(buffer)
    value = buffer[0]!
  } while (value >= limit)
  return value % max
}

export function generatePassword(length = 16, randomInt: (max: number) => number = secureRandomInt): string {
  return Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
}
