const $ = (selector) => document.querySelector(selector);
const video = $('#vsl');
const player = $('[data-player]');
const toggle = $('#play-toggle');
const progress = $('#video-progress-fill');
let controlTimeout;

// The campaign player intentionally exposes only play/pause, with no time labels.
video.controls = false;
toggle.hidden = false;
const syncVideo = () => {
  const playing = !video.paused && !video.ended;
  player.classList.toggle('is-playing', playing);
  if (video.currentTime > 0 || playing) player.classList.add('has-started');
  toggle.setAttribute('aria-label', playing ? 'Pausar video' : 'Reproducir video');
  if (Number.isFinite(video.duration) && video.duration > 0) {
    progress.style.transform = `scaleX(${Math.min(1, video.currentTime / video.duration)})`;
  }
};
async function playPause() {
  if (!video.paused) return video.pause();
  try {
    $('#video-error').hidden = true;
    player.classList.remove('controls-visible');
    await video.play();
  } catch {
    $('#video-error').hidden = false;
  }
}
toggle.addEventListener('click', playPause);
for (const name of ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata']) video.addEventListener(name, syncVideo);
video.addEventListener('error', () => { $('#video-error').hidden = false; });
player.addEventListener('pointermove', () => {
  if (video.paused) return;
  clearTimeout(controlTimeout);
  player.classList.add('controls-visible');
  controlTimeout = setTimeout(() => player.classList.remove('controls-visible'), 1100);
});
player.addEventListener('pointerleave', () => player.classList.remove('controls-visible'));

const form = $('#lead-form');
const fieldsets = [...form.querySelectorAll('[data-step]')];
const stepNames = ['Tu viaje', 'Tu colegio', 'Tu contacto'];
const data = {};
let step = 0;
let sending = false;
let requestId = crypto.randomUUID();
const destinations = { camboriu: 'Camboriú', bariloche: 'Bariloche', 'carlos-paz': 'Carlos Paz', otro: 'Otro destino', 'por-definir': 'Destino por definir' };
const year = new Date().getFullYear();
for (let value = year; value <= year + 3; value++) {
  const option = document.createElement('option');
  option.value = String(value);
  option.textContent = String(value);
  $('#anioViaje').append(option);
}

function readStep() {
  for (const element of fieldsets[step].querySelectorAll('input, select')) {
    if (element.type === 'radio') {
      if (element.checked) data[element.name] = element.value;
    } else if (element.type === 'checkbox') data[element.name] = element.checked;
    else data[element.name] = element.value.trim();
  }
  data.tipoViaje = data.egresados ? 'egresados' : 'por-definir';
}
function setError(name, message) {
  const error = form.querySelector(`[data-error="${name}"]`);
  if (!error) return;
  error.id = `error-${name}`;
  error.textContent = message;
  for (const input of form.querySelectorAll(`[name="${name}"]`)) {
    input.setAttribute('aria-invalid', String(Boolean(message)));
    const base = input.id === 'whatsapp' ? 'phone-help' : '';
    if (message) input.setAttribute('aria-describedby', `${base} ${error.id}`.trim());
    else if (base) input.setAttribute('aria-describedby', base);
    else input.removeAttribute('aria-describedby');
  }
}
function validate() {
  readStep();
  const errors = {};
  if (step === 0) {
    if (!data.rol) errors.rol = 'Elegí quién está haciendo la consulta.';
    if (!data.destino) errors.destino = 'Elegí un destino.';
  } else if (step === 1) {
    for (const [name, label] of Object.entries({ localidad: 'tu localidad', colegio: 'el colegio' })) {
      if (!data[name] || data[name].length < 2) errors[name] = `Completá ${label}.`;
    }
    if (!data.anioViaje) errors.anioViaje = 'Elegí el año del viaje.';
  } else {
    if (!data.nombre || data.nombre.length < 3) errors.nombre = 'Escribí tu nombre y apellido.';
    const digits = (data.whatsapp || '').replace(/\D/g, '');
    if (!/^[+\d\s().-]+$/.test(data.whatsapp || '') || digits.length < 10 || digits.length > 15 || /^([0-9])\1+$/.test(digits)) errors.whatsapp = 'Revisá el número: incluí código de país y de área.';
    if (!data.consentimiento) errors.consentimiento = 'Necesitamos tu autorización para contactarte por esta consulta.';
  }
  for (const error of fieldsets[step].querySelectorAll('[data-error]')) setError(error.dataset.error, errors[error.dataset.error] || '');
  if (Object.keys(errors).length) fieldsets[step].querySelector(`[name="${Object.keys(errors)[0]}"]`)?.focus();
  return Object.keys(errors).length === 0;
}
function showStep(nextStep, focus = true) {
  step = nextStep;
  fieldsets.forEach((fieldset, index) => {
    fieldset.hidden = index !== step;
    fieldset.disabled = index !== step;
  });
  $('#step-description').textContent = stepNames[step];
  $('#step-count').textContent = `${step + 1} / ${fieldsets.length}`;
  [...document.querySelectorAll('.steps li')].forEach((item, index) => {
    item.classList.toggle('complete', index < step);
    if (index === step) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
  $('#back').hidden = step === 0;
  $('#next').textContent = step === fieldsets.length - 1 ? 'Quiero que me contacten' : 'Continuar';
  $('#form-error').hidden = true;
  if (focus) {
    const legend = fieldsets[step].querySelector('legend');
    legend.tabIndex = -1;
    legend.focus({ preventScroll: true });
    if (matchMedia('(max-width:700px)').matches) $('.form-shell').scrollIntoView({ behavior: 'instant', block: 'start' });
  }
}
form.addEventListener('change', (event) => {
  const input = event.target;
  if (input.name) setError(input.name, '');
});
$('#back').addEventListener('click', () => {
  if (sending) return;
  readStep();
  showStep(Math.max(0, step - 1));
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (sending || !validate()) return;
  if (step < fieldsets.length - 1) return showStep(step + 1);
  sending = true;
  const button = $('#next');
  button.disabled = true;
  $('#back').disabled = true;
  button.textContent = 'Enviando…';
  const params = new URLSearchParams(location.search);
  const campaign = {};
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) if (params.get(key)) campaign[key] = params.get(key).slice(0, 150);
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 15000);
  try {
    const response = await fetch('/api/public/campana/consultas', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestId },
      body: JSON.stringify({ ...data, website: $('#website').value, campaign }), signal: abort.signal
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || 'No pudimos confirmar la consulta. Tus datos siguen acá; probá de nuevo.');
    form.hidden = true;
    $('#success').hidden = false;
    $('#success').focus();
  } catch (error) {
    $('#form-error').textContent = error.name === 'AbortError' ? 'La conexión está demorando. Tus datos siguen acá. Intentá nuevamente.' : error.message || 'No pudimos enviar la consulta. Probá de nuevo.';
    $('#form-error').hidden = false;
  } finally {
    clearTimeout(timeout);
    sending = false;
    button.disabled = false;
    $('#back').disabled = false;
    button.textContent = 'Quiero que me contacten';
  }
});
$('#restart').addEventListener('click', () => {
  form.reset();
  for (const key of Object.keys(data)) delete data[key];
  for (const error of form.querySelectorAll('[data-error]')) setError(error.dataset.error, '');
  requestId = crypto.randomUUID();
  form.hidden = false;
  $('#success').hidden = true;
  showStep(0);
});
form.querySelector('a[href="#privacidad"]').addEventListener('click', () => { $('#privacidad').open = true; });
syncVideo();
showStep(0, false);
