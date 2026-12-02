const areaFormat = new Intl.NumberFormat('it-IT', {maximumFractionDigits:2});
const options = document.querySelectorAll('.notes details');
const labels = {direzione:'Disegno di posa', giunti:'Incontro dei listelli', luce:'Luce radente'};
for (const item of options) {
  item.addEventListener('toggle', () => {
    if (!item.open) return;
    for (const other of options) if (other !== item) other.open = false;
    document.querySelector('.study').dataset.mode = item.dataset.view;
    document.querySelector('#view-label').textContent = labels[item.dataset.view];
  });
}
const form = document.querySelector('#request');
if (form) {
  const fields = form.elements;
  const pattern = fields.disegno;
  const scope = document.querySelector('#request-fields');
  const unknown = Array.from(fields.intervento.options).find(option => option.dataset.service === 'da-valutare');
  const toToggle = {
    pattern: document.querySelector('#disegno-field'),
    surface: fields.superficie.parentElement,
    stairs: fields.gradini.parentElement,
    skirting: document.querySelector('#battiscopa-field'),
    length: document.querySelector('#metri-field'),
  };

  function showField(container, control, visible, required = false) {
    container.hidden = !visible;
    control.disabled = !visible;
    control.required = visible && required;
  }

  function updateForm() {
    const mode = fields.tipo.value;
    const quote = mode === 'preventivo';
    scope.hidden = scope.disabled = !mode;
    unknown.hidden = unknown.disabled = quote;
    if (quote && unknown.selected) fields.intervento.value = '';
    if (mode === 'sopralluogo' && !fields.intervento.value) unknown.selected = true;
    const service = fields.intervento.selectedOptions[0]?.dataset.service;
    const floor = ['posa-parquet', 'levigatura-parquet', 'posa-pvc-spc-lvt'].includes(service);
    const stairs = ['scale-in-opera', 'levigatura-scale'].includes(service);
    const undecided = service === 'da-valutare';
    const skirtingOnly = service === 'battiscopa';
    showField(toToggle.pattern, pattern, service === 'posa-parquet', quote);
    showField(document.querySelector('#finitura-field'), fields.finitura, service === 'levigatura-parquet');
    showField(document.querySelector('#legno-field'), fields.legno, service === 'posa-parquet');
    const adviceOption = pattern.querySelector('[value="consiglio"]');
    adviceOption.hidden = adviceOption.disabled = quote;
    if (quote && adviceOption.selected) pattern.value = '';
    showField(toToggle.surface, fields.superficie, floor || undecided, quote && floor);
    showField(toToggle.stairs, fields.gradini, stairs || undecided, quote && stairs);
    toToggle.skirting.hidden = toToggle.skirting.disabled = !(floor || stairs || undecided || skirtingOnly);
    fields.includiBattiscopa.closest('label').hidden = skirtingOnly;
    showField(toToggle.length, fields.metri, !toToggle.skirting.disabled && (skirtingOnly || fields.includiBattiscopa.checked), quote && skirtingOnly);
    fields.comune.required = quote;
    fields.comune.previousElementSibling.textContent = quote ? 'Comune dell’intervento' : 'Comune dell’intervento (facoltativo)';
    fields.intervento.required = quote;
    fields.metri.previousElementSibling.textContent = quote && skirtingOnly ? 'Metri lineari indicativi' : 'Metri lineari indicativi (facoltativi)';
  }
  form.addEventListener('change', updateForm);
  function selectService(key) {
    const option = Array.from(form.elements.intervento.options).find(item => item.dataset.service === key);
    if (option) {
      form.elements.intervento.value = option.value;
      form.dispatchEvent(new Event('input'));
    }
  }
  function applyRequestParams(params) {
    const mode = params.get('tipo');
    if (mode === 'preventivo' || mode === 'sopralluogo') fields.tipo.value = mode;
    selectService(params.get('intervento'));
    const choice = params.get('disegno');
    if (choice && Array.from(pattern.options).some(option => option.value === choice)) pattern.value = choice;
    else if (params.has('intervento')) pattern.value = '';
    const finish = params.get('finitura');
    if (finish === 'acqua' || finish === 'poliestere') fields.finitura.value = finish;
    else if (params.has('intervento')) fields.finitura.value = '';
    const wood = params.get('legno');
    if (wood && Array.from(fields.legno.options).some(option => option.value === wood)) fields.legno.value = wood;
    else if (params.has('intervento')) fields.legno.value = '';
    updateForm();
    const area = Number(params.get('superficie'));
    if (Number.isFinite(area) && area >= 0.1 && area <= 120000) {
      form.elements.superficie.value = area;
      form.dispatchEvent(new Event('input'));
    }
  }
  applyRequestParams(new URLSearchParams(location.search));
  const offlinePages = document.querySelectorAll('[data-preview-page]');
  if (offlinePages.length) {
    function displayRoute() {
      const [route, query] = location.hash.slice(1).split('?');
      const target = Array.from(offlinePages).find(page => page.dataset.previewPage === route);
      const current = target || offlinePages[0];
      for (const page of offlinePages) page.hidden = page !== current;
      if (route === 'sopralluogo') applyRequestParams(new URLSearchParams(query));
      document.title = current.dataset.previewTitle;
      if (target || !route || route === 'main') window.scrollTo({top:0, behavior:'instant'});
      else document.getElementById(route)?.scrollIntoView();
    }
    window.addEventListener('hashchange', displayRoute);
    displayRoute();
  }
  form.hidden = false;
  const draft = document.querySelector('#draft');
  const direct = document.querySelector('#send-direct');
  const status = document.querySelector('#send-result');
  let deliveryKey;
  form.addEventListener('input', () => {
    draft.hidden = true;
    status.textContent = '';
    deliveryKey = undefined;
  });
  direct.elements.reply.addEventListener('input', () => { deliveryKey = undefined; });
  if (!offlinePages.length && location.protocol === 'https:' && location.hostname !== 'michtru.github.io') {
    fetch('/api/sopralluogo', {cache:'no-store'})
      .then(response => response.ok ? response.json() : null)
      .then(config => { direct.hidden = config?.enabled !== true; })
      .catch(() => { direct.hidden = true; });
  }
  direct.addEventListener('submit', async event => {
    event.preventDefault();
    const button = direct.querySelector('button');
    button.disabled = true;
    status.textContent = 'Invio in corso…';
    const service = fields.intervento.selectedOptions[0]?.dataset.service;
    deliveryKey ??= crypto.randomUUID();
    try {
      const response = await fetch('/api/sopralluogo', {
        method:'POST',
        headers:{'Content-Type':'application/json','Idempotency-Key':deliveryKey},
        body:JSON.stringify({
          intervento: service === 'levigatura-parquet' ? 'esistente' : service === 'posa-parquet' ? 'nuovo' : 'altro',
          comune: fields.comune.value.trim() || 'Da concordare',
          descrizione: document.querySelector('#message').textContent,
          metodo:'email',
          recapito:direct.elements.reply.value.trim(),
        }),
      });
      const result = await response.json();
      if (response.status !== 202 || result.ok !== true) throw new Error();
      status.textContent = 'Richiesta presa in carico per il recapito ad Alessandro.';
    } catch {
      status.textContent = 'Invio non confermato. Puoi riprovare o usare WhatsApp o email.';
      button.disabled = false;
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const {intervento, comune, superficie, descrizione, gradini, metri, includiBattiscopa} = fields;
    const purpose = fields.tipo.value === 'preventivo' ? 'Preventivo' : 'Sopralluogo';
    const lines = ['Buongiorno Alessandro,', 'vorrei richiedere: ' + purpose.toLowerCase() + '.'];
    if (intervento.value) lines.push('Lavorazione: ' + intervento.value + '.');
    if (!pattern.disabled && pattern.value) lines.push('Disegno di posa: ' + pattern.selectedOptions[0].textContent + '.');
    if (!fields.finitura.disabled && fields.finitura.value) lines.push('Finitura preferita: ' + fields.finitura.selectedOptions[0].textContent + '.');
    if (!fields.legno.disabled && fields.legno.value) lines.push('Legno preferito: ' + fields.legno.selectedOptions[0].textContent + '.');
    if (comune.value.trim()) lines.push('Comune: ' + comune.value.trim() + '.');
    if (!superficie.disabled && superficie.value) lines.push('Superficie indicativa: ' + areaFormat.format(superficie.valueAsNumber) + ' m².');
    if (!gradini.disabled && gradini.value) lines.push('Gradini: ' + gradini.value + '.');
    if (!toToggle.skirting.disabled && includiBattiscopa.checked && !includiBattiscopa.closest('label').hidden) lines.push('Battiscopa: da includere.');
    if (!metri.disabled && metri.value) lines.push('Battiscopa: ' + areaFormat.format(metri.valueAsNumber) + ' metri lineari indicativi.');
    if (descrizione.value.trim()) lines.push('', descrizione.value.trim());
    const message = lines.join('\n');
    document.querySelector('#message').textContent = message;
    const wa = document.querySelector('.direct a[data-wa]').href;
    const email = document.querySelector('.direct a[data-mail]').href;
    document.querySelector('#whatsapp').href = wa + '?text=' + encodeURIComponent(message);
    document.querySelector('#email').href = email + '?subject=' + encodeURIComponent(purpose + (intervento.value ? ' · ' + intervento.value : '')) + '&body=' + encodeURIComponent(message);
    direct.querySelector('button').disabled = false;
    draft.hidden = false;
    draft.querySelector('h3').focus();
  });
}

const filters = document.querySelector('.service-filters');
if (filters) {
  const groups = document.querySelectorAll('.showcase-group');
  const status = document.querySelector('.filter-status');
  filters.hidden = false;
  status.hidden = false;
  const buttons = Array.from(filters.querySelectorAll('button'));
  const keys = ['pavimenti', 'scale', 'oggetti'];
  function showCategory(value) {
    for (const option of buttons) {
      option.setAttribute('aria-pressed', String(option.dataset.filter === value));
    }
    let count = 0;
    for (const group of groups) {
      group.hidden = value !== 'all' && value !== group.dataset.category;
      if (!group.hidden) count += group.querySelectorAll('.showcase-card').length;
    }
    status.textContent = count + ' servizi';
  }
  function applyCategoryFromURL() {
    const key = new URLSearchParams(location.search).get('categoria');
    const index = keys.indexOf(key);
    showCategory(index < 0 ? 'all' : String(index));
  }
  filters.addEventListener('click', event => {
    const button = event.target.closest('button[data-filter]');
    if (!button) return;
    const value = button.dataset.filter;
    showCategory(value);
    if (location.protocol === 'file:' || document.querySelector('[data-preview-page]')) return;
    const url = new URL(location.href);
    if (value === 'all') url.searchParams.delete('categoria');
    else url.searchParams.set('categoria', keys[Number(value)]);
    url.hash = 'lavorazioni';
    history.replaceState(history.state, '', url.href);
  });
  if (new URLSearchParams(location.search).has('categoria')) applyCategoryFromURL();
  window.addEventListener('popstate', applyCategoryFromURL);
}

const patternDialog = document.querySelector('#pattern-dialog');
if (patternDialog?.showModal) {
  const image = patternDialog.querySelector('img');
  for (const button of document.querySelectorAll('.pattern-zoom')) {
    button.hidden = false;
    button.addEventListener('click', () => {
      const card = button.closest('.layout-option');
      const title = card.querySelector('h3').textContent;
      patternDialog.querySelector('h3').textContent = title;
      image.src = card.querySelector('img').src;
      image.alt = 'Schema di posa: ' + title;
      patternDialog.showModal();
    });
  }
}

const feedbackForm = document.querySelector('#feedback-form');
if (feedbackForm) {
  const review = document.querySelector('#feedback-review');
  feedbackForm.hidden = false;
  feedbackForm.addEventListener('input', () => {
    review.hidden = true;
    feedbackForm.elements.commento.setCustomValidity('');
  });
  feedbackForm.addEventListener('submit', event => {
    event.preventDefault();
    const {nome, servizio, commento} = feedbackForm.elements;
    if (commento.value.trim().length < 10) {
      commento.setCustomValidity('Scrivi almeno dieci caratteri per raccontare la tua esperienza.');
      commento.reportValidity();
      return;
    }
    const parts = ['Buongiorno Alessandro,', 'vorrei condividere questo feedback.'];
    if (nome.value.trim()) parts.push('Nome: ' + nome.value.trim());
    if (servizio.value) parts.push('Lavorazione: ' + servizio.value);
    parts.push('', commento.value.trim());
    const message = parts.join('\n');
    review.querySelector('.feedback-message').textContent = message;
    const destination = document.querySelector('.feedback-grid [data-mail]').href;
    review.querySelector('.feedback-send').href = destination + '?subject=' + encodeURIComponent('Feedback sul lavoro') + '&body=' + encodeURIComponent(message);
    review.hidden = false;
    review.querySelector('h3').focus();
  });
}

const woodTrack = document.querySelector('#wood-track');
if (woodTrack) {
  const carousel = woodTrack.closest('.wood-carousel');
  const arrows = carousel.querySelector('.wood-arrows');
  const previous = arrows.querySelector('.wood-prev');
  const next = arrows.querySelector('.wood-next');
  const pagination = carousel.querySelector('.wood-pagination');
  const dots = pagination.querySelectorAll('.wood-dots span');
  const position = pagination.querySelector('.wood-position');
  const slides = Array.from(woodTrack.querySelectorAll('.wood-slide'));
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let selected = -1;

  function activeIndex() {
    const left = woodTrack.getBoundingClientRect().left;
    return slides.reduce((nearest, slide, index) =>
      Math.abs(slide.getBoundingClientRect().left - left) < Math.abs(slides[nearest].getBoundingClientRect().left - left)
        ? index : nearest, 0);
  }

  function updateSelection() {
    const index = activeIndex();
    if (selected === index) return;
    selected = index;
    previous.setAttribute('aria-disabled', String(index === 0));
    next.setAttribute('aria-disabled', String(index === slides.length - 1));
    dots.forEach((dot, offset) => dot.classList.toggle('is-current', offset === index));
    position.textContent = slides[index].querySelector('h3').textContent + ' · ' + (index + 1) + ' di ' + slides.length;
  }

  function moveTo(index) {
    const target = slides[Math.max(0, Math.min(slides.length - 1, index))];
    const left = woodTrack.scrollLeft + target.getBoundingClientRect().left - woodTrack.getBoundingClientRect().left;
    woodTrack.scrollTo({left, behavior: reducedMotion.matches ? 'instant' : 'smooth'});
  }

  arrows.hidden = false;
  pagination.hidden = false;
  previous.addEventListener('click', () => moveTo(activeIndex() - 1));
  next.addEventListener('click', () => moveTo(activeIndex() + 1));
  woodTrack.addEventListener('scroll', () => {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; updateSelection(); });
  }, {passive: true});
  woodTrack.addEventListener('keydown', event => {
    if (event.target !== woodTrack || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') moveTo(0);
    else if (event.key === 'End') moveTo(slides.length - 1);
    else moveTo(activeIndex() + (event.key === 'ArrowLeft' ? -1 : 1));
  });
  updateSelection();
}

