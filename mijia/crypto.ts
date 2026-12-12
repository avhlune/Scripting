// ============================================================
// 米家小组件 · 纯 TS 加密原语
// MD5 / SHA1 / SHA256 / Base64 / RC4 / UTF-8
// 不依赖任何运行时 crypto API，算法与 micloud(miutils.py) 对齐，
// 单元测试见仓库外 test/（node + python 双向对照）。
// 字节统一用 number[]（0-255）表示，避免 Uint8Array 兼容性问题。
// ============================================================

const B64CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

export function utf8Encode(str: string): number[] {
  const out: number[] = []
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i)
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(i + 1)
      if (c2 >= 0xdc00 && c2 <= 0xdfff) {
        c = ((c - 0xd800) << 10) + (c2 - 0xdc00) + 0x10000
        i++
      }
    }
    if (c < 0x80) out.push(c)
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63))
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63))
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63))
  }
  return out
}

export function utf8Decode(bytes: number[]): string {
  let out = ""
  let i = 0
  while (i < bytes.length) {
    const b = bytes[i]
    let cp: number
    if (b < 0x80) { cp = b; i += 1 }
    else if (b < 0xe0) { cp = ((b & 31) << 6) | (bytes[i + 1] & 63); i += 2 }
    else if (b < 0xf0) { cp = ((b & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63); i += 3 }
    else {
      cp = ((b & 7) << 18) | ((bytes[i + 1] & 63) << 12) | ((bytes[i + 2] & 63) << 6) | (bytes[i + 3] & 63)
      i += 4
    }
    if (cp > 0xffff) {
      cp -= 0x10000
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff))
    } else out += String.fromCharCode(cp)
  }
  return out
}

export function b64Encode(bytes: number[]): string {
  let out = ""
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0
    out += B64CHARS[b0 >> 2]
    out += B64CHARS[((b0 & 3) << 4) | (b1 >> 4)]
    out += i + 1 < bytes.length ? B64CHARS[((b1 & 15) << 2) | (b2 >> 6)] : "="
    out += i + 2 < bytes.length ? B64CHARS[b2 & 63] : "="
  }
  return out
}

export function b64Decode(str: string): number[] {
  const clean = str.replace(/[^A-Za-z0-9+/]/g, "")
  const out: number[] = []
  for (let i = 0; i + 1 < clean.length; i += 4) {
    const n =
      (B64CHARS.indexOf(clean[i]) << 18) |
      (B64CHARS.indexOf(clean[i + 1]) << 12) |
      ((i + 2 < clean.length ? B64CHARS.indexOf(clean[i + 2]) : 0) << 6) |
      (i + 3 < clean.length ? B64CHARS.indexOf(clean[i + 3]) : 0)
    out.push((n >> 16) & 255)
    if (i + 2 < clean.length) out.push((n >> 8) & 255)
    if (i + 3 < clean.length) out.push(n & 255)
  }
  return out
}

export function bytesToHex(bytes: number[]): string {
  return bytes.map((b) => b.toString(16).padStart(2, "0")).join("")
}

export function randomBytes(n: number): number[] {
  const out: number[] = []
  for (let i = 0; i < n; i++) out.push(Math.floor(Math.random() * 256))
  return out
}

export function randomString(len: number, charset: string): string {
  let out = ""
  for (let i = 0; i < len; i++) out += charset[Math.floor(Math.random() * charset.length)]
  return out
}

// ── MD5（RFC 1321）──
const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]
const MD5_K: number[] = []
for (let i = 0; i < 64; i++) MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0

function rotl(x: number, n: number): number {
  return ((x << n) | (x >>> (32 - n))) | 0
}

export function md5(msg: number[]): number[] {
  const len = msg.length
  const withOne = len + 1
  const padded = new Array(Math.ceil((withOne + 8) / 64) * 64).fill(0)
  for (let i = 0; i < len; i++) padded[i] = msg[i]
  padded[len] = 0x80
  const bitLenLo = (len << 3) >>> 0
  const bitLenHi = Math.floor(len / 536870912)
  for (let i = 0; i < 4; i++) {
    padded[padded.length - 8 + i] = (bitLenLo >>> (8 * i)) & 255
    padded[padded.length - 4 + i] = (bitLenHi >>> (8 * i)) & 255
  }
  let a0 = 0x67452301 | 0, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476 | 0
  for (let off = 0; off < padded.length; off += 64) {
    const m: number[] = []
    for (let i = 0; i < 16; i++) {
      m[i] = (padded[off + i * 4] | (padded[off + i * 4 + 1] << 8) | (padded[off + i * 4 + 2] << 16) | (padded[off + i * 4 + 3] << 24)) | 0
    }
    let a = a0, b = b0, c = c0, d = d0
    for (let i = 0; i < 64; i++) {
      let f: number, g: number
      if (i < 16) { f = (b & c) | (~b & d); g = i }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16 }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16 }
      else { f = c ^ (b | ~d); g = (7 * i) % 16 }
      const tmp = d
      d = c
      c = b
      const sum = (((a + f) | 0) + ((MD5_K[i] + m[g]) | 0)) | 0
      b = (b + rotl(sum, MD5_S[i])) | 0
      a = tmp
    }
    a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0
  }
  const out: number[] = []
  for (const w of [a0, b0, c0, d0]) for (let i = 0; i < 4; i++) out.push((w >>> (8 * i)) & 255)
  return out
}

