// Shared helpers for the dataset pages. Plain script, no build step.

const DS = (() => {
  const SUBTYPE_TEXT = {
    live: 'Live — orang asli di depan kamera',
    'print-paper': 'Kertas cetak — jarak normal',
    'screen-phone': 'Layar HP — jarak normal',
    'screen-laptop': 'Layar laptop / monitor / tablet',
    'closeup-print': 'Kertas ditempel ke kamera',
    'closeup-screen': 'Layar ditempel ke kamera',
    'video-replay': 'Video wajah diputar',
    mirror: 'Pantulan cermin',
    mask: 'Topeng / cetakan wajah 3D',
    'no-face': 'Tidak ada wajah',
    'out-of-frame': 'Wajah terpotong',
    'too-dark': 'Terlalu gelap',
    'too-blurry': 'Terlalu buram',
  };

  async function api(path, init = {}) {
    const res = await fetch(path, { credentials: 'same-origin', ...init });
    const body = res.headers.get('content-type')?.includes('application/json') ? await res.json() : await res.text();
    if (!res.ok) {
      const error = new Error(typeof body === 'string' ? body : body.error);
      error.status = res.status;
      throw error;
    }
    return body;
  }

  function postJson(path, data) {
    return api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  }

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (key === 'class') node.className = value;
      else node.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children.flat()) {
      if (child == null || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  let toastTimer;
  function toast(message, kind = 'ok') {
    document.querySelector('.toast')?.remove();
    const node = el('div', { class: `notice toast ${kind}`, role: 'status' }, message);
    document.body.append(node);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.remove(), kind === 'bad' ? 6000 : 2500);
  }

  // Per-viewer conveniences only; the manifest on the laptop is the record.
  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(`dataset:${key}`);
        return raw == null ? fallback : JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(`dataset:${key}`, JSON.stringify(value));
      } catch {
        /* storage unavailable: settings simply are not remembered */
      }
    },
  };

  function describe(label, subtype) {
    if (!label) return 'belum berlabel';
    return subtype ? `${label} / ${subtype}` : label;
  }

  return { SUBTYPE_TEXT, api, postJson, el, toast, store, describe };
})();
