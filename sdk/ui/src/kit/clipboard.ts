/* copyText, the one copy (it was in components/hooks, chat/markdown and tables/tableClipboard, which now re-export it). The clipboard API
   first; sandbox frames often block clipboard-write, so then a hidden read-only textarea and execCommand('copy'). Resolves true when the
   text was copied; never throws. Self-contained (no imports) so any module can import it, like safeMath.ts.
   devtools/devSupport keeps its own copy on purpose: devtools/ must work with no root kit files (see its header). */
export async function copyText(text: string): Promise<boolean> {
  try { if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}
