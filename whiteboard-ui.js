const COLORS = [
  ['butter', '노랑'],
  ['pink', '분홍'],
  ['mint', '초록'],
  ['lilac', '보라'],
];
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const safeColor = value => COLORS.some(([color]) => color === value) ? value : 'butter';
const safeImage = value => typeof value === 'string' && /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : '';

function postDate(createdAt) {
  if (!Number.isFinite(createdAt) || createdAt <= 0) return '';
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return '';
  const label = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('.');
  return `<time datetime="${date.toISOString()}" title="${escape(date.toLocaleString('ko-KR'))}">${label}</time>`;
}

function renderComposer(composer) {
  const color = safeColor(composer.color);
  const imageUrl = safeImage(composer.image?.dataUrl);
  const busy = composer.saving || composer.processing;
  const hasContent = String(composer.text || '').trim() || imageUrl;
  return `<div id="wb-composer" class="wb-composer wb-color-${color}">
    <fieldset${busy ? ' disabled' : ''}>
      <div class="wb-composer-head"><h3>새 글</h3><button type="button" class="wb-text-button" data-act="wbclose" aria-label="작성 취소">취소</button></div>
      <div class="wb-composer-fields">
        <div class="wb-name-field"><label for="wbName">이름 <span>(선택)</span></label><input id="wbName" name="wbName" type="text" maxlength="24" autocomplete="nickname" placeholder="익명" value="${escape(composer.name || '')}"></div>
        <div class="wb-text-field"><label for="wbText">내용 <span>(선택)</span></label><textarea id="wbText" name="wbText" rows="3" maxlength="500" placeholder="내용 입력" aria-describedby="wbCount">${escape(composer.text || '')}</textarea><span id="wbCount" class="wb-count">${String(composer.text || '').length} / 500</span></div>
      </div>
      ${imageUrl ? `<div class="wb-attachment"><img src="${imageUrl}" alt="첨부할 사진 미리보기"><button type="button" class="wb-text-button" data-act="wbremoveimage">사진 삭제</button></div>` : ''}
      <div class="wb-composer-tools">
        <div class="wb-file-field"><label for="wbFile" class="wb-file-label"><span aria-hidden="true">＋</span> ${imageUrl ? '사진 변경' : '사진 추가'}</label><input id="wbFile" name="wbFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif" aria-describedby="wbFileHint"><span id="wbFileHint" class="wb-file-hint">최대 10MB · 자동 압축 · GIF 첫 프레임</span></div>
        <div class="wb-colors" role="group" aria-label="메모 색">${COLORS.map(([value, label]) => `<button type="button" class="wb-swatch wb-color-${value}" data-act="wbcolor" data-color="${value}" aria-label="${label}" title="${label}" aria-pressed="${color === value}"><span aria-hidden="true">${color === value ? '✓' : ''}</span></button>`).join('')}</div>
      </div>
      <div class="wb-composer-bottom"><span class="wb-shared-hint">공용 게시판 · 누구나 삭제 가능</span><button type="button" class="btn wb-save" data-act="wbsave"${!hasContent || busy ? ' disabled' : ''}>${composer.saving ? '저장 중…' : '등록'}</button></div>
    </fieldset>
    ${composer.processing ? '<p class="wb-status" role="status">사진 처리 중…</p>' : ''}
    ${composer.error ? `<p class="wb-error" role="alert">${escape(composer.error)}</p>` : ''}
  </div>`;
}

