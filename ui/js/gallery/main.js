// js/gallery/main.js — Image Gallery page logic

let galleryImages = [];
let galleryOffset = 0;
let galleryTotal = 0;
let pendingGallery = null;
const GALLERY_LIMIT = 30;
let currentLightboxId = null;
let currentLightboxSource = '';
let lightboxLastFocus = null;
let galleryDeleteInFlight = false;

document.addEventListener('DOMContentLoaded', function () {
    loadGallery();

    const searchInput = document.getElementById('gallery-search');
    let debounce;
    if (searchInput) searchInput.addEventListener('input', function () {
        clearTimeout(debounce);
        debounce = setTimeout(function () {
            galleryOffset = 0;
            loadGallery();
        }, 400);
    });

    document.getElementById('gallery-provider-filter').addEventListener('change', function () {
        galleryOffset = 0;
        loadGallery();
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') closeLightbox();
    });

    // Delegated change listener for image selection checkboxes so diff-rendered
    // cards do not need to be re-wired after every render.
    const grid = document.getElementById('gallery-grid');
    if (grid) {
        grid.addEventListener('change', function (event) {
            const input = event.target.closest('.media-select-check[data-tab="images"]');
            if (!input) return;
            event.stopPropagation();
            if (typeof toggleMediaItemSelection === 'function') {
                const payload = { id: parseInt(input.dataset.id, 10), source: input.dataset.source || '' };
                toggleMediaItemSelection('images', input.dataset.selectionKey, payload, input.checked);
            }
            if (typeof rerenderCurrentMediaTab === 'function') rerenderCurrentMediaTab();
        });
    }
});

function makeStatusNode(icon, message, title) {
    const wrap = document.createElement('div');
    wrap.className = 'empty-state pw-empty-state gallery-empty';
    wrap.innerHTML = '<div class="empty-icon pw-empty-icon gallery-empty-icon">' + (icon ? pwIcon(icon) : '') + '</div>' +
        (title ? '<h3>' + escapeHtml(title) + '</h3>' : '') +
        '<p>' + escapeHtml(message) + '</p>';
    return wrap;
}

/** Skeleton tiles while the image grid loads. */
function gallerySkeletonGrid(count) {
    if (typeof mediaSkeletonGrid === 'function') return mediaSkeletonGrid(count, 'tile');
    return makeStatusNode('', t('gallery.loading'));
}

/** "Nothing here yet" and "nothing matched" are different problems. */
function galleryEmptyState() {
    const filtered = typeof hasActiveMediaFilter === 'function' && hasActiveMediaFilter();
    if (filtered && typeof mediaNoResultsNode === 'function') return mediaNoResultsNode('image');
    return makeStatusNode('image', t('gallery.empty'), (t('media.empty_images_title') !== 'media.empty_images_title' ? t('media.empty_images_title') : ''));
}

async function loadGallery() {
    pendingGallery?.abort();
    const request = pendingGallery = new AbortController();
    const grid = document.getElementById('gallery-grid');
    const placeholder = gallerySkeletonGrid(8);
    grid.replaceChildren(placeholder);

    const q = (document.getElementById('gallery-search') || document.getElementById('media-search') || {value: ''}).value;
    const provider = document.getElementById('gallery-provider-filter').value;

    const params = new URLSearchParams({
        limit: GALLERY_LIMIT,
        offset: galleryOffset
    });
    if (q) params.set('q', q);
    if (provider) params.set('provider', provider);

    try {
        const resp = await fetch('/api/image-gallery?' + params.toString(), { signal: request.signal });
        const data = await resp.json();
        if (request.signal.aborted) return;

        if (data.status !== 'ok') {
            grid.replaceChildren(makeStatusNode('alert', data.message || t('common.error')));
            return;
        }

        galleryImages = data.images || [];
        galleryTotal = data.total || 0;

        // Populate provider filter if empty
        populateProviderFilter(galleryImages);

        if (galleryImages.length === 0) {
            grid.replaceChildren(galleryEmptyState());
            document.getElementById('gallery-pagination').classList.add('is-hidden');
            return;
        }

        renderGrid(galleryImages);
        updatePagination();
    } catch (e) {
        if (request.signal.aborted) return;
        grid.replaceChildren(makeStatusNode('alert', e.message || t('common.error')));
    } finally {
        placeholder.remove();
        if (pendingGallery === request) pendingGallery = null;
    }
}

