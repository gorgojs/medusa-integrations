import { randomBytes } from "crypto"

/**
 * ULID (https://github.com/ulid/spec): 48 bits of milliseconds, then 80 random bits, in Crockford
 * base32. Ids sort the way events happened, so the newest-first order and the read cursor are just
 * the id, and an event is found by id without scanning the storage: its time is in the id.
 *
 * Monotonic within the process: two ids in the same millisecond differ by one in the random part,
 * so events written in one millisecond keep their order.
 */

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
const TIME_LENGTH = 10
const RANDOM_LENGTH = 16
const MAX_TIME = 2 ** 48 - 1

let lastTime = -1
let lastRandom: number[] = []

function encodeTime(time: number): string {
  let out = ""
  let t = time
  for (let i = 0; i < TIME_LENGTH; i++) {
    out = ALPHABET[t % 32] + out
    t = Math.floor(t / 32)
  }
  return out
}

function freshRandom(): number[] {
  const bytes = randomBytes(RANDOM_LENGTH)
  return [...bytes].map((b) => b % 32)
}

/** Adds one to the random part; on overflow (practically never) starts a fresh one. */
function increment(random: number[]): number[] {
  const next = [...random]
  for (let i = next.length - 1; i >= 0; i--) {
    if (next[i] < 31) {
      next[i] += 1
      return next
    }
    next[i] = 0
  }
  return freshRandom()
}

export function ulid(time: number = Date.now()): string {
  const t = Math.max(0, Math.min(MAX_TIME, Math.floor(time)))
  if (t <= lastTime) {
    lastRandom = increment(lastRandom)
  } else {
    lastTime = t
    lastRandom = freshRandom()
  }
  // A time from the past (an event with an explicit `time`) keeps its own millisecond prefix and
  // borrows the incremented random part, which is still unique.
  return encodeTime(t) + lastRandom.map((n) => ALPHABET[n]).join("")
}

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/

export function isUlid(value: string): boolean {
  return ULID.test(value)
}

/** The millisecond an id was made in, or `undefined` for something that is not a ULID. */
export function ulidTime(id: string): number | undefined {
  if (!isUlid(id)) return undefined
  let time = 0
  for (const char of id.slice(0, TIME_LENGTH)) time = time * 32 + ALPHABET.indexOf(char)
  return time
}