function renderPost(post, index, imageCache, deleting) {
  const id = escape(post.id);
  const imageUrl = safeImage(imageCache?.[post.id]);
  const name = String(post.name || '').trim() || '익명';
  const isDeleting = deleting === post.id;
  return `<article class="wb-post ${post.hasImage ? 'wb-polaroid' : 'wb-sticky'} wb-color-${safeColor(post.color)} wb-tilt-${index % 4}" aria-label="${escape(name)}의 ${post.hasImage ? '사진' : '메모'}">
    <span class="wb-tape" aria-hidden="true"></span>
    ${post.hasImage ? `<button type="button" class="wb-photo-trigger${imageUrl ? '' : ' wb-image-loading'}" data-act="wbphoto" data-id="${id}" data-wb-image="${id}" aria-label="${escape(name)}의 사진 크게 보기">${imageUrl ? `<img src="${imageUrl}" alt="${escape(name)}이 남긴 사진" loading="lazy" decoding="async">` : '<span class="wb-photo-placeholder"><span class="wb-picture-icon" aria-hidden="true"></span><span>사진 보기</span></span>'}<span class="wb-photo-zoom" aria-hidden="true">↗</span></button>` : ''}
    <div class="wb-post-content">${post.text ? `<p class="wb-post-text">${escape(post.text)}</p>` : ''}<div class="wb-post-meta"><span class="wb-author">${escape(name)}</span>${postDate(post.createdAt)}</div></div>
    <div class="wb-post-actions"><button type="button" class="wb-delete" data-act="wbdelete" data-id="${id}" aria-label="${escape(name)}의 ${post.hasImage ? '사진' : '메모'} 삭제"${isDeleting ? ' disabled' : ''}>${isDeleting ? '삭제 중…' : '삭제'}</button></div>
  </article>`;
}

export function renderWhiteboard({posts = [], loading = false, error = '', composer = null, filter = 'all', expanded = false, deleting = null, imageCache = {}, loadMore = false} = {}) {
  const filtered = filter === 'photo' ? posts.filter(post => post.hasImage) : posts;
  const visible = expanded ? filtered : filtered.slice(0, 6);
  return `<section class="wb-wall" aria-labelledby="wb-title">
    <div class="wb-header">
      <div><h2 id="wb-title">동방 화이트보드</h2></div>
      <button type="button" class="btn wb-open" data-act="wbopen" aria-expanded="${!!composer}" aria-controls="wb-composer">＋ 작성</button>
    </div>
    <div class="wb-board">
      ${composer ? renderComposer(composer) : ''}
      <div class="wb-toolbar"><div class="wb-filter" role="group" aria-label="화이트보드 보기"><button type="button" data-act="wbfilter" data-filter="all" aria-pressed="${filter !== 'photo'}">모두</button><button type="button" data-act="wbfilter" data-filter="photo" aria-pressed="${filter === 'photo'}">사진만</button></div></div>
      ${error ? `<div class="wb-error" role="alert">${escape(error)} <button type="button" class="wb-text-button" data-act="wbretry">재시도</button></div>` : ''}
      ${loading && !posts.length ? '<div class="wb-empty wb-loading" role="status"><span class="wb-blank-note" aria-hidden="true"><i></i><i></i><i></i></span><p>불러오는 중…</p></div>' : visible.length ? `<div class="wb-grid">${visible.map((post, index) => renderPost(post, index, imageCache, deleting)).join('')}</div>` : error ? '' : `<div class="wb-empty"><span class="wb-blank-note" aria-hidden="true"><i></i><i></i><i></i></span><h3>${filter === 'photo' ? '사진이 없습니다.' : '게시물이 없습니다.'}</h3></div>`}
      ${loadMore || filtered.length > visible.length ? '<div class="wb-more"><button type="button" class="btn ghost" data-act="wbmore">더 보기 <span aria-hidden="true">↓</span></button></div>' : ''}
    </div>
  </section>`;
}

export function renderWhiteboardPhoto(post, dataUrl) {
  if (!post) return '';
  const imageUrl = safeImage(dataUrl);
  const name = String(post.name || '').trim() || '익명';
  return `<div class="modal-backdrop wb-photo-backdrop" data-act="wbphotoclose"><div class="modal wb-photo-modal" role="dialog" aria-modal="true" aria-labelledby="wb-photo-title" data-act="modal-noop"><div class="modal-head"><h2 id="wb-photo-title">${escape(name)}의 사진</h2><button type="button" class="modal-x" data-act="wbphotoclose" aria-label="사진 닫기">×</button></div><div class="modal-body">${imageUrl ? `<img class="wb-full-photo" src="${imageUrl}" alt="${escape(name)}이 남긴 사진">` : '<p class="wb-status" role="status">사진 불러오는 중…</p>'}${post.text ? `<p class="wb-photo-caption">${escape(post.text)}</p>` : ''}<div class="wb-photo-date">${postDate(post.createdAt)}</div></div></div></div>`;
}
