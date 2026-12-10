if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

function prettifyMathText(raw) {
  if (!raw || typeof raw !== 'string') return raw || '';
  const supMap = { '0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','+':'⁺','-':'⁻','=':'⁼','(':'⁽',')':'⁾','n':'ⁿ','i':'ⁱ','k':'ᵏ','x':'ˣ','y':'ʸ','t':'ᵗ' };
  const subMap = { '0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉','+':'₊','-':'₋','=':'₌','(':'₍',')':'₎','a':'ₐ','e':'ₑ','i':'ᵢ','o':'ₒ','n':'ₙ','m':'ₘ','k':'ₖ' };
  const toSup = s => [...s].map(ch => supMap[ch] || ('^' + ch)).join('');
  const toSub = s => [...s].map(ch => subMap[ch] || ('_' + ch)).join('');

  const convertExpr = expr => {
    let t = String(expr || '').trim();
    t = t.replace(/\\sqrt\s*(?![\[{])(\d+(?:[.,]\d+)?|[A-Za-z])/g, '\\sqrt{$1}');
    t = t.replace(/\\text\{([^}]*)\}|\\mathrm\{([^}]*)\}|\\mathbf\{([^}]*)\}/g, (_, a, b, c) => (a || b || c || ''));
    t = t.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)');
    t = t.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');
    t = t.replace(/\\left|\\right/g, '');
    t = t.replace(/\\times|\\cdot/g, '×');
    t = t.replace(/\\div/g, '÷');
    t = t.replace(/\\pm/g, '±');
    t = t.replace(/\\mp/g, '∓');
    t = t.replace(/\\approx/g, '≈');
    t = t.replace(/\\neq|\\ne/g, '≠');
    t = t.replace(/\\leq|\\le/g, '≤');
    t = t.replace(/\\geq|\\ge/g, '≥');
    t = t.replace(/\\rightarrow|\\to/g, '→');
    t = t.replace(/\\Rightarrow/g, '⇒');
    t = t.replace(/\\infty/g, '∞');
    t = t.replace(/\\sum/g, '∑');
    t = t.replace(/\\int/g, '∫');
    t = t.replace(/\\prod/g, '∏');
    t = t.replace(/\\partial/g, '∂');
    t = t.replace(/\\nabla/g, '∇');
    t = t.replace(/\\alpha/g, 'α').replace(/\\beta/g, 'β').replace(/\\gamma/g, 'γ').replace(/\\delta/g, 'δ');
    t = t.replace(/\\Delta/g, 'Δ').replace(/\\Theta/g, 'Θ').replace(/\\theta/g, 'θ').replace(/\\lambda/g, 'λ');
    t = t.replace(/\\mu/g, 'μ').replace(/\\pi/g, 'π').replace(/\\rho/g, 'ρ').replace(/\\sigma/g, 'σ').replace(/\\Sigma/g, 'Σ');
    t = t.replace(/\\tau/g, 'τ').replace(/\\phi/g, 'φ').replace(/\\Phi/g, 'Φ').replace(/\\omega/g, 'ω').replace(/\\Omega/g, 'Ω');
    t = t.replace(/\^\{([^{}]+)\}/g, (_, g) => toSup(g));
    t = t.replace(/\^([0-9a-zA-Z+-])/g, (_, g) => toSup(g));
    t = t.replace(/_\{([^{}]+)\}/g, (_, g) => toSub(g));
    t = t.replace(/_([0-9a-zA-Z+-])/g, (_, g) => toSub(g));
    t = t.replace(/[{}]/g, '');
    return t.replace(/\s{2,}/g, ' ').trim();
  };

  let out = raw;
  out = out.replace(/\$\$([\s\S]+?)\$\$/g, (_, inner) => '\n' + convertExpr(inner) + '\n');
  out = out.replace(/(?<!\$)\$(?!\$)([^$\n]+?)\$(?!\$)/g, (_, inner) => convertExpr(inner));
  out = out.replace(/\\sqrt\s*\{([^{}]+)\}/g, '√($1)').replace(/\\sqrt\s*(\d+(?:[.,]\d+)?|[A-Za-z])/g, '√($1)');
  return out.replace(/\n{3,}/g, '\n\n').trim();
}
window.prettifyMathText = prettifyMathText;

