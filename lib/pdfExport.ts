// Client-side "export this element as a PDF" helper.
//
// Why image-based rather than text-based PDF generation (e.g. plain jsPDF
// text()): jsPDF has no real Arabic text shaping/bidi engine, and testing
// showed it reliably garbles Arabic (disconnected/reordered glyphs, dropped
// characters). Rendering the already-correct on-screen DOM to a canvas with
// html2canvas and embedding that as an image guarantees the PDF shows
// exactly what the browser already renders correctly on screen, including
// Arabic shaping, bidi layout and the real UI font.
import jsPDF from 'jspdf'
import html2canvas from 'html2canvas-pro'

const PAGE_WIDTH_MM = 210 // A4
const PAGE_HEIGHT_MM = 297
const MARGIN_MM = 8

export async function exportElementToPdf(element: HTMLElement, filename: string) {
  const canvas = await html2canvas(element, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
  })

  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const usableWidth = PAGE_WIDTH_MM - MARGIN_MM * 2
  const usableHeight = PAGE_HEIGHT_MM - MARGIN_MM * 2

  const pxToMm = usableWidth / canvas.width
  const pageHeightPx = Math.floor(usableHeight / pxToMm)

  let renderedPx = 0
  let pageIndex = 0
  while (renderedPx < canvas.height) {
    const sliceHeightPx = Math.min(pageHeightPx, canvas.height - renderedPx)
    const pageCanvas = document.createElement('canvas')
    pageCanvas.width = canvas.width
    pageCanvas.height = sliceHeightPx
    const ctx = pageCanvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height)
    ctx.drawImage(canvas, 0, renderedPx, canvas.width, sliceHeightPx, 0, 0, canvas.width, sliceHeightPx)

    const imgData = pageCanvas.toDataURL('image/png')
    if (pageIndex > 0) pdf.addPage()
    const sliceHeightMm = sliceHeightPx * pxToMm
    pdf.addImage(imgData, 'PNG', MARGIN_MM, MARGIN_MM, usableWidth, sliceHeightMm)

    renderedPx += sliceHeightPx
    pageIndex += 1
  }

  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`)
}
