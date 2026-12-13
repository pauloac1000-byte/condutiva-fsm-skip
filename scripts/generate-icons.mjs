/**
 * Gera public/icons/icon-192.png e public/icons/icon-512.png a partir do
 * logo que já existe no projeto (src/assets/logo-condutiva-fsm-d909b.png),
 * sobre um fundo quadrado na cor do tema (#B9D232).
 *
 * Sem dependências externas: decodifica o PNG do logo (bit depth 8, color
 * types 0/2/3/4/6), redimensiona por amostragem de caixa e reencoda como PNG
 * RGBA (color type 6, filtro 0). Roda via "prebuild" no package.json.
 *
 * Idempotente: se os dois PNGs já existirem e forem mais novos que o logo,
 * nada é reprocessado (o build não fica mais lento).
 */
import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const root = process.cwd()
const logoPath = path.join(root, 'src/assets/logo-condutiva-fsm-d909b.png')
const outDir = path.join(root, 'public/icons')
const SIZES = [192, 512]
const THEME = [0xb9, 0xd2, 0x32] // #B9D232 — cor do tema do app

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Decodifica um PNG (bit depth 8) num buffer RGBA. */
function decodePng(buffer) {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('O logo não é um PNG')
  let offset = 8
  let width = 0
  let height = 0
  let colorType = 0
  let bitDepth = 0
  const idat = []
  let palette = null
  let transparency = null
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii')
    const data = buffer.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'PLTE') {
      palette = Buffer.from(data)
    } else if (type === 'tRNS') {
      transparency = Buffer.from(data)
    } else if (type === 'IDAT') {
      idat.push(Buffer.from(data))
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + length
  }
  if (bitDepth !== 8) throw new Error(`Profundidade de bits não suportada: ${bitDepth}`)
  const channelsByType = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }
  const channels = channelsByType[colorType]
  if (!channels) throw new Error(`Color type não suportado: ${colorType}`)
  const raw = zlib.inflateSync(Buffer.concat(idat))
  const bpp = channels
  const stride = width * bpp
  const pixels = new Uint8Array(width * height * 4)
  let pos = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[pos]
    pos += 1
    const line = raw.subarray(pos, pos + stride)
    const prev = pos >= stride + 1 ? raw.subarray(pos - stride, pos + stride - 1) : null
    pos += stride
    const recon = new Uint8Array(stride)
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? recon[i - bpp] : 0
      const b = prev ? prev[i] : 0
      const c = i >= bpp && prev ? prev[i - bpp] : 0
      let value = line[i]
      if (filter === 1) {
        value += a
      } else if (filter === 2) {
        value += b
      } else if (filter === 3) {
        value += (a + b) >> 1
      } else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
        value += paeth
      }
      recon[i] = value & 0xff
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      if (colorType === 6) {
        pixels[o] = recon[x * 4]
        pixels[o + 1] = recon[x * 4 + 1]
        pixels[o + 2] = recon[x * 4 + 2]
        pixels[o + 3] = recon[x * 4 + 3]
      } else if (colorType === 2) {
        pixels[o] = recon[x * 3]
        pixels[o + 1] = recon[x * 3 + 1]
        pixels[o + 2] = recon[x * 3 + 2]
        pixels[o + 3] = 255
      } else if (colorType === 3) {
        const idx = recon[x]
        pixels[o] = palette[idx * 3]
        pixels[o + 1] = palette[idx * 3 + 1]
        pixels[o + 2] = palette[idx * 3 + 2]
        pixels[o + 3] = transparency && idx < transparency.length ? transparency[idx] : 255
      } else if (colorType === 4) {
        pixels[o] = recon[x * 2]
        pixels[o + 1] = recon[x * 2]
        pixels[o + 2] = recon[x * 2]
        pixels[o + 3] = recon[x * 2 + 1]
      } else {
        pixels[o] = recon[x]
        pixels[o + 1] = recon[x]
        pixels[o + 2] = recon[x]
        pixels[o + 3] = 255
      }
    }
  }
  return { width, height, pixels }
}