const intro = document.querySelector('#site-intro');
const introMotion = matchMedia('(prefers-reduced-motion: reduce)');
const introKey = 'trudu-welcome-seen';

function hasSeenIntro() {
  try {
    return localStorage.getItem(introKey) === '1' || sessionStorage.getItem(introKey) === '1';
  } catch {
    return false;
  }
}

function rememberIntro() {
  try {
    sessionStorage.setItem(introKey, '1');
    localStorage.setItem(introKey, '1');
  } catch {
    // Il sito funziona anche con la memorizzazione disattivata.
  }
}

function playIntro() {
  rememberIntro();
  if (!intro?.showModal || intro.open || introMotion.matches) return;
  intro.showModal();
  document.documentElement.classList.add('intro-playing');
  window.scrollTo({top: 0, behavior:'instant'});
  const timeout = setTimeout(() => intro.close(), 1450);
  intro.addEventListener('close', () => {
    clearTimeout(timeout);
    document.documentElement.classList.remove('intro-playing');
  }, {once:true});
}

if (intro) {
  intro.querySelector('.intro-skip').addEventListener('click', () => intro.close());
  window.addEventListener('pagehide', () => { if (intro.open) intro.close(); });
  const url = new URL(location.href);
  const requested = url.searchParams.get('intro') === '1';
  if (requested) {
    url.searchParams.delete('intro');
    history.replaceState(history.state, '', url.href);
  }
  const returning = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
  if ((requested || (!hasSeenIntro() && !returning)) && !location.hash) playIntro();
}
for (const homeLink of document.querySelectorAll('[data-home-entry], .crumbs a[href="/trudu-parquet/"]')) {
  homeLink.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || introMotion.matches) return;
    if (intro && !document.querySelector('[data-preview-page]')) {
      event.preventDefault();
      if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
      playIntro();
    } else if (location.protocol !== 'file:' && !document.querySelector('[data-preview-page]')) {
      event.preventDefault();
      const home = new URL(homeLink.href);
      home.searchParams.set('intro', '1');
      location.assign(home.href);
    }
  });
}

if ('IntersectionObserver' in window && !introMotion.matches) {
  const appear = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('section-entered');
      appear.unobserve(entry.target);
    }
  }, {threshold:.1});
  for (const section of document.querySelectorAll('.maker, .request-entry, .wood-carousel .heading-row')) appear.observe(section);
}