function galleryCardSnapshot(img) {
    const sourceDB = img.source_db || '';
    const selectionKey = sourceDB + ':' + img.id;
    const selectionActive = typeof isMediaSelectionModeActive === 'function' && isMediaSelectionModeActive();
    const isSelected = selectionActive && typeof isMediaItemSelected === 'function' && isMediaItemSelected('images', selectionKey);
    return [
        img.id,
        sourceDB,
        img.web_path || '',
        img.filename || '',
        img.prompt || '',
        img.provider || '',
        img.created_at || '',
        selectionActive ? '1' : '0',
        isSelected ? '1' : '0'
    ].join('|');
}

function renderGalleryCard(img) {
    const webPath = img.web_path || ('/files/generated_images/' + img.filename);
    const promptDisplay = escapeHtml((img.prompt || '').substring(0, 100));
    const date = img.created_at ? new Date(img.created_at).toLocaleDateString() : '';
    const providerBadge = escapeHtml(img.provider || '');
    const sourceDB = img.source_db || '';
    const selectionKey = sourceDB + ':' + img.id;
    const selectionActive = typeof isMediaSelectionModeActive === 'function' && isMediaSelectionModeActive();
    const isSelected = selectionActive && typeof isMediaItemSelected === 'function' && isMediaItemSelected('images', selectionKey);
    const selectedClass = isSelected ? ' media-card-selected' : '';
    const cardLabel = img.prompt || img.filename || t('media.tab_images');

    let html = '<div class="gallery-card' + selectedClass + '" role="button" tabindex="0" data-source="' + escapeHtml(sourceDB) + '" data-media-id="' + img.id + '" data-snapshot="' + esc(galleryCardSnapshot(img)) + '" aria-label="' + escapeHtml(cardLabel) + '" onclick="handleGalleryCardClick(event, this.dataset.mediaId, this.dataset.source)">';
    if (selectionActive) {
        html += '<label class="media-select-check-wrap" onclick="event.stopPropagation()">';
        html += '<input type="checkbox" class="media-select-check" data-tab="images" data-selection-key="' + escapeHtml(selectionKey) + '" data-id="' + img.id + '" data-source="' + escapeHtml(sourceDB) + '"' + (isSelected ? ' checked' : '') + ' aria-label="' + escapeHtml(t('media.bulk_select_item')) + '">';
        html += '</label>';
    }
    html += '<img src="' + escapeHtml(webPath) + '" loading="lazy" alt="' + escapeHtml(img.prompt || '') + '">';
    html += '<div class="gallery-card-info">';
    html += '<div class="gallery-card-prompt">' + promptDisplay + '</div>';
    html += '<div class="gallery-card-meta"><span>' + providerBadge + '</span><span>' + escapeHtml(date) + '</span></div>';
    html += '</div></div>';

    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const card = tpl.content.firstElementChild;
    if (card) {
        // The card is a button for keyboards, not just for pointers.
        card.addEventListener('keydown', function (event) {
            if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
            event.preventDefault();
            handleGalleryCardClick(event, card.dataset.mediaId, card.dataset.source);
        });
    }
    return card;
}

function shouldUpdateGalleryCard(img, el) {
    return el.dataset.snapshot !== galleryCardSnapshot(img);
}

