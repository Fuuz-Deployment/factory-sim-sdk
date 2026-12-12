/*
 * chartExport: PNG / JPEG / WebP / SVG / print / CSV export for any chart root (DOM, no deps).
 * A chart is canvas layers (marks) plus inline SVG layers (axes, annotations): both are composited with resolved colours
 * (never var()), so the output matches the screen in light and dark.
 */
import { neutralizeFormula } from './xlsxLite';

export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp';

/* Same name, different module: this downloadBlob is the chart export one. print/print.ts downloadBlob is the MES file delivery (pop-up / host fallbacks). */
export function downloadBlob(name: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}

const serializable = (el: Element) => el.getAttribute('aria-hidden') !== 'true' && el.getAttribute('data-hide-on-export') == null;
const layersOf = (root: HTMLElement) => (Array.from(root.querySelectorAll('canvas,svg')) as Element[]).filter((e) => serializable(e) && !e.closest('[data-hide-on-export]'));

/** Composites every canvas + inline SVG inside `root` into one raster image. */
export async function rasterize(root: HTMLElement, surface: string, scale = 2, mime: ImageMime = 'image/png', quality = 0.92): Promise<Blob | null> {
  const rect = root.getBoundingClientRect();
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(rect.width * scale)); out.height = Math.max(1, Math.round(rect.height * scale));
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.fillStyle = surface; ctx.fillRect(0, 0, rect.width, rect.height);
  for (const el of layersOf(root)) {
    const r = el.getBoundingClientRect();
    if (el instanceof HTMLCanvasElement) ctx.drawImage(el, r.left - rect.left, r.top - rect.top, r.width, r.height);
    else if (el instanceof SVGSVGElement) {
      const clone = el.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', String(r.width)); clone.setAttribute('height', String(r.height));
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
      await new Promise<void>((res) => { const img = new Image(); img.onload = () => { ctx.drawImage(img, r.left - rect.left, r.top - rect.top, r.width, r.height); URL.revokeObjectURL(url); res(); }; img.onerror = () => res(); img.src = url; });
    }
  }
  return new Promise((res) => out.toBlob((b) => res(b), mime, quality));
}

/** One standalone SVG document: a background, canvas layers embedded as images, SVG layers inlined. */
export function buildSvg(root: HTMLElement, surface: string): string {
  const rect = root.getBoundingClientRect();
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  let body = '';
  for (const el of layersOf(root)) {
    const r = el.getBoundingClientRect();
    const x = +(r.left - rect.left).toFixed(2), y = +(r.top - rect.top).toFixed(2);
    if (el instanceof HTMLCanvasElement) {
      let href = '';
      try { href = el.toDataURL('image/png'); } catch { /* tainted canvas: skip */ }
      if (href) body += `<image x="${x}" y="${y}" width="${r.width}" height="${r.height}" href="${href}"/>`;
    } else if (el instanceof SVGSVGElement) {
      const clone = el.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('x', String(x)); clone.setAttribute('y', String(y));
      clone.setAttribute('width', String(r.width)); clone.setAttribute('height', String(r.height));
      clone.removeAttribute('style'); clone.removeAttribute('tabindex');
      body += new XMLSerializer().serializeToString(clone).replace(' xmlns="http://www.w3.org/2000/svg"', '');
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${rect.width}" height="${rect.height}" viewBox="0 0 ${rect.width} ${rect.height}"><title>${esc('chart')}</title><rect width="100%" height="100%" fill="${surface}"/>${body}</svg>`;
}

export function exportSvg(root: HTMLElement, surface: string, name = 'chart') {
  downloadBlob(`${name}.svg`, new Blob([buildSvg(root, surface)], { type: 'image/svg+xml;charset=utf-8' }));
}

export async function exportImage(root: HTMLElement, surface: string, name = 'chart', opts: { type?: ImageMime; quality?: number; pixelRatio?: number } = {}) {
  const type = opts.type || 'image/png';
  let blob = await rasterize(root, surface, opts.pixelRatio ?? Math.max(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 2), type, opts.quality ?? 0.92);
  if (!blob) return;
  const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png'; // unsupported mime falls back to PNG
  downloadBlob(`${name}.${ext}`, blob);
  blob = null;
}

/**
 * Opens the browser print dialog for a chart image in a hidden iframe (the page's own styles are not copied).
 * Works inside an opaque-origin sandbox (a Fuuz screen): the frame is filled through srcdoc with a data URL, never through
 * contentDocument (null there). Never rejects: if printing is blocked or fails, the image is downloaded instead and `false` is returned.
 */
export async function exportPrint(root: HTMLElement, surface: string, title = 'Chart'): Promise<boolean> {
  let blob: Blob | null = null;
  try {
    blob = await rasterize(root, surface, 2, 'image/png');
    if (!blob) return false;
    const dataUrl: string = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(blob!); });
    const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true'); frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    const printed: boolean = await new Promise((resolve) => {
      const done = (ok: boolean) => { setTimeout(() => frame.remove(), 60000); resolve(ok); };
      frame.onload = () => { try { frame.contentWindow!.focus(); frame.contentWindow!.print(); done(true); } catch { done(false); } };
      frame.onerror = () => done(false);
      document.body.appendChild(frame);
      frame.srcdoc = `<!doctype html><title>${esc(title)}</title><style>@page{margin:12mm}body{margin:0;font:14px sans-serif}img{max-width:100%;height:auto}</style><h3 style="margin:0 0 8px">${esc(title)}</h3><img src="${dataUrl}">`;
      setTimeout(() => done(false), 8000);
    });
    if (!printed) downloadBlob(`${title.replace(/[^\w.-]+/g, '_') || 'chart'}.png`, blob);
    return printed;
  } catch {
    try { if (blob) downloadBlob(`${title.replace(/[^\w.-]+/g, '_') || 'chart'}.png`, blob); } catch { /* nothing left to try */ }
    return false;
  }
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: unknown) => { const s = v == null ? '' : typeof v === 'number' ? String(v) : neutralizeFormula(String(v)); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\n');
}
