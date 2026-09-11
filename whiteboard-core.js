// Shared whiteboard validation. Images stay on the device until the caller saves
// the compressed raster returned by prepareWhiteboardImage.
export const WHITEBOARD_LIMITS = Object.freeze({
  text: 500,
  comment: 500,
  name: 24,
  inputBytes: 10 * 1024 * 1024,
  imageBytes: 250 * 1024,
  maxEdge: 1440,
});

const COLORS = new Set(['butter', 'pink', 'mint', 'lilac']);
const INPUT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const OBJECT_KEY = /^[A-Za-z0-9_-]{1,128}$/;
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

function plainText(value, limit, label, { name = false } = {}) {
  if (value == null) return '';
  if (typeof value !== 'string') throw new Error(`${label}: 텍스트만 입력 가능합니다.`);
  const text = value.replace(/\r\n?/g, '\n').replace(CONTROL_CHARACTERS, '').trim();
  const normalized = name ? text.replace(/\s+/g, ' ') : text;
  if (normalized.length > limit) throw new Error(`${label}: 최대 ${limit}자입니다.`);
  return normalized;
}

function inspectRaster(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > Math.ceil(WHITEBOARD_LIMITS.imageBytes / 3) * 4 + 32) return null;
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match || match[2].length % 4 !== 0) return null;
  const encoded = match[2];
  const bytes = encoded.length / 4 * 3 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
  if (bytes > WHITEBOARD_LIMITS.imageBytes) return null;
  let header;
  try { header = atob(encoded.slice(0, 32)); } catch { return null; }
  const octets = Array.from(header, char => char.charCodeAt(0));
  const matchesHeader = match[1] === 'jpeg'
    ? octets[0] === 0xff && octets[1] === 0xd8 && octets[2] === 0xff
    : match[1] === 'png'
      ? [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, i) => octets[i] === byte)
      : header.slice(0, 4) === 'RIFF' && header.slice(8, 12) === 'WEBP';
  return matchesHeader ? { bytes } : null;
}

function normalizedImage(image) {
  if (image == null) return null;
  if (typeof image !== 'object' || Array.isArray(image) || !inspectRaster(image.dataUrl)) {
    throw new Error('사진을 다시 선택해 주세요. JPG·PNG·WebP, 최대 250KB입니다.');
  }
  const { width, height } = image;
  if (![width, height].every(size => Number.isInteger(size) && size > 0 && size <= WHITEBOARD_LIMITS.maxEdge)) {
    throw new Error('사진 크기 오류. 다시 선택해 주세요.');
  }
  return { dataUrl: image.dataUrl, width, height };
}

/** Validate a new post. Text is plain text; the view must use textContent/escaping. */
export function normalizePostDraft(draft) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) throw new Error('내용을 입력해 주세요.');
  const name = plainText(draft.name, WHITEBOARD_LIMITS.name, '이름', { name: true }) || '익명';
  const text = plainText(draft.text, WHITEBOARD_LIMITS.text, '메모');
  const color = draft.color ?? 'butter';
  if (!COLORS.has(color)) throw new Error('메모 색을 선택해 주세요.');
  const image = normalizedImage(draft.image);
  if (!text && !image) throw new Error('글이나 사진을 추가해 주세요.');
  return { name, text, color, image };
}

/** Comments contain plain text only; the view must escape it when rendering. */
export function normalizeCommentDraft(draft) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) throw new Error('댓글을 입력해 주세요.');
  const name = plainText(draft.name, WHITEBOARD_LIMITS.name, '이름', { name: true }) || '익명';
  const text = plainText(draft.text, WHITEBOARD_LIMITS.comment, '댓글');
  if (!text) throw new Error('댓글을 입력해 주세요.');
  return { name, text };
}

