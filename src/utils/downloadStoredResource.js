export function downloadStoredResource(record) {
  if (!record?.blob || typeof globalThis.URL?.createObjectURL !== 'function' || typeof document === 'undefined') {
    throw new Error('Faili halipo kwenye hifadhi ya kifaa hiki.')
  }
  const objectUrl = globalThis.URL.createObjectURL(record.blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = record.label || record.id || 'rasilimali'
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => globalThis.URL.revokeObjectURL(objectUrl), 30_000)
  return { downloadedToDevice: true, id: record.id }
}