function renderGrid(images) {
    const grid = document.getElementById('gallery-grid');
    if (window.AuraDiff) {
        window.AuraDiff.render(grid, images, {
            keyFn: function (img) { return (img.source_db || '') + ':' + img.id; },
            renderFn: renderGalleryCard,
            shouldUpdate: shouldUpdateGalleryCard
        });
    } else {
        grid.replaceChildren(...images.map(renderGalleryCard));
    }
}

function updatePagination() {
    const pag = document.getElementById('gallery-pagination');
    const firstBtn = document.getElementById('gallery-first');
    const prevBtn = document.getElementById('gallery-prev');
    const nextBtn = document.getElementById('gallery-next');
    const lastBtn = document.getElementById('gallery-last');
    const info = document.getElementById('gallery-page-info');

    if (galleryTotal <= GALLERY_LIMIT) {
        pag.classList.add('is-hidden');
        return;
    }

    pag.classList.remove('is-hidden');
    const isFirstPage = galleryOffset === 0;
    const isLastPage = galleryOffset + GALLERY_LIMIT >= galleryTotal;
    if (firstBtn) firstBtn.disabled = isFirstPage;
    prevBtn.disabled = isFirstPage;
    nextBtn.disabled = isLastPage;
    if (lastBtn) lastBtn.disabled = isLastPage;

    const page = Math.floor(galleryOffset / GALLERY_LIMIT) + 1;
    const pages = Math.ceil(galleryTotal / GALLERY_LIMIT);
    info.textContent = typeof mediaPageInfo === 'function'
        ? mediaPageInfo(page, pages, galleryTotal)
        : page + ' / ' + pages + ' (' + galleryTotal + ' ' + t('gallery.images') + ')';
}

function galleryLastOffset() {
    return Math.max(0, (Math.ceil(galleryTotal / GALLERY_LIMIT) - 1) * GALLERY_LIMIT);
}

function galleryFirst() {
    if (typeof clearCurrentMediaSelection === 'function') clearCurrentMediaSelection(false);
    galleryOffset = 0;
    loadGallery();
}

function galleryPrev() {
    if (typeof clearCurrentMediaSelection === 'function') clearCurrentMediaSelection(false);
    galleryOffset = Math.max(0, galleryOffset - GALLERY_LIMIT);
    loadGallery();
}

function galleryNext() {
    if (typeof clearCurrentMediaSelection === 'function') clearCurrentMediaSelection(false);
    galleryOffset += GALLERY_LIMIT;
    loadGallery();
}

function galleryLast() {
    if (typeof clearCurrentMediaSelection === 'function') clearCurrentMediaSelection(false);
    galleryOffset = galleryLastOffset();
    loadGallery();
}

function populateProviderFilter(images) {
    const sel = document.getElementById('gallery-provider-filter');
    if (sel.options.length > 1) return; // Already populated
    const providers = new Set();
    images.forEach(function (img) {
        if (img.provider) providers.add(img.provider);
    });
    providers.forEach(function (p) {
        const opt = document.createElement('option');
        opt.value = p;
        opt.textContent = p;
        sel.appendChild(opt);
    });
}

function findGalleryImage(id, source) {
    const numericID = parseInt(id);
    return galleryImages.find(function (i) {
        return i.id === numericID && (!source || i.source_db === source);
    }) || galleryImages.find(function (i) {
        return i.id === numericID;
    });
}