/** Whitelist list metadata from the shared database; never return HTML or image URLs. */
export function safeStoredWhiteboardPost(id, raw) {
  if (typeof id !== 'string' || !OBJECT_KEY.test(id) || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  try {
    // Bound untrusted input before cleaning so excessive control characters cannot
    // turn an oversized remote record into an apparently short post.
    for (const [key, limit] of [['name', WHITEBOARD_LIMITS.name], ['text', WHITEBOARD_LIMITS.text]]) {
      if (raw[key] != null && (typeof raw[key] !== 'string' || raw[key].length > limit)) return null;
    }
    const name = plainText(raw.name, WHITEBOARD_LIMITS.name, '이름', { name: true }) || '익명';
    const text = plainText(raw.text, WHITEBOARD_LIMITS.text, '메모');
    const color = raw.color ?? 'butter';
    if (!COLORS.has(color)) return null;
    if (raw.hasImage != null && typeof raw.hasImage !== 'boolean') return null;
    const embeddedImage = raw.image == null ? null : normalizedImage(raw.image);
    const hasImage = raw.hasImage === true || Boolean(embeddedImage);
    if (!text && !hasImage) return null;
    const createdAt = raw.createdAt ?? 0;
    if (typeof createdAt !== 'number' || !Number.isFinite(createdAt) || createdAt < 0) return null;
    return { id, name, text, color, createdAt, hasImage };
  } catch { return null; }
}

/** Return only bounded comment fields from the shared database. */
export function safeStoredWhiteboardComment(id, raw) {
  if (typeof id !== 'string' || !OBJECT_KEY.test(id) || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  try {
    for (const [key, limit] of [['name', WHITEBOARD_LIMITS.name], ['text', WHITEBOARD_LIMITS.comment]]) {
      if (raw[key] != null && (typeof raw[key] !== 'string' || raw[key].length > limit)) return null;
    }
    const { name, text } = normalizeCommentDraft(raw);
    const createdAt = raw.createdAt ?? 0;
    if (typeof createdAt !== 'number' || !Number.isFinite(createdAt) || createdAt < 0) return null;
    return { id, name, text, createdAt };
  } catch { return null; }
}

async function decodeLocalImage(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, dispose: () => bitmap.close?.() };
    } catch {
      // Some browsers cannot decode a supported format with createImageBitmap.
      // A local object URL provides the same on-device path through <img>.
    }
  }
  if (typeof Image !== 'function' || typeof globalThis.URL?.createObjectURL !== 'function') throw new Error('사진 읽기 실패. 다른 사진을 선택해 주세요.');
  const objectUrl = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = 'async';
  try {
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      dispose() { img.src = ''; URL.revokeObjectURL(objectUrl); },
    };
  } catch {
    URL.revokeObjectURL(objectUrl);
    throw new Error('사진 읽기 실패. 다른 사진을 선택해 주세요.');
  }
}

/** Re-encode to remove metadata, cap dimensions, and keep each saved image small. GIFs use one frame. */
export async function prepareWhiteboardImage(file) {
  if (!file || typeof file.type !== 'string' || !INPUT_TYPES.has(file.type.toLowerCase())) {
    throw new Error('JPG·PNG·WebP·GIF만 지원합니다. HEIC는 JPG로 변환해 주세요.');
  }
  if (!Number.isFinite(file.size) || file.size <= 0) throw new Error('빈 사진 파일입니다.');
  if (file.size > WHITEBOARD_LIMITS.inputBytes) throw new Error('사진은 최대 10MB입니다.');
  let decoded;
  let canvas;
  try {
    decoded = await decodeLocalImage(file);
    if (![decoded.width, decoded.height].every(size => Number.isFinite(size) && size > 0)) throw new Error('invalid dimensions');
    if (typeof document === 'undefined') throw new Error('canvas unavailable');
    canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('canvas unavailable');
    const initialScale = Math.min(1, WHITEBOARD_LIMITS.maxEdge / Math.max(decoded.width, decoded.height));
    let width = Math.max(1, Math.round(decoded.width * initialScale));
    let height = Math.max(1, Math.round(decoded.height * initialScale));
    for (let attempt = 0; attempt < 24; attempt++) {
      canvas.width = width;
      canvas.height = height;
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      context.drawImage(decoded.source, 0, 0, width, height);
      for (const quality of [0.86, 0.74, 0.62, 0.5, 0.4]) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (inspectRaster(dataUrl)) return { dataUrl, width, height };
      }
      if (width === 1 && height === 1) break;
      // Derive both dimensions from the original aspect ratio to avoid repeated
      // rounding distorting very wide or tall photos.
      const scale = initialScale * 0.8 ** (attempt + 1);
      width = Math.max(1, Math.round(decoded.width * scale));
      height = Math.max(1, Math.round(decoded.height * scale));
    }
    throw new Error('compression failed');
  } catch (error) {
    if (error?.message === '사진 읽기 실패. 다른 사진을 선택해 주세요.') throw error;
    throw new Error('사진 처리 실패. 크기를 줄여 다시 시도해 주세요.');
  } finally {
    decoded?.dispose();
    if (canvas) { canvas.width = 0; canvas.height = 0; }
  }
}