/** Amostragem de caixa: reduz/expande mantendo a média de cor de cada região. */
function resizeBox(pixels, srcW, srcH, dstW, dstH) {
  const out = new Uint8Array(dstW * dstH * 4)
  for (let dy = 0; dy < dstH; dy++) {
    const y0 = Math.floor((dy * srcH) / dstH)
    const y1 = Math.max(y0 + 1, Math.floor(((dy + 1) * srcH) / dstH))
    for (let dx = 0; dx < dstW; dx++) {
      const x0 = Math.floor((dx * srcW) / dstW)
      const x1 = Math.max(x0 + 1, Math.floor(((dx + 1) * srcW) / dstW))
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      let count = 0
      for (let y = y0; y < y1 && y < srcH; y++) {
        for (let x = x0; x < x1 && x < srcW; x++) {
          const o = (y * srcW + x) * 4
          const alpha = pixels[o + 3] / 255
          r += pixels[o] * alpha
          g += pixels[o + 1] * alpha
          b += pixels[o + 2] * alpha
          a += alpha
          count += 1
        }
      }
      const o = (dy * dstW + dx) * 4
      if (a > 0) {
        out[o] = Math.round(r / a)
        out[o + 1] = Math.round(g / a)
        out[o + 2] = Math.round(b / a)
        out[o + 3] = Math.round((a / count) * 255)
      }
    }
  }
  return out
}

function crc32(buffer) {
  let table = crc32.table
  if (!table) {
    table = crc32.table = new Int32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c
    }
  }
  let crc = -1
  for (let i = 0; i < buffer.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buffer[i]) & 0xff]
  return (crc ^ -1) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

/** Encoda RGBA num PNG (color type 6, bit depth 8, filtro 0 em cada linha). */
function encodePng(width, height, pixels) {
  const raw = Buffer.alloc(height * (width * 4 + 1))
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0
    Buffer.from(pixels.buffer, y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** Compõe o ícone: fundo quadrado na cor do tema com o logo centralizado. */
function composeIcon(logo, size) {
  const canvas = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    canvas[i * 4] = THEME[0]
    canvas[i * 4 + 1] = THEME[1]
    canvas[i * 4 + 2] = THEME[2]
    canvas[i * 4 + 3] = 255
  }
  // O logo ocupa 84% do lado, com proporção preservada.
  const targetW = Math.round(size * 0.84)
  const targetH = Math.max(1, Math.round((targetW * logo.height) / logo.width))
  const scaled = resizeBox(logo.pixels, logo.width, logo.height, targetW, targetH)
  const offX = Math.floor((size - targetW) / 2)
  const offY = Math.floor((size - targetH) / 2)
  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const src = (y * targetW + x) * 4
      const alpha = scaled[src + 3] / 255
      if (alpha <= 0) continue
      const dx = x + offX
      const dy = y + offY
      if (dx < 0 || dx >= size || dy < 0 || dy >= size) continue
      const dst = (dy * size + dx) * 4
      canvas[dst] = Math.round(scaled[src] * alpha + canvas[dst] * (1 - alpha))
      canvas[dst + 1] = Math.round(scaled[src + 1] * alpha + canvas[dst + 1] * (1 - alpha))
      canvas[dst + 2] = Math.round(scaled[src + 2] * alpha + canvas[dst + 2] * (1 - alpha))
      canvas[dst + 3] = 255
    }
  }
  return canvas
}

function main() {
  if (!existsSync(logoPath)) throw new Error(`Logo não encontrado: ${logoPath}`)
  const logoStat = statSync(logoPath)
  mkdirSync(outDir, { recursive: true })
  const outputs = SIZES.map((size) => path.join(outDir, `icon-${size}.png`))
  const allFresh =
    outputs.every((file) => existsSync(file)) &&
    outputs.every((file) => statSync(file).mtimeMs >= logoStat.mtimeMs)
  if (allFresh) {
    console.log('[generate-icons] ícones 192/512 já atualizados — nada a fazer')
    return
  }
  const logo = decodePng(readFileSync(logoPath))
  console.log(`[generate-icons] logo ${logo.width}x${logo.height} lido`)
  for (const size of SIZES) {
    const icon = composeIcon(logo, size)
    writeFileSync(path.join(outDir, `icon-${size}.png`), encodePng(size, size, icon))
    console.log(`[generate-icons] icon-${size}.png gravado`)
  }
}

main()
