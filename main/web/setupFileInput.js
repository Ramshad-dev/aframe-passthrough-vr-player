import { isVideo } from "../components/dialog/Utils.js";
import { El } from "../elems.js";

let entries = []
let onChange = null
let installed = false

function formatSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return ''
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

function handleFileSelect(event) {
    const input = event.target
    const files = Array.from(input.files || [])
    input.value = ''

    const videoFiles = files.filter((f) => isVideo(f.name) || (f.type && f.type.startsWith('video/')))
    if (videoFiles.length === 0) return

    const seen = new Set(entries.map((e) => e.key))
    const added = []
    for (const file of videoFiles) {
        const key = `${file.name}::${file.size}::${file.lastModified}`
        if (seen.has(key)) continue
        seen.add(key)
        added.push({
            key,
            name: file.name,
            src: URL.createObjectURL(file),
            sizeLabel: formatSize(file.size)
        })
    }
    if (added.length === 0) return

    entries = [...entries, ...added]
    if (onChange) onChange(entries)
}

export function setupDeviceVideos(callback = null) {
    onChange = callback
    if (installed) return
    installed = true
    El.file.addEventListener('change', handleFileSelect)
}

export function openDevicePicker() {
    if (!El.file) return
    El.file.value = ''
    El.file.click()
}

export function getDeviceVideos() {
    return entries
}