// ── SHA1 ──
export function sha1(msg: number[]): number[] {
  const len = msg.length
  const padded = new Array(Math.ceil((len + 9) / 64) * 64).fill(0)
  for (let i = 0; i < len; i++) padded[i] = msg[i]
  padded[len] = 0x80
  const bitLenLo = (len << 3) >>> 0
  const bitLenHi = Math.floor(len / 536870912)
  for (let i = 0; i < 4; i++) {
    padded[padded.length - 4 + i] = (bitLenLo >>> (8 * (3 - i))) & 255
    padded[padded.length - 8 + i] = (bitLenHi >>> (8 * (3 - i))) & 255
  }
  let h0 = 0x67452301 | 0, h1 = 0xefcdab89 | 0, h2 = 0x98badcfe | 0, h3 = 0x10325476 | 0, h4 = 0xc3d2e1f0 | 0
  const w = new Array(80)
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = ((padded[off + i * 4] << 24) | (padded[off + i * 4 + 1] << 16) | (padded[off + i * 4 + 2] << 8) | padded[off + i * 4 + 3]) | 0
    }
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1)
    let a = h0, b = h1, c = h2, d = h3, e = h4
    for (let i = 0; i < 80; i++) {
      let f: number, k: number
      if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999 }
      else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1 }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc | 0 }
      else { f = b ^ c ^ d; k = 0xca62c1d6 | 0 }
      const tmp = ((((rotl(a, 5) + f) | 0) + e) | 0) + ((k + w[i]) | 0) | 0
      e = d; d = c; c = rotl(b, 30); b = a; a = tmp
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0
  }
  const out: number[] = []
  for (const h of [h0, h1, h2, h3, h4]) for (let i = 3; i >= 0; i--) out.push((h >>> (8 * i)) & 255)
  return out
}

// ── SHA256 ──
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]

function rotr(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) | 0
}

export function sha256(msg: number[]): number[] {
  const len = msg.length
  const padded = new Array(Math.ceil((len + 9) / 64) * 64).fill(0)
  for (let i = 0; i < len; i++) padded[i] = msg[i]
  padded[len] = 0x80
  const bitLenLo = (len << 3) >>> 0
  const bitLenHi = Math.floor(len / 536870912)
  for (let i = 0; i < 4; i++) {
    padded[padded.length - 4 + i] = (bitLenLo >>> (8 * (3 - i))) & 255
    padded[padded.length - 8 + i] = (bitLenHi >>> (8 * (3 - i))) & 255
  }
  const hs = [
    0x6a09e667 | 0, 0xbb67ae85 | 0, 0x3c6ef372 | 0, 0xa54ff53a | 0,
    0x510e527f | 0, 0x9b05688c | 0, 0x1f83d9ab | 0, 0x5be0cd19 | 0,
  ]
  const w = new Array(64)
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = ((padded[off + i * 4] << 24) | (padded[off + i * 4 + 1] << 16) | (padded[off + i * 4 + 2] << 8) | padded[off + i * 4 + 3]) | 0
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (((w[i - 16] + s0) | 0) + ((w[i - 7] + s1) | 0)) | 0
    }
    let [a, b, c, d, e, f, g, h] = hs
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const t1 = (((h + S1) | 0) + ((ch + ((SHA256_K[i] + w[i]) | 0)) | 0)) | 0
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const t2 = (S0 + maj) | 0
      h = g; g = f; f = e; e = (d + t1) | 0
      d = c; c = b; b = a; a = (t1 + t2) | 0
    }
    hs[0] = (hs[0] + a) | 0; hs[1] = (hs[1] + b) | 0; hs[2] = (hs[2] + c) | 0; hs[3] = (hs[3] + d) | 0
    hs[4] = (hs[4] + e) | 0; hs[5] = (hs[5] + f) | 0; hs[6] = (hs[6] + g) | 0; hs[7] = (hs[7] + h) | 0
  }
  const out: number[] = []
  for (const h of hs) for (let i = 3; i >= 0; i--) out.push((h >>> (8 * i)) & 255)
  return out
}

// ── RC4（小米云要求先丢弃前 1024 字节密钥流）──
export function rc4Crypt(key: number[], data: number[], drop = 1024): number[] {
  const s: number[] = []
  for (let i = 0; i < 256; i++) s[i] = i
  let j = 0
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255
    const t = s[i]; s[i] = s[j]; s[j] = t
  }
  let i = 0
  j = 0
  const nextByte = (): number => {
    i = (i + 1) & 255
    j = (j + s[i]) & 255
    const t = s[i]; s[i] = s[j]; s[j] = t
    return s[(s[i] + s[j]) & 255]
  }
  for (let k = 0; k < drop; k++) nextByte()
  const out: number[] = []
  for (let k = 0; k < data.length; k++) out.push(data[k] ^ nextByte())
  return out
}