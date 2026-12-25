// Historial: ver, corregir y borrar entrenamientos terminados.
const mayuscula = t => t[0].toUpperCase() + t.slice(1);
const terminados = () => estado.entrenamientos.filter(e => e.fin).sort((a, b) => b.inicio - a.inicio);
const contarSeries = e => e.ejercicios.reduce((n, x) => n + Logica.seriesHechas(x).length, 0);
let mesVisto = null; // primer día del mes en pantalla; null = el mes actual

const primeroDelMes = f => { const d = new Date(f); return new Date(d.getFullYear(), d.getMonth(), 1); };
const nombreMes = f => mayuscula(new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' }).format(f));
const detalleEntreno = e => `${plural(e.ejercicios.length, 'ejercicio', 'ejercicios')} · ${plural(contarSeries(e), 'serie', 'series')}`;

function verHistorial() {
  const todos = terminados();
  if (!todos.length) return '<h1>Historial</h1><p class="suave">Aquí aparecerán tus entrenamientos cuando termines el primero.</p>';
  const mes = mesVisto ?? primeroDelMes(Date.now());
  const { huecos, dias } = Logica.calendario(todos, mes.getFullYear(), mes.getMonth());
  const hoyIso = diaIso(Date.now());
  const entrenados = dias.filter(d => d.hechos.length).length;
  const delMes = dias.flatMap(d => d.hechos).reverse();
  const flecha = (d, texto, icono, puede) => `<button class="icono" data-a="cambiarMes" data-d="${d}" aria-label="${texto}" ${puede ? '' : 'disabled'}>${icono}</button>`;
  const celda = ({ dia, hechos }) => {
    const f = new Date(mes.getFullYear(), mes.getMonth(), dia);
    const iso = diaIso(f);
    const clase = `dia ${iso === hoyIso ? 'hoy' : ''} ${iso > hoyIso ? 'futuro' : ''}`;
    if (!hechos.length) return `<span class="${clase}"><b>${dia}</b></span>`;
    const nombre = hechos.length > 1 ? `${hechos.length} veces` : hechos[0].rutinaNombre;
    return `<button class="${clase} entrenado" data-a="verDia" data-dia="${dia}" aria-label="${fechaCorta(f)}: ${esc(hechos.map(e => e.rutinaNombre).join(', '))}"><b>${dia}</b><small>${esc(nombre)}</small></button>`;
  };
  return `<h1>Historial</h1>
  <section class="pila"><div class="fila"><div class="crece"><h2>${esc(nombreMes(mes))}</h2>
      <p class="suave chico">${entrenados ? plural(entrenados, 'día entrenado', 'días entrenados') : 'Sin entrenamientos este mes'}</p></div>
      ${flecha(-1, 'Mes anterior', ICONO.atras, mes > primeroDelMes(todos.at(-1).inicio))}
      ${flecha(1, 'Mes siguiente', ICONO.entrar, mes < primeroDelMes(Math.max(Date.now(), todos[0].inicio)))}</div>
    <div class="calendario">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(d => `<span class="cabeza" aria-hidden="true">${d}</span>`).join('')}
      ${'<span></span>'.repeat(huecos)}${dias.map(celda).join('')}</div></section>
  <div class="lista">${delMes.map(e => `<a class="renglon" href="#/historial/${esc(e.id)}"><span class="crece"><strong>${esc(e.rutinaNombre)}</strong>
      <span class="suave chico">${mayuscula(fechaCorta(e.inicio))} · ${detalleEntreno(e)}</span></span>${ICONO.entrar}</a>`).join('')}</div>`;
}

const buscarTerminado = id => estado.entrenamientos.find(e => e.id === id && e.fin);
const diaIso = f => { const d = new Date(f); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };

function verEntrenamiento(id) {
  const e = buscarTerminado(id);
  if (!e) { location.replace('#/historial'); return ''; }
  const minutos = Math.round((e.fin - e.inicio) / 60000);
  return `<div class="junto"><button class="icono volver" data-a="atras" data-ir="#/historial" aria-label="Volver">${ICONO.atras}</button>
    <h1>${esc(e.rutinaNombre)}</h1><p class="suave">${plural(contarSeries(e), 'serie', 'series')}${minutos ? ` en ${minutos} min` : ''}</p></div>
  <label>Fecha<input type="date" data-c="fecha" data-id="${esc(e.id)}" value="${diaIso(e.inicio)}" max="${diaIso(Date.now())}"></label>
  <section class="pila"><p class="suave">Toca un ejercicio para corregirlo.</p>
    <div class="lista">${e.ejercicios.map((x, i) => `<a class="renglon" href="#/corregir/${esc(e.id)}/${i}"><span class="crece"><strong>${esc(x.nombre)}</strong>
      <span class="suave chico">${textoSeries(x.tipo, x.series)}${x.porLado ? ' por lado' : ''}</span>
      ${x.nota ? `<span class="suave chico" style="display:block">Nota: ${esc(x.nota)}</span>` : ''}</span>${ICONO.entrar}</a>`).join('')}</div></section>
  <button class="texto peligro" data-a="borrarEntrenamiento" data-id="${esc(e.id)}">Borrar entrenamiento</button>`;
}

const textoSeries = (tipo, series) => series.map(s => `<span class="entero">${Logica.textoSerie(tipo, s)}</span>`).join(', ');

function verCorregir(id, indice) {
  const e = buscarTerminado(id);
  const ej = e?.ejercicios[indice];
  if (!ej) { location.replace(e ? `#/historial/${id}` : '#/historial'); return ''; }
  const volver = `#/historial/${esc(id)}`;
  return `<div class="fila"><button class="icono volver" data-a="atras" data-ir="${volver}" aria-label="Volver">${ICONO.atras}</button>
    <span class="crece suave">${esc(e.rutinaNombre)}, ${fechaCorta(e.inicio)}</span></div>
  <div class="junto"><h1>${esc(ej.nombre)}</h1><p class="suave">${serieElegida == null ? 'Toca una serie para corregirla.' : 'Los cambios se guardan solos.'}</p></div>
  ${listaSeries(ej, serieElegida ?? -1)}
  <button class="boton" data-a="agregarSerie">Agregar serie</button>
  <label>Nota<textarea data-c="nota" maxlength="300" placeholder="Opcional">${esc(ej.nota)}</textarea></label>
  <button class="texto peligro" data-a="quitarEjercicioHecho">Quitar este ejercicio</button>
  <div class="pie"><button class="boton principal" data-a="atras" data-ir="${volver}">Listo</button></div>`;
}

// Quita del entrenamiento lo que quedó vacío. Si ya no queda nada, borra el entrenamiento.
async function guardarCorreccion(e, ej) {
  if (ej.series.length) { await guardar('entrenamientos', e); pintar(); return; }
  e.ejercicios = e.ejercicios.filter(x => x !== ej);
  if (e.ejercicios.length) {
    await guardar('entrenamientos', e);
    acciones.atras({ ir: `#/historial/${e.id}` });
  } else {
    await borrar('entrenamientos', e.id);
    avisar('Entrenamiento borrado');
    location.replace('#/historial');
  }
}

const avisoUltimo = e => e.ejercicios.length === 1 ? ' Es lo único que queda, así que también se borra el entrenamiento.' : '';

const accionesHistorial = {
  cambiarMes({ d }) {
    const mes = mesVisto ?? primeroDelMes(Date.now());
    mesVisto = new Date(mes.getFullYear(), mes.getMonth() + Number(d), 1);
    if (mesVisto.getTime() === primeroDelMes(Date.now()).getTime()) mesVisto = null;
    pintar();
  },
  async verDia({ dia }) {
    const mes = mesVisto ?? primeroDelMes(Date.now());
    const { hechos } = Logica.calendario(terminados(), mes.getFullYear(), mes.getMonth()).dias[dia - 1];
    const id = hechos.length === 1 ? hechos[0].id
      : await ventana(`<div class="contenido"><h2>${mayuscula(fechaCorta(hechos[0].inicio))}</h2>
        <div class="lista">${hechos.map(e => `<button class="renglon" data-v="${esc(e.id)}"><span class="crece"><strong>${esc(e.rutinaNombre)}</strong>
          <span class="suave chico">${detalleEntreno(e)}</span></span>${ICONO.entrar}</button>`).join('')}</div>
        <button class="boton" data-cancelar>Cancelar</button></div>`,
      (d, cerrar) => d.querySelectorAll('[data-v]').forEach(b => { b.onclick = () => cerrar(b.dataset.v); }));
    if (id) location.hash = `#/historial/${id}`;
  },
  atras({ ir }) { if (navego) history.back(); else location.replace(ir); },
  async borrarEntrenamiento({ id }) {
    const e = buscarTerminado(id);
    if (!await confirmar('¿Borrar este entrenamiento?', `${e.rutinaNombre} del ${fechaCorta(e.inicio)}, con ${plural(contarSeries(e), 'serie', 'series')}. No se puede deshacer.`, 'Borrar entrenamiento', 'peligro')) return;
    await borrar('entrenamientos', id);
    avisar('Entrenamiento borrado');
    acciones.atras({ ir: '#/historial' });
  },
  async borrarSerie() {
    const { e, ej, i, s } = serieActual();
    const extra = ej.series.length === 1 ? ` Es la única de ${ej.nombre}.${avisoUltimo(e)}` : '';
    if (!await confirmar(`¿Borrar la serie ${i + 1}?`, `${Logica.textoSerie(ej.tipo, s)}.${extra} No se puede deshacer.`, 'Borrar serie', 'peligro')) return;
    ej.series.splice(i, 1);
    serieElegida = null;
    await guardarCorreccion(e, ej);
  },
  async quitarEjercicioHecho() {
    const { e, ej } = actual();
    if (!await confirmar(`¿Quitar ${ej.nombre}?`, `Se borran sus ${plural(ej.series.length, 'serie', 'series')} de este entrenamiento.${avisoUltimo(e)} No se puede deshacer.`, 'Quitar ejercicio', 'peligro')) return;
    ej.series = [];
    serieElegida = null;
    await guardarCorreccion(e, ej);
  }
};