function openLightbox(id, source = '') {
    const img = findGalleryImage(id, source);
    if (!img) return;

    currentLightboxId = img.id;
    currentLightboxSource = img.source_db || '';
    const webPath = img.web_path || ('/files/generated_images/' + img.filename);

    const lightboxImg = document.getElementById('lightbox-img');
    lightboxImg.src = webPath;
    lightboxImg.alt = img.prompt || img.filename || t('media.tab_images');
    document.getElementById('lightbox-download').href = webPath;

    let meta = '';
    meta += '<div><strong>' + t('gallery.prompt') + ':</strong> ' + escapeHtml(img.prompt || '') + '</div>';
    if (img.enhanced_prompt) {
        meta += '<div><strong>' + t('gallery.enhanced_prompt') + ':</strong> ' + escapeHtml(img.enhanced_prompt) + '</div>';
    }
    meta += '<div><strong>' + t('gallery.provider') + ':</strong> ' + escapeHtml(img.provider || '') + ' · <strong>' + t('gallery.model') + ':</strong> ' + escapeHtml(img.model || '') + '</div>';
    meta += '<div><strong>' + t('gallery.size') + ':</strong> ' + escapeHtml(img.size || '') + ' · <strong>' + t('gallery.quality') + ':</strong> ' + escapeHtml(img.quality || '') + '</div>';
    if (img.generation_time_ms) {
        meta += '<div><strong>' + t('gallery.duration') + ':</strong> ' + (img.generation_time_ms / 1000).toFixed(1) + 's</div>';
    }
    if (img.cost_estimate) {
        meta += '<div><strong>' + t('gallery.cost') + ':</strong> $' + img.cost_estimate.toFixed(4) + '</div>';
    }
    if (img.created_at) {
        meta += '<div><strong>' + t('gallery.date') + ':</strong> ' + new Date(img.created_at).toLocaleString() + '</div>';
    }
    document.getElementById('lightbox-meta').innerHTML = meta;

    const lightbox = document.getElementById('lightbox');
    lightbox.classList.remove('is-hidden');
    // Hand the focus to the dialog so Escape and Tab work where the user expects.
    if (!lightbox.contains(document.activeElement)) {
        lightboxLastFocus = document.activeElement;
        const closeBtn = lightbox.querySelector('.lightbox-close');
        if (closeBtn) closeBtn.focus();
    }
}

function closeLightbox(event) {
    if (event && event.target !== document.getElementById('lightbox')) return;
    document.getElementById('lightbox').classList.add('is-hidden');
    currentLightboxId = null;
    currentLightboxSource = '';
    // Return the focus to the card that opened the dialog.
    if (lightboxLastFocus && document.contains(lightboxLastFocus)) {
        lightboxLastFocus.focus();
    }
    lightboxLastFocus = null;
}

function handleGalleryCardClick(event, id, source = '') {
    if (typeof handleMediaGalleryCardClick === 'function' && handleMediaGalleryCardClick(event, id, source)) {
        return;
    }
    openLightbox(id, source);
}

async function galleryDeleteCurrent() {
    if (currentLightboxId === null) return;

    const id = currentLightboxId;
    const source = currentLightboxSource;
    const confirmed = await showConfirm(t('common.confirm_title'), t('gallery.confirm_delete'));
    if (!confirmed) return;
    await deleteGalleryImage(id, source);
}

async function deleteGalleryImage(id, source = '') {
    if (galleryDeleteInFlight) return;
    galleryDeleteInFlight = true;
    setGalleryDeleteBusy(true);
    var img = findGalleryImage(id, source);
    var sourceDB = source || (img && img.source_db ? img.source_db : '');

    try {
        var url = '/api/image-gallery/' + id;
        if (sourceDB) url += '?source=' + encodeURIComponent(sourceDB);
        const resp = await fetch(url, { method: 'DELETE' });
        const data = await resp.json();
        if (data.status === 'ok') {
            closeLightbox();
            loadGallery();
        } else {
            showToast(data.message || t('common.error'), 'error');
        }
    } catch (e) {
        showToast(e.message || t('common.error'), 'error');
    } finally {
        galleryDeleteInFlight = false;
        setGalleryDeleteBusy(false);
    }
}

function setGalleryDeleteBusy(busy) {
    const lightboxBtn = document.getElementById('lightbox-delete');
    if (lightboxBtn) {
        lightboxBtn.disabled = busy;
    }
}

function escapeHtml(str) {
    return escAttr(str == null ? '' : String(str));
}
