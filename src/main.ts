const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const fileInput = el<HTMLInputElement>('file')
const drop = el('drop')
const preview = el<HTMLImageElement>('preview')
const searchRow = el('searchRow')
const lensBtn = el<HTMLButtonElement>('lens')
const statusEl = el('status')
const actions = el('actions')
const copyBtn = el<HTMLButtonElement>('copy')
const againBtn = el<HTMLButtonElement>('again')
const output = el('output')
const jsonBox = el('jsonBox')
const jsonPre = el('json')

type Segment = { text: string }
type ScanResult = { language?: string; segments?: Segment[]; error?: string }

let busy = false
let currentFile: File | null = null
let lastText = ''
let previewUrl = ''

function setStatus(text: string, error = false) {
  statusEl.textContent = text
  statusEl.className = error ? 'error' : ''
}

async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text()
  if (!text) throw new Error(`Server returned ${res.status} ${res.statusText} with an empty body.`)
  let data: T & { error?: string }
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(`Server returned ${res.status} (not JSON): ${text.slice(0, 120)}`)
  }
  if (!res.ok) throw new Error(data.error || `${res.status} ${res.statusText}`)
  return data
}

// Lens's PNG OCR endpoint wants images no larger than 1200px; doing this in
// the browser keeps the deployed Worker free of native image libraries.
async function prepareImage(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height))
    if (file.type === 'image/png' && scale === 1) {
      bitmap.close()
      return file
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not convert image'))), 'image/png')
    })
    return new File([blob], 'image.png', { type: 'image/png' })
  } catch {
    return file
  }
}

function setPreview(file: File) {
  if (previewUrl) URL.revokeObjectURL(previewUrl)
  previewUrl = URL.createObjectURL(file)
  preview.src = previewUrl
  preview.hidden = false
}

async function scan(file?: File | null) {
  if (busy || !file) return
  if (!file.type.startsWith('image/')) return setStatus('That is not an image.', true)

  busy = true
  currentFile = file
  output.hidden = true
  actions.hidden = true
  jsonBox.hidden = true
  searchRow.hidden = false
  setPreview(file)
  setStatus('Scanning…')

  try {
    const image = await prepareImage(file)
    const res = await fetch('/scan', {
      method: 'POST',
      headers: { 'content-type': image.type },
      body: image,
    })
    const data = await readJson<ScanResult>(res)

    const segments = data.segments || []
    lastText = segments.map(s => s.text).join('\n')
    output.textContent = lastText || '(no text found)'
    output.hidden = false
    jsonPre.textContent = JSON.stringify(data, null, 2)
    jsonBox.hidden = false
    actions.hidden = false
    setStatus(`${segments.length} segment(s) · language: ${data.language || 'unknown'}`)
  } catch (err) {
    setStatus('Error: ' + (err instanceof Error ? err.message : String(err)), true)
  } finally {
    busy = false
  }
}

fileInput.addEventListener('change', () => scan(fileInput.files?.[0]))
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over') })
drop.addEventListener('dragleave', () => drop.classList.remove('over'))
drop.addEventListener('drop', e => {
  e.preventDefault()
  drop.classList.remove('over')
  scan(e.dataTransfer?.files?.[0])
})
document.addEventListener('paste', e => {
  const item = Array.from(e.clipboardData?.items || []).find(i => i.type.startsWith('image/'))
  if (item) scan(item.getAsFile())
})

copyBtn.addEventListener('click', async () => {
  await navigator.clipboard.writeText(lastText)
  setStatus('Copied to clipboard.')
})

const LENS_UPLOADER = `<!doctype html><script>
  addEventListener('message', e => {
    const file = e.data && e.data.file;
    if (!file) return;
    const form = document.createElement('form');
    form.method = 'post';
    form.action = 'https://lens.google.com/v3/upload?stcs=' + Date.now();
    form.enctype = 'multipart/form-data';
    form.target = '_blank';
    const input = document.createElement('input');
    input.type = 'file';
    input.name = 'encoded_image';
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    form.appendChild(input);
    document.body.appendChild(form);
    form.submit();
    form.remove();
    parent.postMessage('lens-submitted', '*');
  });
<\/script>`

// runs in browser + useragent
lensBtn.addEventListener('click', () => {
  if (!currentFile) return
  setStatus('Opening Google Lens results in a new tab…')

  const iframe = document.createElement('iframe')
  iframe.setAttribute('sandbox', 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox')
  iframe.style.display = 'none'

  let timer: number | undefined
  function cleanup() {
    if (timer !== undefined) clearTimeout(timer)
    removeEventListener('message', onMessage)
    iframe.remove()
  }
  function onMessage(e: MessageEvent) {
    if (e.data === 'lens-submitted') setTimeout(cleanup, 1000)
  }

  addEventListener('message', onMessage)
  iframe.addEventListener('load', () => iframe.contentWindow?.postMessage({ file: currentFile }, '*'))
  iframe.srcdoc = LENS_UPLOADER
  document.body.appendChild(iframe)
  timer = setTimeout(cleanup, 15000)
})

againBtn.addEventListener('click', () => {
  if (previewUrl) URL.revokeObjectURL(previewUrl)
  previewUrl = ''
  currentFile = null
  fileInput.value = ''
  preview.hidden = true
  output.hidden = true
  actions.hidden = true
  searchRow.hidden = true
  jsonBox.hidden = true
  setStatus('')
  fileInput.click()
})