document.addEventListener('DOMContentLoaded', () => {
  const appNs = window.ON || (window.ON = {});

  const copyPlainTextSafe = async rawText => {
    const clean = prettifyMathText(String(rawText || ''));
    if (!clean.trim()) return false;
    try {
      await navigator.clipboard.writeText(clean);
      return true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = clean;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch {}
      ta.remove();
      return ok;
    }
  };

  const isTextEditable = el => {
    if (!el || typeof el.closest !== 'function') return false;
    return !!el.closest('input, textarea, [contenteditable], #worldTop [contenteditable], #worldTop textarea, #worldTop input, .txt-box, .text-box, .note-txt, .snote-b, .card-txt');
  };

  const isPdfTextNode = el => {
    if (!el || typeof el.closest !== 'function') return false;
    return !!el.closest('.textLayer, .pdf-text, .pdfText, #world span, #world p');
  };

  const insertTextIntoEditable = (el, text) => {
    if (!el) return;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      el.value = el.value.slice(0, start) + text + el.value.slice(end);
      el.selectionStart = el.selectionEnd = start + text.length;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    const ed = el.isContentEditable ? el : el.closest('[contenteditable]');
    if (ed) {
      ed.focus();
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        if (ed.contains(range.commonAncestorContainer)) {
          range.deleteContents();
          const lines = text.split('\n');
          const frag = document.createDocumentFragment();
          lines.forEach((line, i) => {
            if (i > 0) frag.appendChild(document.createElement('br'));
            frag.appendChild(document.createTextNode(line));
          });
          range.insertNode(frag);
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
          ed.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
      }
      ed.textContent = (ed.textContent || '') + text;
      ed.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  const spawnPastedImageOnCanvas = (blobOrDataUrl, clientX = null, clientY = null) => {
    // Uygulamanın kendi görsel sistemi: kaydedilir, taşınır/boyutlanır, Delete ile silinir, PDF'e çıkar.
    if (appNs.app?.addImage && appNs.app.nb) {
      const toBlob = typeof blobOrDataUrl === 'string' ? fetch(blobOrDataUrl).then(r => r.blob()) : Promise.resolve(blobOrDataUrl);
      toBlob.then(b => appNs.app.addImage(b, clientX, clientY)).catch(() => appNs.app?.toast?.('Görsel okunamadı'));
      return;
    }
    const wt = document.getElementById('worldTop');
    if (!wt) return;
    const renderImg = src => {
      const r = wt.getBoundingClientRect();
      const s = wt.offsetWidth ? (r.width / wt.offsetWidth) : 1;
      const scale = s > 0.05 ? s : 1;
      const stageR = document.getElementById('stage')?.getBoundingClientRect() || r;
      const cx = clientX ?? (stageR.left + stageR.width * 0.42);
      const cy = clientY ?? (stageR.top + stageR.height * 0.36);
      const wx = Math.max(20, (cx - r.left) / scale);
      const wy = Math.max(20, (cy - r.top) / scale);

      const box = document.createElement('div');
      box.className = 'pt-widget selected';
      box.style.left = wx + 'px';
      box.style.top = wy + 'px';
      box.style.zIndex = '55';

      let curW = 300;
      const ctrl = document.createElement('div');
      ctrl.className = 'pt-w-ctrl';
      ctrl.innerHTML = `
        <button type="button" data-act="inc" title="Büyüt">+</button>
        <button type="button" data-act="dec" title="Küçült">−</button>
        <button type="button" data-act="del" class="del" title="Sil">×</button>
      `;

      const img = document.createElement('img');
      img.src = src;
      img.alt = 'Yapıştırılan Görsel';
      img.style.width = curW + 'px';
      img.style.height = 'auto';
      img.style.display = 'block';
      img.style.borderRadius = '8px';
      img.style.border = '1.5px solid rgba(96,165,250,0.5)';
      img.style.boxShadow = '0 8px 24px rgba(0,0,0,0.45)';
      img.draggable = false;

      ctrl.addEventListener('click', ev => {
        ev.stopPropagation();
        const act = ev.target.closest('button')?.dataset.act;
        if (act === 'inc') {
          curW = Math.round(curW * 1.2);
          img.style.width = curW + 'px';
        } else if (act === 'dec') {
          curW = Math.max(80, Math.round(curW * 0.82));
          img.style.width = curW + 'px';
        } else if (act === 'del') {
          box.remove();
        }
      });

      let dragging = false, sx = 0, sy = 0, ol = 0, ot = 0;
      box.addEventListener('pointerdown', ev => {
        if (ev.target.closest('button')) return;
        ev.stopPropagation();
        dragging = true;
        sx = ev.clientX;
        sy = ev.clientY;
        ol = parseFloat(box.style.left) || 0;
        ot = parseFloat(box.style.top) || 0;
        box.setPointerCapture?.(ev.pointerId);
      });
      box.addEventListener('pointermove', ev => {
        if (!dragging) return;
        ev.stopPropagation();
        const sc = wt.offsetWidth ? (wt.getBoundingClientRect().width / wt.offsetWidth) : 1;
        box.style.left = (ol + (ev.clientX - sx) / (sc || 1)) + 'px';
        box.style.top = (ot + (ev.clientY - sy) / (sc || 1)) + 'px';
      });
      const stopDrag = ev => {
        if (!dragging) return;
        dragging = false;
        try { box.releasePointerCapture?.(ev.pointerId); } catch {}
      };
      box.addEventListener('pointerup', stopDrag);
      box.addEventListener('pointercancel', stopDrag);

      box.appendChild(ctrl);
      box.appendChild(img);
      wt.appendChild(box);
      appNs.app?.toast?.('Görsel sayfaya yapıştırıldı');
    };

    if (typeof blobOrDataUrl === 'string') {
      renderImg(blobOrDataUrl);
    } else if (blobOrDataUrl instanceof Blob) {
      const reader = new FileReader();
      reader.onload = () => { if (typeof reader.result === 'string') renderImg(reader.result); };
      reader.readAsDataURL(blobOrDataUrl);
    }
  };

  const spawnPastedTextCardOnCanvas = (rawText, clientX = null, clientY = null) => {
    const wt = document.getElementById('worldTop');
    if (!wt || !rawText.trim()) return;
    const clean = prettifyMathText(rawText);
    const r = wt.getBoundingClientRect();
    const s = wt.offsetWidth ? (r.width / wt.offsetWidth) : 1;
    const scale = s > 0.05 ? s : 1;
    const stageR = document.getElementById('stage')?.getBoundingClientRect() || r;
    const cx = clientX ?? (stageR.left + stageR.width * 0.42);
    const cy = clientY ?? (stageR.top + stageR.height * 0.36);
    const wx = Math.max(20, (cx - r.left) / scale);
    const wy = Math.max(20, (cy - r.top) / scale);

    const card = document.createElement('div');
    card.className = 'pt-sol-card';
    card.style.left = wx + 'px';
    card.style.top = wy + 'px';
    card.style.zIndex = '55';
    card.innerHTML = `
      <div class="pt-sol-hdr">
        <span>📋 Yapıştırılan Metin</span>
        <button type="button" class="pt-close" title="Kapat">×</button>
      </div>
      <div class="pt-sol-body" contenteditable="true"></div>
    `;
    const bodyEl = card.querySelector('.pt-sol-body');
    bodyEl.textContent = clean;
    bindEditableElement(bodyEl);

    card.querySelector('.pt-close').addEventListener('click', e => {
      e.stopPropagation();
      card.remove();
    });

    let dragging = false, sx = 0, sy = 0, ol = 0, ot = 0;
    card.addEventListener('pointerdown', ev => {
      if (ev.target.closest('button, [contenteditable="true"]')) return;
      ev.stopPropagation();
      dragging = true;
      sx = ev.clientX;
      sy = ev.clientY;
      ol = parseFloat(card.style.left) || 0;
      ot = parseFloat(card.style.top) || 0;
      card.setPointerCapture?.(ev.pointerId);
    });
    card.addEventListener('pointermove', ev => {
      if (!dragging) return;
      ev.stopPropagation();
      const sc = wt.offsetWidth ? (wt.getBoundingClientRect().width / wt.offsetWidth) : 1;
      card.style.left = (ol + (ev.clientX - sx) / (sc || 1)) + 'px';
      card.style.top = (ot + (ev.clientY - sy) / (sc || 1)) + 'px';
    });
    const stopDrag = ev => {
      if (!dragging) return;
      dragging = false;
      try { card.releasePointerCapture?.(ev.pointerId); } catch {}
    };
    card.addEventListener('pointerup', stopDrag);
    card.addEventListener('pointercancel', stopDrag);

    wt.appendChild(card);
    appNs.app?.toast?.('Metin sayfaya yapıştırıldı');
  };

  const pasteFromClipboardUniversal = async (targetEl = null, clientX = null, clientY = null) => {
    const editableTarget = isTextEditable(targetEl)
      ? targetEl
      : (isTextEditable(document.activeElement) ? document.activeElement : null);

    if (navigator.clipboard?.read) {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find(t => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            spawnPastedImageOnCanvas(blob, clientX, clientY);
            return true;
          }
        }
        for (const item of items) {
          if (item.types.includes('text/plain')) {
            const blob = await item.getType('text/plain');
            const raw = await blob.text();
            if (raw.trim()) {
              const clean = prettifyMathText(raw);
              if (editableTarget) {
                insertTextIntoEditable(editableTarget, clean);
                appNs.app?.toast?.('Metin yapıştırıldı');
              } else {
                spawnPastedTextCardOnCanvas(clean, clientX, clientY);
              }
              return true;
            }
          }
        }
      } catch {}
    }

    if (navigator.clipboard?.readText) {
      try {
        const raw = await navigator.clipboard.readText();
        if (raw && raw.trim()) {
          const clean = prettifyMathText(raw);
          if (editableTarget) {
            insertTextIntoEditable(editableTarget, clean);
            appNs.app?.toast?.('Metin yapıştırıldı');
          } else {
            spawnPastedTextCardOnCanvas(clean, clientX, clientY);
          }
          return true;
        }
      } catch {}
    }

    appNs.app?.toast?.('Pano izni için Ctrl+V kullanın veya kutuya basılı tutup Yapıştır seçin');
    return false;
  };

  const bindEditableElement = el => {
    if (!el || el.dataset.pasteBound === '1') return;
    el.dataset.pasteBound = '1';
    el.style.userSelect = 'text';
    el.style.webkitUserSelect = 'text';
    el.style.webkitTouchCallout = 'default';

    el.addEventListener('contextmenu', e => {
      e.stopPropagation();
    });

    el.addEventListener('paste', e => {
      e.stopPropagation();
      const items = [...(e.clipboardData?.items || [])];
      const imgItem = items.find(it => it.type.startsWith('image/'));
      if (imgItem) {
        e.preventDefault();
        const blob = imgItem.getAsFile();
        if (blob) spawnPastedImageOnCanvas(blob);
        return;
      }
      const clip = e.clipboardData?.getData('text/plain');
      if (!clip) return;
      const clean = prettifyMathText(clip);
      if (clean !== clip) {
        e.preventDefault();
        insertTextIntoEditable(el, clean);
      }
    });
  };

  document.querySelectorAll('input, textarea, [contenteditable]').forEach(bindEditableElement);

  // Global Yapıştır (Ctrl+V / Sistem Yapıştır / Ekran Görüntüsü Yapıştırma)
  document.addEventListener('paste', e => {
    if (isTextEditable(e.target)) return;
    const items = [...(e.clipboardData?.items || [])];
    const imgItem = items.find(it => it.type.startsWith('image/'));
    if (imgItem) {
      e.preventDefault();
      e.stopPropagation();
      const blob = imgItem.getAsFile();
      if (blob) spawnPastedImageOnCanvas(blob);
      return;
    }
    const txt = e.clipboardData?.getData('text/plain');
    if (txt && txt.trim()) {
      e.preventDefault();
      e.stopPropagation();
      spawnPastedTextCardOnCanvas(txt);
    }
  }, { capture: true });

  // Sayfa Üzerine Uzun Basış veya Sağ Tık ile "Panodan Yapıştır" Menüsü
  const ctxMenu = document.getElementById('onCtxPasteMenu');
  const ctxPasteBtn = document.getElementById('ctxPasteBtn');
  const ctxCopySelBtn = document.getElementById('ctxCopySelBtn');
  let lastCtxPos = { x: 200, y: 200, target: null };

  const openCtxPasteMenu = (x, y, targetEl) => {
    if (!ctxMenu) return;
    lastCtxPos = { x, y, target: targetEl };
    const selTxt = (window.getSelection()?.toString() || '').trim();
    if (ctxCopySelBtn) ctxCopySelBtn.hidden = !selTxt;
    ctxMenu.hidden = false;
    const mw = 185;
    const mh = selTxt ? 88 : 48;
    ctxMenu.style.left = Math.max(8, Math.min(x, window.innerWidth - mw - 8)) + 'px';
    ctxMenu.style.top = Math.max(8, Math.min(y, window.innerHeight - mh - 8)) + 'px';
  };

  ctxPasteBtn?.addEventListener('click', async e => {
    e.stopPropagation();
    if (ctxMenu) ctxMenu.hidden = true;
    await pasteFromClipboardUniversal(lastCtxPos.target, lastCtxPos.x, lastCtxPos.y);
  });

  ctxCopySelBtn?.addEventListener('click', async e => {
    e.stopPropagation();
    if (ctxMenu) ctxMenu.hidden = true;
    const selTxt = (window.getSelection()?.toString() || '').trim();
    if (selTxt && await copyPlainTextSafe(selTxt)) {
      appNs.app?.toast?.('Seçili metin kopyalandı');
    }
  });

  document.addEventListener('pointerdown', e => {
    if (ctxMenu && !ctxMenu.hidden && !ctxMenu.contains(e.target)) {
      ctxMenu.hidden = true;
    }
  }, { capture: true });

  const stageEl = document.getElementById('stage');
  let longPressTimer = null, lpX = 0, lpY = 0;

  stageEl?.addEventListener('pointerdown', e => {
    if (stageEl.classList.contains('on-pdf-textsel')) return;
    if (e.target.closest('[data-ui], .pt-tape, .pt-widget, .pt-sol-card')) return;
    if (e.pointerType === 'pen' && !(e.buttons & 2) && !(e.buttons & 32)) return;
    lpX = e.clientX;
    lpY = e.clientY;
    clearTimeout(longPressTimer);
    const tgt = e.target;
    longPressTimer = setTimeout(() => {
      longPressTimer = null;
      openCtxPasteMenu(lpX, lpY, tgt);
    }, 650);
  });

  stageEl?.addEventListener('pointermove', e => {
    if (!longPressTimer) return;
    if (Math.abs(e.clientX - lpX) > 10 || Math.abs(e.clientY - lpY) > 10) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  });

  const cancelLongPress = () => { clearTimeout(longPressTimer); longPressTimer = null; };
  stageEl?.addEventListener('pointerup', cancelLongPress);
  stageEl?.addEventListener('pointercancel', cancelLongPress);

  stageEl?.addEventListener('contextmenu', e => {
    if (e.target.closest('[data-ui], .pt-tape, .pt-widget, .pt-sol-card')) return;
    if (e.pointerType === 'pen') return;
    e.preventDefault();
    openCtxPasteMenu(e.clientX, e.clientY, e.target);
  });
});
