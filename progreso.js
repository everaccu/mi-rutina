// Progreso: mejor marca y gráfica de cada ejercicio.
const DIA = 24 * 60 * 60 * 1000;
const vistaGrafica = { medida: 'max', dias: 0 }; // dias 0 = todo
let puntosGrafica = [];

const UNIDAD = { peso: 'kg', corporal: 'reps', tiempo: 's' };
const fechaConAnio = f => new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).format(f);
const cantidad = n => new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format(n);
const nombreActual = x => ejercicio(x.id)?.nombre ?? x.nombre;

function verProgreso() {
  const lista = Logica.conHistorial(estado.entrenamientos).sort((a, b) => nombreActual(a).localeCompare(nombreActual(b), 'es'));
  return `<h1>Progreso</h1>
  ${lista.length ? '<p class="suave">Tu mejor marca en cada ejercicio.</p>' : '<p class="suave">Aquí verás tus marcas cuando termines tu primer entrenamiento.</p>'}
  <div class="lista">${lista.map(x => {
    const s = Logica.sesiones(estado.entrenamientos, x.id, x.tipo);
    return `<a class="renglon" href="#/progreso/${esc(x.id)}"><span class="crece"><strong>${esc(nombreActual(x))}</strong>
      <span class="suave chico">${plural(s.length, 'entrenamiento', 'entrenamientos')}</span></span>
      <b class="entero">${Logica.textoSerie(x.tipo, { ...Logica.mejorDe(x.tipo, s.map(y => y.mejor)), nivel: null })}</b>${ICONO.entrar}</a>`;
  }).join('')}</div>`;
}

const selector = (nombre, accion, opciones, elegida) => `<div class="unidades selector" role="group" aria-label="${nombre}">${opciones.map(([v, t]) =>
  `<button data-a="${accion}" data-v="${v}" aria-pressed="${v === elegida}">${t}</button>`).join('')}</div>`;

function verProgresoDe(id) {
  const x = Logica.conHistorial(estado.entrenamientos).find(y => y.id === id);
  if (!x) { location.replace('#/progreso'); return ''; }
  const todas = Logica.sesiones(estado.entrenamientos, id, x.tipo);
  const mejor = Logica.mejorDe(x.tipo, todas.map(s => s.mejor));
  const cuando = todas.find(s => s.mejor === mejor);
  const estimado = Math.max(0, ...todas.map(s => s.estimado ?? 0));
  const largo = todas.at(-1).fecha - todas[0].fecha > 90 * DIA;
  const desde = largo && vistaGrafica.dias ? Date.now() - vistaGrafica.dias * DIA : 0;
  const visibles = todas.filter(s => s.fecha >= desde);
  const medida = x.tipo === 'peso' ? vistaGrafica.medida : 'max';
  const titulo = x.tipo === 'tiempo' ? 'Mejor tiempo' : x.tipo === 'corporal' ? 'Más repeticiones' : 'Peso máximo';

  return `<div class="junto"><button class="icono volver" data-a="atras" data-ir="#/progreso" aria-label="Volver">${ICONO.atras}</button>
    <h1>${esc(nombreActual(x))}</h1></div>
  <section class="junto"><p class="suave">Mejor marca</p><p class="grande">${Logica.textoSerie(x.tipo, { ...mejor, nivel: null })}</p>
    <p class="suave">${fechaConAnio(cuando.fecha)}${mejor.nivel ? `, nivel ${mejor.nivel}` : ''}${equivalencia(mejor) ? `, ${equivalencia(mejor)}` : ''}</p></section>
  <section class="pila">
    ${x.tipo === 'peso' ? selector('Qué mostrar', 'medida', [['max', 'Peso máximo'], ['estimado', 'Máximo estimado']], medida) : `<h2>${titulo}</h2>`}
    ${largo ? selector('Periodo', 'periodo', [[90, '3 meses'], [365, '1 año'], [0, 'Todo']], vistaGrafica.dias) : ''}
    ${dibujarGrafica(visibles.filter(s => s[medida] != null).map(s => ({ fecha: s.fecha, valor: s[medida] })), UNIDAD[x.tipo])}
    ${x.tipo === 'peso' && medida === 'estimado' ? `<p class="suave chico">Lo que podrías levantar una sola vez, calculado con tu peso y repeticiones${estimado ? `. Tu mejor estimado es ${cantidad(estimado)} kg` : ''}. Es una guía, no una prueba. No cuenta series de más de 15 repeticiones.</p>` : ''}
  </section>
  <section class="pila"><h2>Por entrenamiento</h2><div class="lista">${visibles.toReversed().map(s =>
    `<a class="renglon" href="#/historial/${esc(s.id)}"><span class="crece"><strong>${fechaConAnio(s.fecha)}</strong>
      <span class="suave chico">${textoSeries(x.tipo, s.series)}</span></span>${ICONO.entrar}</a>`).join('') || '<p class="suave">Sin entrenamientos en este periodo.</p>'}</div></section>`;
}

