import { PALETTE_SIZE } from "./palette"

const SAMPLE_SIZE = 128
const RASTER_EXTENSIONS = /\.(?:png|jpe?g|webp|gif|bmp|avif|ico)$/i
const RASTER_TYPE = /^image\/(?:png|jpeg|webp|gif|bmp|x-ms-bmp|avif|x-icon|vnd\.microsoft\.icon)$/i

export const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/x-icon,.ico"

export async function extractImageColors(file, count = PALETTE_SIZE) {
  if (!file || !(RASTER_TYPE.test(file.type) || (!file.type && RASTER_EXTENSIONS.test(file.name)))) {
    throw new Error("Choose a PNG, JPEG, WebP, GIF, BMP, AVIF, or ICO image.")
  }

  const image = new Image()
  const url = URL.createObjectURL(file)
  try {
    image.src = url
    await image.decode()
    const scale = Math.min(1, SAMPLE_SIZE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext("2d", { willReadFrequently: true })
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const colors = dominantColors(context.getImageData(0, 0, canvas.width, canvas.height).data, Math.max(PALETTE_SIZE, count))
    if (colors.length) return colors
  } catch {
    throw new Error("This image could not be read. Try another file.")
  } finally {
    URL.revokeObjectURL(url)
  }
  throw new Error("The image has no visible colors. Try an image with opaque pixels.")
}

function dominantColors(pixels, count) {
  const bins = new Map()
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3]
    if (alpha < 102) continue
    const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]]
    const key = ((rgb[0] >> 4) << 8) | ((rgb[1] >> 4) << 4) | (rgb[2] >> 4)
    const bin = bins.get(key) ?? { rgb: [0, 0, 0], weight: 0 }
    bin.weight += alpha
    for (let channel = 0; channel < 3; channel++) bin.rgb[channel] += rgb[channel] * alpha
    bins.set(key, bin)
  }
  if (!bins.size) return []

  const samples = [...bins.values()].map(({ rgb, weight }) => ({
    rgb: rgb.map((sum) => sum / weight),
    weight,
  }))
  const clusters = [describeCluster(samples)]
  while (clusters.length < count) {
    clusters.sort((first, second) => second.score - first.score)
    const cluster = clusters[0]
    if (cluster.score === 0) break
    const { entries, channel, weight } = cluster
    entries.sort((first, second) => first.rgb[channel] - second.rgb[channel])
    let split = 0
    let accumulated = 0
    while (split < entries.length - 1 && accumulated < weight / 2) {
      accumulated += entries[split++].weight
    }
    clusters.splice(0, 1, describeCluster(entries.slice(0, split)), describeCluster(entries.slice(split)))
  }

  const colors = []
  for (const { rgb } of clusters.sort((first, second) => second.weight - first.weight)) {
    if (colors.every((color) => color.reduce((sum, value, channel) => sum + (value - rgb[channel]) ** 2, 0) >= 20 ** 2)) {
      colors.push(rgb)
    }
  }
  return colors.map((rgb) => "#" + rgb.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("").toUpperCase())
}

function describeCluster(entries) {
  const total = [0, 0, 0]
  const min = [255, 255, 255]
  const max = [0, 0, 0]
  let weight = 0
  for (const entry of entries) {
    weight += entry.weight
    entry.rgb.forEach((value, channel) => {
      total[channel] += value * entry.weight
      min[channel] = Math.min(min[channel], value)
      max[channel] = Math.max(max[channel], value)
    })
  }
  const ranges = max.map((value, channel) => value - min[channel])
  const range = Math.max(...ranges)
  return { entries, weight, rgb: total.map((sum) => sum / weight), channel: ranges.indexOf(range), score: range * weight }
}