function dibujarGrafica(datos, unidad) {
  puntosGrafica = [];
  if (!datos.length) return '<p class="suave">No hay datos para esta gráfica.</p>';
  const ancho = Math.max(240, pantalla.clientWidth - 40), alto = 220;
  const izq = 40, der = 10, arriba = 12, abajo = 28;
  const valores = datos.map(d => d.valor);
  const eje = Logica.escala(Math.min(...valores), Math.max(...valores));
  const [t0, t1] = [datos[0].fecha, datos.at(-1).fecha];
  const px = t => t1 === t0 ? (izq + ancho - der) / 2 : izq + (t - t0) / (t1 - t0) * (ancho - izq - der);
  const py = v => arriba + (eje.max - v) / (eje.max - eje.min) * (alto - arriba - abajo);
  const base = alto - abajo;
  puntosGrafica = datos.map(d => ({ ...d, unidad, x: px(d.fecha), y: py(d.valor) }));
  const linea = puntosGrafica.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
  const u = puntosGrafica.at(-1);
  return `<p class="lectura" aria-live="polite"><b data-lectura>${cantidad(u.valor)} ${unidad}</b> <span class="suave" data-lectura-fecha>${fechaConAnio(u.fecha)}</span></p>
  <svg class="grafica" viewBox="0 0 ${ancho} ${alto}" tabindex="0" role="img"
    aria-label="Gráfica de ${datos.length} entrenamientos, de ${cantidad(valores[0])} a ${cantidad(u.valor)} ${unidad}. Usa las flechas para recorrerla; los valores también están en la lista de abajo.">
    ${eje.marcas.map(v => `<line class="guia" x1="${izq}" x2="${ancho - der}" y1="${py(v)}" y2="${py(v)}"/><text x="${izq - 8}" y="${py(v) + 4}" text-anchor="end">${cantidad(v)}</text>`).join('')}
    ${datos.length > 1 ? `<text x="${izq}" y="${alto - 6}">${fechaConAnio(t0)}</text><text x="${ancho - der}" y="${alto - 6}" text-anchor="end">${fechaConAnio(t1)}</text>
      <path class="fondo" d="${linea}L${u.x.toFixed(1)} ${base}L${puntosGrafica[0].x.toFixed(1)} ${base}Z"/><path class="linea" d="${linea}"/>`
      : `<text x="${u.x}" y="${alto - 6}" text-anchor="middle">${fechaConAnio(t0)}</text>`}
    ${datos.length > 1 && datos.length <= 16 ? puntosGrafica.map(p => `<circle class="punto" cx="${p.x}" cy="${p.y}" r="4"/>`).join('') : ''}
    <line class="cursor" data-cursor x1="${u.x}" x2="${u.x}" y1="${arriba}" y2="${base}"/><circle class="punto elegido" data-elegido cx="${u.x}" cy="${u.y}" r="6"/>
  </svg>
  ${datos.length > 1 ? '<p class="suave chico">Desliza el dedo sobre la gráfica para ver cada día.</p>' : '<p class="suave chico">Con otro entrenamiento verás cómo cambia.</p>'}`;
}

let indiceGrafica = null;
function leerPunto(i) {
  const p = puntosGrafica[i];
  if (!p) return;
  indiceGrafica = i;
  $('[data-lectura]').textContent = `${cantidad(p.valor)} ${p.unidad}`;
  $('[data-lectura-fecha]').textContent = fechaConAnio(p.fecha);
  $('[data-cursor]').setAttribute('x1', p.x);
  $('[data-cursor]').setAttribute('x2', p.x);
  $('[data-elegido]').setAttribute('cx', p.x);
  $('[data-elegido]').setAttribute('cy', p.y);
}

function seguirDedo(ev) {
  const g = ev.target.closest?.('.grafica');
  if (!g) return;
  const caja = g.getBoundingClientRect();
  const x = (ev.clientX - caja.left) / caja.width * g.viewBox.baseVal.width;
  leerPunto(puntosGrafica.reduce((m, p, i) => Math.abs(p.x - x) < Math.abs(puntosGrafica[m].x - x) ? i : m, 0));
}
document.addEventListener('mousedown', ev => { if (ev.target.closest?.('.grafica')) ev.preventDefault(); }); // sin marco al tocar
document.addEventListener('pointerdown', seguirDedo);
document.addEventListener('pointermove', seguirDedo);
document.addEventListener('keydown', ev => {
  const paso = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
  if (!paso || !ev.target.closest?.('.grafica')) return;
  ev.preventDefault();
  leerPunto(Math.min(puntosGrafica.length - 1, Math.max(0, (indiceGrafica ?? puntosGrafica.length - 1) + paso)));
});

const accionesProgreso = {
  medida({ v }) { vistaGrafica.medida = v; pintar(); },
  periodo({ v }) { vistaGrafica.dias = Number(v); pintar(); }
};
