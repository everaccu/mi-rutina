// Pantallas de la app. Los cálculos están en logica.js y el guardado en datos.js.
const VERSION_APP = '1.9';

const $ = (sel, dentro = document) => dentro.querySelector(sel);
const pantalla = $('#pantalla');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const fechaCorta = f => new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }).format(f);
const fechaLarga = f => new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeStyle: 'short' }).format(f);

const svg = (d, clase = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" class="${clase}"><path d="${d}"/></svg>`;
const ICONO = {
  atras: svg('M15 5l-7 7 7 7'), entrar: svg('M9 5l7 7-7 7'), subir: svg('M12 19V5M6 11l6-6 6 6'), bajar: svg('M12 5v14M6 13l6 6 6-6'),
  abrir: svg('M6 9l6 6 6-6'), mas: svg('M12 5v14M5 12h14'), menos: svg('M5 12h14'), hecho: svg('M5 12.5l4.5 4.5L19 7.5', 'hecho')
};

let estado = { ejercicios: [], rutinas: [], entrenamientos: [], ajustes: {} };
let serieElegida = null; // serie que se está viendo; null = la primera pendiente
let navego = false;        // ya hubo un cambio de pantalla, así que «volver» tiene a dónde ir
let sw = null;           // registro del archivo que permite usarla sin internet

const ejercicio = id => estado.ejercicios.find(e => e.id === id);
const rutina = id => estado.rutinas.find(r => r.id === id);
const enCurso = () => estado.entrenamientos.find(e => !e.fin);
// El entrenamiento terminado que pone la palomita a un día en la pantalla de inicio.
const hechoEstaSemana = rutinaId => {
  const inicio = Logica.semana(estado.rutinas, estado.entrenamientos).hechas.get(rutinaId);
  return inicio == null ? null : estado.entrenamientos.find(e => e.fin && e.rutinaId === rutinaId && e.inicio === inicio);
};

// ---------- Guardado ----------

async function conAviso(tarea) {
  try {
    await tarea;
    $('#error').hidden = true;
    return true;
  } catch (e) {
    console.error(e);
    $('#error').textContent = e?.name === 'QuotaExceededError'
      ? 'No se guardó el último cambio: el teléfono no tiene espacio. Libera espacio y vuelve a intentarlo.'
      : 'No se guardó el último cambio. Haz un respaldo ahora y después cierra y abre la app.';
    $('#error').hidden = false;
    return false;
  }
}

function guardar(almacen, objeto) {
  const i = estado[almacen].findIndex(x => x.id === objeto.id);
  if (i < 0) estado[almacen].push(objeto); else estado[almacen][i] = objeto;
  return conAviso(Datos.guardar(almacen, objeto));
}

function borrar(almacen, id) {
  estado[almacen] = estado[almacen].filter(x => x.id !== id);
  return conAviso(Datos.borrar(almacen, id));
}

function ponerAjuste(clave, valor) {
  estado.ajustes[clave] = valor;
  return conAviso(Datos.ponerAjuste(clave, valor));
}

async function cargar() {
  estado = await Datos.leerTodo();
  estado.rutinas.sort((a, b) => a.orden - b.orden);
  const conNiveles = Logica.ponerMaquinas(estado.ejercicios, MAQUINAS);
  if (conNiveles.length) await conAviso(Datos.guardar('ejercicios', ...conNiveles));
}

// ---------- Ventanas ----------

let relojAviso;
function avisar(texto) {
  $('#aviso').textContent = texto;
  $('#aviso').hidden = false;
  clearTimeout(relojAviso);
  relojAviso = setTimeout(() => { $('#aviso').hidden = true; }, 2800);
}

// Abre una ventana y espera a que `cerrar(valor)` la termine. Escape o Cancelar devuelven null.
function ventana(html, preparar, clase = '') {
  return new Promise(ok => {
    const d = document.createElement('dialog');
    d.className = clase;
    d.innerHTML = html;
    const cerrar = v => { d.remove(); ok(v); };
    d.addEventListener('close', () => cerrar(null)); // tecla Escape
    d.addEventListener('click', e => { if (e.target.closest('[data-cancelar]')) cerrar(null); });
    document.body.append(d);
    preparar(d, cerrar);
    d.showModal();
  });
}

function confirmar(titulo, texto, si, clase = 'principal') {
  return ventana(`<div class="contenido"><h2>${esc(titulo)}</h2><p class="suave">${esc(texto)}</p>
    <button class="boton ${clase}" data-si>${esc(si)}</button>
    <button class="boton" data-cancelar>Cancelar</button></div>`,
    (d, cerrar) => { $('[data-si]', d).onclick = () => cerrar(true); });
}

const opciones = (lista, elegida) => lista.map(([v, t]) =>
  `<option value="${v}" ${v === elegida ? 'selected' : ''}>${t}</option>`).join('');

async function formularioEjercicio(e) {
  const datos = await ventana(`<form>
    <h2>${e.id ? 'Editar ejercicio' : 'Nuevo ejercicio'}</h2>
    <label>Nombre<input type="text" name="nombre" value="${esc(e.nombre)}" autocomplete="off" required maxlength="80"></label>
    <label>¿Qué anotas?<select name="tipo">${opciones([
      ['peso', 'Peso y repeticiones'], ['corporal', 'Solo repeticiones'], ['tiempo', 'Tiempo en segundos']], e.tipo)}</select></label>
    <div class="numeros" data-peso>
      <label style="grid-column: span 2">Equipo<select name="equipo">${opciones([
        ['mancuerna', 'Mancuernas'], ['barra', 'Barra'], ['otro', 'Otro']], e.equipo)}</select></label>
      <label>Unidad<select name="unidad">${opciones([['kg', 'kg'], ['lb', 'lb']], e.unidad)}</select></label>
    </div>
    <label data-niveles>Niveles de la máquina (opcional)
      <textarea name="niveles" placeholder="El peso de cada nivel, en orden: 5 10 15 20" autocomplete="off">${esc(e.niveles?.join('  '))}</textarea>
      <span data-lectura-niveles></span></label>
    <label class="casilla"><input type="checkbox" name="porLado" ${e.porLado ? 'checked' : ''}> Se hace un lado a la vez</label>
    <label>Descanso después de cada serie<select name="descanso">${opcionesDescanso(e.descanso ?? 90)}</select></label>
    <button class="boton principal">Guardar</button>
    <button type="button" class="boton" data-cancelar>Cancelar</button></form>`,
  (d, cerrar) => {
    const f = $('form', d);
    const conNiveles = () => f.tipo.value === 'peso' && f.equipo.value === 'otro';
    const mostrar = () => {
      $('[data-peso]', d).hidden = f.tipo.value !== 'peso';
      $('[data-niveles]', d).hidden = !conNiveles();
      let texto = 'Si la llenas, al entrenar eliges el nivel y el peso sale solo.';
      try {
        const n = Logica.leerNiveles(f.niveles.value);
        if (n.length) texto = `${plural(n.length, 'nivel', 'niveles')}: el 1 es de ${n[0]} ${f.unidad.value}${n.length > 1 ? ` y el ${n.length}, de ${n.at(-1)} ${f.unidad.value}` : ''}.`;
      } catch (error) { texto = error.message; }
      $('[data-lectura-niveles]', d).textContent = texto;
    };
    f.oninput = f.onchange = mostrar;
    mostrar();
    f.onsubmit = ev => {
      ev.preventDefault();
      const nombre = f.nombre.value.trim();
      let niveles = [];
      if (conNiveles()) try { niveles = Logica.leerNiveles(f.niveles.value); } catch { f.niveles.focus(); return; }
      // Sin niveles: null si los quitó, y nada si nunca tuvo, para que una versión nueva se los pueda poner.
      const guardados = niveles.length ? { niveles } : e.niveles !== undefined ? { niveles: null } : {};
      if (nombre) cerrar({ ...guardados, nombre, tipo: f.tipo.value, equipo: f.equipo.value, unidad: f.unidad.value, porLado: f.porLado.checked, descanso: Number(f.descanso.value) });
    };
  });
  if (!datos) return null;
  const nuevo = { ...e, ...datos, id: e.id || Logica.nuevoId() };
  await guardar('ejercicios', nuevo);
  return nuevo;
}

const sinAcentos = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

async function elegirEjercicio() {
  const mios = [...estado.ejercicios].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const nombres = new Set(mios.map(e => sinAcentos(e.nombre)));
  const sugeridos = CATALOGO.filter(c => !nombres.has(sinAcentos(c[0])));
  const eleccion = await ventana(`<div class="contenido">
    <div class="fila"><h2 class="crece">Elige un ejercicio</h2><button class="texto" data-cancelar>Cancelar</button></div>
    <input type="search" placeholder="Buscar o escribir uno nuevo" aria-label="Buscar ejercicio" autocomplete="off">
    <div class="pila" data-lista></div></div>`,
  (d, cerrar) => {
    const buscar = $('input', d);
    const pintar = () => {
      const q = sinAcentos(buscar.value);
      const va = n => sinAcentos(n).includes(q);
      const a = mios.filter(e => va(e.nombre));
      const b = sugeridos.filter(c => va(c[0]));
      const exacto = nombres.has(q) || sugeridos.some(c => sinAcentos(c[0]) === q);
      $('[data-lista]', d).innerHTML =
        (q && !exacto ? `<button class="boton principal" data-v="nuevo">Crear «${esc(buscar.value.trim())}»</button>` : '') +
        (a.length ? '<p class="suave chico">Los tuyos</p><div class="lista">' + a.map(e => `<button class="renglon" data-v="mio" data-id="${esc(e.id)}">${esc(e.nombre)}</button>`).join('') + '</div>' : '') +
        (b.length ? '<p class="suave chico">Sugerencias</p><div class="lista">' + b.map(c => `<button class="renglon" data-v="sugerido" data-id="${CATALOGO.indexOf(c)}">${esc(c[0])}</button>`).join('') + '</div>' : '');
    };
    buscar.oninput = pintar;
    pintar();
    d.addEventListener('click', ev => {
      const b = ev.target.closest('[data-v]');
      if (b) cerrar({ tipo: b.dataset.v, id: b.dataset.id, texto: buscar.value.trim() });
    });
  }, 'alto');
  if (!eleccion) return null;
  if (eleccion.tipo === 'mio') return ejercicio(eleccion.id);
  if (eleccion.tipo === 'nuevo') {
    return formularioEjercicio({ nombre: eleccion.texto, tipo: 'peso', equipo: 'mancuerna', unidad: 'kg', porLado: false });
  }
  const [nombre, tipo, equipo, porLado] = CATALOGO[eleccion.id];
  const nuevo = { id: Logica.nuevoId(), nombre, tipo, equipo, porLado, unidad: 'kg', descanso: 90 };
  await guardar('ejercicios', nuevo);
  return nuevo;
}

// ---------- Pantalla: inicio ----------

function verInicio() {
  const { hechas, sigue } = Logica.semana(estado.rutinas, estado.entrenamientos);
  const abierto = enCurso();
  const dias = Logica.avisoRespaldo(estado.entrenamientos, estado.ajustes.ultimoRespaldo);
  const conEjercicios = estado.rutinas.filter(r => r.items.length);
  const cuantas = conEjercicios.filter(r => hechas.has(r.id)).length;
  const vacia = !conEjercicios.length;
  const destacado = abierto ? null : rutina(sigue);
  const contenido = r => `${plural(r.items.length, 'ejercicio', 'ejercicios')} · ${plural(r.items.reduce((n, i) => n + i.series, 0), 'serie', 'series')}`;
  const hoy = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format();
  const frase = vacia ? 'Agrega los ejercicios de cada día. Toca uno para empezar.'
    : cuantas === conEjercicios.length ? 'Semana completa. Puedes repetir cualquier día.'
      : `${cuantas} de ${conEjercicios.length} días esta semana`;

  return `<header class="junto"><p class="suave">${hoy[0].toUpperCase()}${hoy.slice(1)}</p><h1>Entrenar</h1></header>
  ${sw?.waiting ? `<section class="bloque aviso"><p>Hay una versión nueva de la app. Tus datos no se tocan.</p>
    <button class="boton" data-a="actualizarApp">Actualizar</button></section>` : ''}
  ${dias != null ? `<section class="bloque aviso"><p>Llevas ${dias} días sin guardar un respaldo.</p>
    <button class="boton" data-a="respaldar">Guardar respaldo</button></section>` : ''}
  <div class="pila">${vacia ? '' : `<div class="barras" aria-hidden="true">${conEjercicios.map(r => `<span class="${hechas.has(r.id) ? 'lleno' : ''}"></span>`).join('')}</div>`}
    <p class="suave">${frase}</p></div>
  ${abierto ? `<section class="bloque"><div class="junto"><p class="suave">Sin terminar, del ${fechaCorta(abierto.inicio)}</p>
    <h2 class="grande">${esc(abierto.rutinaNombre)}</h2></div><a class="boton principal" href="#/entreno">Continuar</a></section>` : ''}
  ${destacado ? `<section class="bloque"><div class="junto"><p class="suave">Sigue</p><h2 class="grande">${esc(destacado.nombre)}</h2>
    <p class="suave">${contenido(destacado)}</p></div><button class="boton principal" data-a="iniciar" data-id="${esc(destacado.id)}">Empezar</button></section>` : ''}
  <div class="lista">${estado.rutinas.filter(r => r !== destacado).map(r => {
    const hecha = hechas.get(r.id);
    const detalle = !r.items.length ? 'Sin ejercicios' : hecha ? `Hecho el ${fechaCorta(hecha)}` : contenido(r);
    return `<button class="renglon" data-a="iniciar" data-id="${esc(r.id)}"><span class="crece"><strong>${esc(r.nombre)}</strong>
      <span class="suave chico">${detalle}</span></span>${hecha ? ICONO.hecho : r.items.length ? ICONO.entrar : ICONO.mas}</button>`;
  }).join('')}</div>
  ${estado.rutinas.length ? '' : '<a class="boton principal" href="#/rutinas">Crear mi rutina</a>'}`;
}

// ---------- Pantalla: rutinas ----------

const flechas = (accion, id, nombre, i, total) => [[-1, 'Subir', ICONO.subir, i > 0], [1, 'Bajar', ICONO.bajar, i < total - 1]].map(([d, t, icono, puede]) =>
  `<button class="icono" data-a="${accion}" data-id="${esc(id)}" data-d="${d}" aria-label="${t} ${esc(nombre)}" ${puede ? '' : 'disabled'}>${icono}</button>`).join('');

function verRutinas() {
  return `<h1>Rutinas</h1>
  <div class="lista">${estado.rutinas.map((r, i) => `<div class="renglon">
    <button class="crece" style="text-align:left" data-a="abrirRutina" data-id="${esc(r.id)}"><strong>${esc(r.nombre)}</strong>
      <span class="suave chico">${r.items.length ? r.items.map(it => esc(ejercicio(it.ejercicioId)?.nombre)).join(', ') : 'Sin ejercicios'}</span></button>
    <span class="fila" style="gap:0">${flechas('moverRutina', r.id, r.nombre, i, estado.rutinas.length)}</span></div>`).join('')}</div>
  <button class="boton" data-a="agregarRutina">Agregar día</button>`;
}

function verRutina(id) {
  const r = rutina(id);
  if (!r) { location.hash = '#/rutinas'; return ''; }
  return `<div class="junto"><a class="icono volver" href="#/rutinas" aria-label="Volver a rutinas">${ICONO.atras}</a>
    <input class="titulo" type="text" aria-label="Nombre del día" data-c="nombreRutina" data-id="${esc(r.id)}" value="${esc(r.nombre)}" autocomplete="off" maxlength="60"></div>
  ${r.items.length ? `<div class="lista">${r.items.map((it, i) => {
    const e = ejercicio(it.ejercicioId);
    const u = e.tipo === 'tiempo' ? 'Seg.' : 'Reps';
    const campo = (c, t) => `<label>${t}<input type="text" inputmode="numeric" data-c="objetivo" data-campo="${c}" data-id="${esc(it.id)}" value="${it[c]}"></label>`;
    return `<section class="item">
      <div><h2>${esc(e.nombre)}</h2><p class="suave chico">${e.porLado ? 'Un lado a la vez. ' : ''}Descanso: ${textoDescanso(e.descanso)}</p></div>
      <div class="numeros">${campo('series', 'Series')}${campo('min', `${u} mín.`)}${campo('max', `${u} máx.`)}</div>
      <div class="fila" style="gap:0"><span style="margin-left:-12px" class="fila crece">${flechas('moverItem', it.id, e.nombre, i, r.items.length)}</span>
        <button class="texto" data-a="editarEjercicio" data-id="${esc(e.id)}">Editar</button>
        <button class="texto" data-a="quitarItem" data-id="${esc(it.id)}">Quitar</button></div>
    </section>`;
  }).join('')}</div>` : ''}
  <button class="boton principal" data-a="agregarItem">Agregar ejercicio</button>
  <button class="texto peligro" data-a="borrarRutina">Borrar este día</button>`;
}

const rutinaAbierta = () => rutina(location.hash.split('/')[2]);

// ---------- Pantalla: entrenamiento ----------

const pendientes = ej => ej.saltado ? 0 : ej.series.filter(s => !s.hecha).length;

function indiceSerie(ej) {
  if (serieElegida != null && ej.series[serieElegida]) return serieElegida;
  return ej.series.findIndex(s => !s.hecha);
}

function siguienteEjercicio(e) {
  for (let k = 1; k < e.ejercicios.length; k++) {
    const i = (e.actual + k) % e.ejercicios.length;
    if (pendientes(e.ejercicios[i])) return i;
  }
  return -1;
}

// Una serie ya completada no puede quedarse sin peso o sin repeticiones.
const cabe = (ej, s, campo, valor) => !s.hecha || !Logica.faltaEnSerie(ej.tipo, { ...s, [campo]: valor });

// El ejercicio, si su máquina tiene niveles; y si esta serie se está anotando por nivel.
const maquina = ej => { const x = ejercicio(ej.ejercicioId); return ej.tipo === 'peso' && Logica.tieneNiveles(x) ? x : null; };
const anotaNivel = (ej, s) => s?.nivel != null && !!maquina(ej);

const equivalencia = s => s.unidad === 'lb' && s.peso != null ? `≈ ${cantidad(Logica.aKg(s.peso, 'lb'))} kg` : '';

// Lo que se lee debajo de los números: el peso del nivel, o las libras en kilos.
const lecturaPeso = (ej, s) => !anotaNivel(ej, s) ? equivalencia(s)
  : s.nivel ? `Nivel ${s.nivel} = ${s.peso} ${s.unidad} ${equivalencia(s)}` : 'Elige el nivel y aquí sale el peso';

function editorSerie(ej, s, i) {
  const quitar = corrigiendo() ? ['borrarSerie', 'Borrar serie']
    : s.hecha ? ['desmarcar', 'Marcar como no hecha']
    : ej.series.length > 1 ? ['quitarSerie', 'Quitar serie'] : null;
  const medida = (campo, valor, nombre, modo, cabeza) => `<div class="medida"><div class="cabeza">${cabeza}</div>
    <input type="text" inputmode="${modo}" enterkeyhint="done" autocomplete="off" data-c="serie" data-campo="${campo}" value="${valor ?? ''}" placeholder="–" aria-label="${nombre}">
    <button data-a="ajustar" data-campo="${campo}" data-d="-1" aria-label="Menos ${nombre}">${ICONO.menos}</button>
    <button data-a="ajustar" data-campo="${campo}" data-d="1" aria-label="Más ${nombre}">${ICONO.mas}</button></div>`;
  const porNivel = anotaNivel(ej, s);
  const modos = [...(maquina(ej) ? [['nivel', 'Nivel']] : []), ['kg', 'kg'], ['lb', 'lb']];
  const unidades = `<div class="unidades ${modos.length > 2 ? 'tres' : ''}" role="group" aria-label="Cómo anotas el peso">${modos.map(([u, t]) =>
    `<button data-a="unidad" data-u="${u}" aria-pressed="${(porNivel ? 'nivel' : s.unidad) === u}">${t}</button>`).join('')}</div>`;
  const detalle = [ej.tipo === 'peso' && ej.equipo === 'mancuerna' ? 'Peso de una mancuerna' : '', ej.porLado ? 'un lado a la vez' : ''].filter(Boolean).join(', ');
  return `<section class="bloque editor">
    <div class="fila"><h2 class="crece">Serie ${i + 1}</h2>
      ${quitar ? `<button class="texto" data-a="${quitar[0]}">${quitar[1]}</button>` : ''}</div>
    <div class="columnas">${ej.tipo !== 'peso' ? '' : porNivel ? medida('nivel', s.nivel || null, 'nivel', 'numeric', unidades)
      : medida('peso', s.peso, 'peso', 'decimal', unidades)}
      ${ej.tipo === 'tiempo' ? medida('segundos', s.segundos, 'segundos', 'numeric', 'segundos')
        : medida('reps', s.reps, 'repeticiones', 'numeric', 'repeticiones')}</div>
    ${detalle || ej.tipo === 'peso' ? `<p class="suave chico">${detalle} <span class="entero ${porNivel ? 'peso-nivel' : ''}" data-equivale>${lecturaPeso(ej, s)}</span></p>` : ''}
  </section>`;
}

const listaSeries = (ej, elegida) => `<div class="lista">${ej.series.map((x, n) => n === elegida ? editorSerie(ej, x, n)
  : `<button class="renglon serie ${x.hecha ? 'lista-hecha' : ''}" data-a="verSerie" data-i="${n}"><span class="crece">Serie ${n + 1}</span><b>${Logica.textoSerie(ej.tipo, x)}</b>${x.hecha ? ICONO.hecho : ''}</button>`).join('')}</div>`;

function verEntreno() {
  const e = enCurso();
  if (!e) { location.hash = '#/'; return ''; }
  const ej = e.ejercicios[e.actual];
  const i = indiceSerie(ej);
  const s = ej.series[i];
  const antes = Logica.ultimaVez(estado.entrenamientos, ej.ejercicioId, maquina(ej) ? anotaNivel(ej, s ?? ej.series.at(-1)) : null);
  const subir = ej.saltado ? null : Logica.avisoSubir(ej.tipo, ej.objetivo, antes);

  let pie;
  if (!ej.saltado && s && !s.hecha) pie = ['completar', `Completar serie ${i + 1}`];
  else if (!ej.saltado && s && pendientes(ej)) pie = ['soltarSerie', 'Listo'];
  else if (siguienteEjercicio(e) >= 0) pie = ['siguiente', 'Siguiente ejercicio'];
  else pie = ['terminar', 'Terminar entrenamiento'];

  return `<div class="junto"><div class="fila"><a class="icono volver" href="#/" aria-label="Volver al inicio">${ICONO.atras}</a>
      <span class="crece suave">${esc(e.rutinaNombre)}, ${e.actual + 1} de ${e.ejercicios.length}</span>
      <button class="texto" style="margin-right:-8px" data-a="terminar">Terminar</button></div>
    <div class="barras saltos">${e.ejercicios.map((x, n) => `<button data-a="irA" data-i="${n}" aria-label="${n + 1}, ${esc(x.nombre)}"
      ${n === e.actual ? 'aria-current="true"' : ''} class="${x.saltado ? 'saltado' : pendientes(x) ? '' : 'listo'}"></button>`).join('')}</div></div>
  <div class="junto"><h1>${esc(ej.nombre)}</h1>
    <p>Meta ${Logica.textoObjetivo(ej.tipo, ej.objetivo)}${ej.porLado ? ' por lado' : ''}</p>
    <p class="suave">${antes ? `Última vez, ${fechaCorta(antes.inicio)}: ${textoSeries(ej.tipo, antes.series)}` : 'Primera vez que lo registras'}</p>
    ${subir ? `<p><strong>${subir}</strong></p>` : ''}
    ${antes?.nota ? `<p class="suave">Nota anterior: ${esc(antes.nota)}</p>` : ''}</div>
  ${ej.saltado ? `<section class="bloque"><p>Saltaste este ejercicio.</p><button class="boton" data-a="saltar">Sí lo voy a hacer</button></section>`
    : `${listaSeries(ej, i)}
      <button class="boton" data-a="agregarSerie">Agregar serie</button>`}
  <label>Nota<textarea data-c="nota" maxlength="300" placeholder="Opcional">${esc(ej.nota)}</textarea></label>
  <details><summary>Más opciones ${ICONO.abrir}</summary><div class="pila">
    <button class="boton" data-a="configurarDescanso">Descanso: ${textoDescanso(ejercicio(ej.ejercicioId)?.descanso)}</button>
    <button class="boton" data-a="cambiar">Cambiar por otro ejercicio</button>
    ${ej.saltado ? '' : '<button class="boton" data-a="saltar">Saltar este ejercicio</button>'}
    <button class="boton" data-a="sumar">Agregar otro ejercicio hoy</button>
    <button class="boton peligro" data-a="descartar">Descartar entrenamiento</button></div></details>
  <div class="pie">${Cronometro.panel()}<button class="boton principal" data-a="${pie[0]}">${pie[1]}</button></div>`;
}

// El ejercicio en pantalla: del entrenamiento abierto, o de uno terminado que se está corrigiendo.
const corrigiendo = () => location.hash.startsWith('#/corregir/');
const actual = () => {
  const [, , id, i] = location.hash.split('/');
  const e = corrigiendo() ? buscarTerminado(id) : enCurso();
  return { e, ej: e?.ejercicios[corrigiendo() ? i : e.actual] };
};
const serieActual = () => { const { e, ej } = actual(); const i = ej ? indiceSerie(ej) : -1; return { e, ej, i, s: ej?.series[i] }; };

// Que la serie activa quede a la vista completa, arriba del cronómetro y del botón.
const mostrarEditor = () => $('.editor')?.scrollIntoView({ block: 'nearest' });

// ---------- Pantalla: respaldo ----------

function verRespaldo() {
  const hechos = estado.entrenamientos.filter(e => e.fin).length;
  const { ultimoRespaldo, copiaPrevia } = estado.ajustes;
  return `<h1>Respaldo</h1>
  <section class="bloque"><div class="junto"><h2>${ultimoRespaldo ? 'Último respaldo' : 'Todavía no tienes un respaldo'}</h2>
    <p class="suave">${ultimoRespaldo ? fechaLarga(ultimoRespaldo) : 'Tus datos solo están en este aparato.'}</p>
    <p class="suave">${plural(estado.rutinas.length, 'día', 'días')} de rutina y ${plural(hechos, 'entrenamiento', 'entrenamientos')}.</p></div>
    <button class="boton principal" data-a="respaldar">Guardar respaldo</button>
    <p class="suave chico">En el iPhone elige «Guardar en Archivos» y una carpeta de iCloud Drive. Si borras el ícono de la app, se borran sus datos y solo los recuperas con este archivo.</p></section>
  <section class="seccion"><h2>Excel</h2><p class="suave">Una lista de todas tus series, para abrir en Excel. No sirve para restaurar.</p>
    <button class="boton" data-a="exportarCsv" ${hechos ? '' : 'disabled'}>Exportar a CSV</button></section>
  <section class="seccion"><h2>Restaurar</h2><p class="suave">Reemplaza todo lo que hay en la app con lo que trae un respaldo.</p>
    <button class="boton" data-a="restaurar">Elegir archivo de respaldo</button>
    ${copiaPrevia ? `<button class="boton" data-a="deshacerRestaurar">Volver a lo que tenía antes de restaurar</button>` : ''}</section>
  <p class="suave chico">Versión ${VERSION_APP}</p>`;
}

const marcaFecha = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
};

// En el iPhone abre el menú Compartir; en la computadora lo descarga. Devuelve false si se canceló.
async function entregarArchivo(nombre, tipo, contenido) {
  const archivo = new File([contenido], nombre, { type: tipo });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo] });
      return true;
    } catch (e) {
      if (e.name === 'AbortError' || e.name === 'InvalidStateError') return false; // cancelado o ya abierto
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(archivo);
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}

function elegirArchivo(alElegir) {
  const c = document.createElement('input');
  c.type = 'file';
  c.accept = '.json,application/json';
  c.hidden = true;
  c.onchange = () => { c.remove(); alElegir(c.files[0]); };
  document.body.append(c);
  c.click();
}

async function hacerRespaldo() {
  const creado = Date.now();
  const texto = JSON.stringify(Logica.crearRespaldo(estado, creado));
  if (!await entregarArchivo(`mi-rutina-respaldo-${marcaFecha()}.json`, 'application/json', texto)) { avisar('No se guardó el respaldo'); return; }
  await ponerAjuste('ultimoRespaldo', creado);
  avisar('Respaldo listo');
  pintar();
}

// Antes de reemplazar se guarda una copia de lo actual, por si fue el archivo equivocado.
async function aplicarDatos(nuevo, ultimoRespaldo) {
  const copiaPrevia = { ...Logica.crearRespaldo(estado), ultimoRespaldo: estado.ajustes.ultimoRespaldo ?? null };
  const bien = await conAviso(Datos.reemplazarTodo(nuevo, { copiaPrevia, ultimoRespaldo }));
  if (bien) await cargar();
  return bien;
}

async function restaurarArchivo(archivo) {
  let nuevo;
  try { nuevo = Logica.leerRespaldo(await archivo.text()); }
  catch (error) { avisar(error.message); return; }
  const cuenta = d => `${plural(d.rutinas.length, 'día', 'días')} de rutina y ${plural(d.entrenamientos.length, 'entrenamiento', 'entrenamientos')}`;
  const texto = `El respaldo es del ${fechaLarga(nuevo.creado)} y trae ${cuenta(nuevo)}. Reemplaza lo que tienes ahora: ${cuenta(estado)}.`;
  if (!await confirmar('¿Restaurar este respaldo?', texto, 'Restaurar')) return;
  if (await aplicarDatos(nuevo, nuevo.creado)) { avisar('Respaldo restaurado'); pintar(); }
}

// ---------- Acciones de los botones ----------

const acciones = {
  ...accionesCronometro, ...accionesHistorial, ...accionesProgreso,

  // Inicio
  async iniciar({ id }) {
    const r = rutina(id);
    if (!r.items.length) { location.hash = `#/rutina/${id}`; return; }
    // Si quedó otro día abierto: sin series ni notas se cierra solo; con algo anotado, decide el usuario.
    const abierto = enCurso();
    if (abierto?.rutinaId === id) { location.hash = '#/entreno'; return; }
    const series = abierto ? abierto.ejercicios.reduce((n, x) => n + Logica.seriesHechas(x).length, 0) : 0;
    if (abierto && (series || abierto.ejercicios.some(x => x.nota.trim()))) {
      const que = await ventana(`<div class="contenido"><h2>${esc(abierto.rutinaNombre)} sigue abierto</h2>
        <p class="suave">${series ? `Llevas ${plural(series, 'serie hecha', 'series hechas')}. Si lo terminas, se guardan en tu historial.` : 'Tiene una nota, pero ninguna serie hecha. Si empiezas otro día, la nota se borra.'}</p>
        <button class="boton principal" data-v="seguir">Seguir con ${esc(abierto.rutinaNombre)}</button>
        <button class="boton" data-v="cerrar">${series ? 'Terminarlo y empezar' : 'Empezar'} ${esc(r.nombre)}</button>
        <button class="boton" data-cancelar>Cancelar</button></div>`,
      (d, cerrar) => d.querySelectorAll('[data-v]').forEach(b => { b.onclick = () => cerrar(b.dataset.v); }));
      if (!que) return;
      if (que === 'seguir') { location.hash = '#/entreno'; return; }
    }
    const hecho = hechoEstaSemana(id);
    if (hecho) {
      const que = await ventana(`<div class="contenido"><h2>Ya hiciste ${esc(r.nombre)} esta semana</h2>
        <p class="suave">Quedó guardado el ${fechaCorta(hecho.inicio)}. Si fue una prueba, ábrelo y bórralo.</p>
        <button class="boton principal" data-v="ver">Ver lo que hice</button>
        <button class="boton" data-v="repetir">Hacerlo otra vez</button>
        <button class="boton" data-cancelar>Cancelar</button></div>`,
      (d, cerrar) => d.querySelectorAll('[data-v]').forEach(b => { b.onclick = () => cerrar(b.dataset.v); }));
      if (!que) return;
      if (que === 'ver') { location.hash = `#/historial/${hecho.id}`; return; }
    }
    serieElegida = null;
    if (abierto) {
      Cronometro.detener();
      // Si no se pudo guardar, no se empieza otro encima.
      const bien = series ? await guardar('entrenamientos', Logica.cerrarEntrenamiento(abierto)) : await borrar('entrenamientos', abierto.id);
      if (!bien) return;
      avisar(series ? `${abierto.rutinaNombre} quedó guardado` : `Se cerró ${abierto.rutinaNombre}, no tenía series hechas`);
    }
    await guardar('entrenamientos', {
      id: Logica.nuevoId(), rutinaId: r.id, rutinaNombre: r.nombre, inicio: Date.now(), fin: null, actual: 0,
      ejercicios: r.items.map(it => Logica.prepararEjercicio(ejercicio(it.ejercicioId), it, estado.entrenamientos))
    });
    navigator.storage?.persist?.(); // pide al teléfono no borrar los datos por falta de espacio
    location.hash = '#/entreno';
  },
  actualizarApp() { sw.waiting?.postMessage('activar'); },

  // Rutinas
  abrirRutina({ id }) { location.hash = `#/rutina/${id}`; },
  async agregarRutina() {
    const orden = Math.max(-1, ...estado.rutinas.map(r => r.orden)) + 1;
    const r = { id: Logica.nuevoId(), nombre: `Día ${estado.rutinas.length + 1}`, orden, items: [] };
    await guardar('rutinas', r);
    location.hash = `#/rutina/${r.id}`;
  },
  async moverRutina({ id, d }) {
    const i = estado.rutinas.findIndex(r => r.id === id);
    const [r] = estado.rutinas.splice(i, 1);
    estado.rutinas.splice(i + Number(d), 0, r);
    estado.rutinas.forEach((x, n) => { x.orden = n; });
    await conAviso(Datos.guardar('rutinas', ...estado.rutinas));
    pintar();
  },
  async borrarRutina() {
    const r = rutinaAbierta();
    if (!await confirmar(`¿Borrar ${r.nombre}?`, 'Tus entrenamientos anteriores de este día se conservan.', 'Borrar día', 'peligro')) return;
    await borrar('rutinas', r.id);
    location.hash = '#/rutinas';
  },
  async agregarItem() {
    const r = rutinaAbierta();
    const e = await elegirEjercicio();
    if (!e) return;
    const rango = e.tipo === 'tiempo' ? { min: 30, max: 45 } : { min: 8, max: 12 };
    r.items.push({ id: Logica.nuevoId(), ejercicioId: e.id, series: 3, ...rango });
    await guardar('rutinas', r);
    pintar();
    scrollTo(0, document.body.scrollHeight);
  },
  async moverItem({ id, d }) {
    const r = rutinaAbierta();
    const i = r.items.findIndex(x => x.id === id);
    const [it] = r.items.splice(i, 1);
    r.items.splice(i + Number(d), 0, it);
    await guardar('rutinas', r);
    pintar();
  },
  async quitarItem({ id }) {
    const r = rutinaAbierta();
    const nombre = ejercicio(r.items.find(x => x.id === id).ejercicioId).nombre;
    if (!await confirmar(`¿Quitar ${nombre}?`, 'Solo se quita de este día. Lo que ya registraste se conserva.', 'Quitar', 'peligro')) return;
    r.items = r.items.filter(x => x.id !== id);
    await guardar('rutinas', r);
    pintar();
  },
  async editarEjercicio({ id }) { if (await formularioEjercicio(ejercicio(id))) pintar(); },

  // Entrenamiento
  async irA({ i }) {
    const { e } = actual();
    e.actual = Number(i);
    serieElegida = null;
    await guardar('entrenamientos', e);
    pintar(true);
  },
  siguiente() { return acciones.irA({ i: siguienteEjercicio(actual().e) }); },
  verSerie({ i }) { serieElegida = Number(i); pintar(); mostrarEditor(); },
  soltarSerie() { serieElegida = null; pintar(); },
  ajustar({ campo, d }) {
    const { e, ej, s } = serieActual();
    if (campo === 'nivel') {
      const x = maquina(ej);
      Logica.ponerNivel(s, x, Math.min(x.niveles.length, Math.max(1, s.nivel + Number(d))));
      $('[data-c=serie][data-campo=nivel]').value = s.nivel;
      $('[data-equivale]').textContent = lecturaPeso(ej, s);
      guardar('entrenamientos', e);
      return;
    }
    const valor = Logica.mover(s[campo], Number(d), campo === 'peso' ? Logica.PASO[s.unidad] : Logica.PASO[campo]);
    if (!cabe(ej, s, campo, valor)) return;
    s[campo] = valor;
    if (campo === 'peso') s.nivel = null;
    $(`[data-c=serie][data-campo=${campo}]`).value = s[campo];
    if (campo === 'peso') $('[data-equivale]').textContent = lecturaPeso(ej, s);
    guardar('entrenamientos', e);
  },
  async unidad({ u }) {
    const { e, ej, s } = serieActual();
    if ((anotaNivel(ej, s) ? 'nivel' : s.unidad) === u) return;
    // Si te arrepientes y regresas a como estaba, vuelve el número exacto.
    const regreso = s.antesDeCambiar;
    const vuelve = regreso?.resultado === s.peso && (regreso.nivel != null ? 'nivel' : regreso.unidad) === u;
    const antes = { peso: s.peso, unidad: s.unidad, nivel: s.nivel ?? null };
    if (vuelve) Object.assign(s, { peso: regreso.peso, unidad: regreso.unidad, nivel: regreso.nivel ?? null });
    else if (u === 'nivel') Logica.ponerNivel(s, maquina(ej), Logica.nivelCercano(maquina(ej), s.peso, s.unidad));
    else Object.assign(s, { peso: Logica.convertir(s.peso, s.unidad, u), unidad: u, nivel: null });
    s.antesDeCambiar = { ...antes, resultado: s.peso };
    await guardar('entrenamientos', e);
    pintar();
  },
  async completar() {
    const { e, ej, i, s } = serieActual();
    const falta = Logica.faltaEnSerie(ej.tipo, s);
    if (falta) { avisar(falta); return; }
    Cronometro.prepararSonido(); // tiene que ser aquí, durante el toque
    const previas = [...Logica.sesiones(estado.entrenamientos, ej.ejercicioId, ej.tipo).map(x => x.mejor)];
    const deHoy = e.ejercicios.filter(x => x.ejercicioId === ej.ejercicioId && x.tipo === ej.tipo).flatMap(Logica.seriesHechas);
    const esMarca = previas.length && Logica.supera(ej.tipo, s, Logica.mejorDe(ej.tipo, [...previas, ...deHoy]));
    s.hecha = true;
    s.fecha = Date.now();
    Logica.propagarPeso(ej.series, i);
    serieElegida = null;
    if (e.ejercicios.some(pendientes)) Cronometro.iniciar(ejercicio(ej.ejercicioId)?.descanso ?? 90);
    else Cronometro.detener();
    await guardar('entrenamientos', e);
    pintar();
    mostrarEditor();
    if (esMarca) avisar(`Nueva mejor marca: ${Logica.textoSerie(ej.tipo, s)}`);
  },
  async desmarcar() {
    const { e, s } = serieActual();
    s.hecha = false;
    s.fecha = null;
    await guardar('entrenamientos', e);
    pintar();
  },
  async agregarSerie() {
    const { e, ej } = actual();
    ej.series.push(Logica.crearSerie(ej.tipo, ejercicio(ej.ejercicioId)?.unidad ?? 'kg', ej.objetivo.min, ej.series.at(-1)));
    serieElegida = null;
    if (corrigiendo()) {
      Object.assign(ej.series.at(-1), { hecha: true, fecha: e.fin });
      serieElegida = ej.series.length - 1;
    }
    await guardar('entrenamientos', e);
    pintar();
  },
  // Solo se ofrece en series sin hacer; una hecha primero se marca como no hecha.
  async quitarSerie() {
    const { e, ej, i } = serieActual();
    ej.series.splice(i, 1);
    serieElegida = null;
    if (!e.ejercicios.some(pendientes)) Cronometro.detener();
    await guardar('entrenamientos', e);
    pintar();
  },
  async saltar() {
    const { e, ej } = actual();
    ej.saltado = !ej.saltado;
    const otro = siguienteEjercicio(e);
    if (ej.saltado && otro >= 0) e.actual = otro;
    serieElegida = null;
    await guardar('entrenamientos', e);
    pintar(true);
  },
  async cambiar() {
    const { e, ej } = actual();
    const otro = await elegirEjercicio();
    if (!otro || otro.id === ej.ejercicioId) return;
    const nuevo = Logica.prepararEjercicio(otro, objetivoPara(otro, ej), estado.entrenamientos);
    // Si ya habías hecho series del original, se conservan y el nuevo queda después.
    const hechas = Logica.seriesHechas(ej);
    if (hechas.length) { ej.series = hechas; e.ejercicios.splice(++e.actual, 0, nuevo); }
    else e.ejercicios[e.actual] = nuevo;
    serieElegida = null;
    await guardar('entrenamientos', e);
    pintar(true);
  },
  async sumar() {
    const { e, ej } = actual();
    const otro = await elegirEjercicio();
    if (!otro) return;
    e.ejercicios.push(Logica.prepararEjercicio(otro, objetivoPara(otro, ej), estado.entrenamientos));
    e.actual = e.ejercicios.length - 1;
    serieElegida = null;
    await guardar('entrenamientos', e);
    pintar(true);
  },
  async terminar() {
    const { e } = actual();
    const faltan = e.ejercicios.reduce((n, x) => n + pendientes(x), 0);
    if (!e.ejercicios.some(x => Logica.seriesHechas(x).length)) return acciones.descartar();
    const texto = faltan ? `${faltan === 1 ? 'Queda 1 serie' : `Quedan ${faltan} series`} sin completar. Solo se guardan las completadas.` : 'Completaste todas las series.';
    if (!await confirmar('¿Terminar entrenamiento?', texto, 'Terminar')) return;
    Cronometro.detener();
    if (await guardar('entrenamientos', Logica.cerrarEntrenamiento(e))) avisar('Entrenamiento guardado');
    location.hash = '#/';
  },
  async descartar() {
    const { e } = actual();
    const n = e.ejercicios.reduce((t, x) => t + Logica.seriesHechas(x).length, 0);
    if (!await confirmar('¿Descartar entrenamiento?', n ? `Se borran las series que completaste hoy (${n}). No se puede deshacer.` : 'No has completado ninguna serie, así que no hay nada que guardar.', 'Descartar', 'peligro')) return;
    Cronometro.detener();
    await borrar('entrenamientos', e.id);
    if (hechoEstaSemana(e.rutinaId)) avisar(`Descartado. Queda guardado otro ${e.rutinaNombre} en Historial`);
    location.hash = '#/';
  },

  // Respaldo
  // Estas no se esperan: el menú Compartir y el selector de archivos no deben bloquear la app.
  respaldar() { hacerRespaldo(); },
  exportarCsv() { entregarArchivo(`mi-rutina-${marcaFecha()}.csv`, 'text/csv', Logica.crearCsv(estado.entrenamientos)); },
  restaurar() { elegirArchivo(restaurarArchivo); },
  async deshacerRestaurar() {
    const previo = Logica.leerRespaldo(JSON.stringify(estado.ajustes.copiaPrevia));
    if (!await confirmar('¿Volver a los datos de antes?', `Regresan los datos que tenías el ${fechaLarga(previo.creado)}: ${plural(previo.entrenamientos.length, 'entrenamiento', 'entrenamientos')}.`, 'Volver')) return;
    if (await aplicarDatos(previo, estado.ajustes.copiaPrevia.ultimoRespaldo)) { avisar('Datos recuperados'); pintar(); }
  }
};

// Al cambiar de ejercicio se conserva la meta, salvo que uno sea por tiempo y el otro no.
function objetivoPara(nuevo, ej) {
  const mismoTipo = (nuevo.tipo === 'tiempo') === (ej.tipo === 'tiempo');
  const rango = mismoTipo ? {} : nuevo.tipo === 'tiempo' ? { min: 30, max: 45 } : { min: 8, max: 12 };
  return { ...ej.objetivo, ...rango };
}

// ---------- Lo que se escribe se guarda en cada tecla ----------

const campos = {
  nombreRutina(el) {
    const r = rutina(el.dataset.id);
    r.nombre = el.value.trim() || 'Sin nombre';
    guardar('rutinas', r);
  },
  objetivo(el) {
    const r = rutinaAbierta();
    const it = r.items.find(x => x.id === el.dataset.id);
    const n = Math.round(Logica.numero(el.value) ?? 0);
    if (n < 1) return;
    it[el.dataset.campo] = el.dataset.campo === 'series' ? Math.min(20, n) : n;
    guardar('rutinas', r);
  },
  serie(el) {
    const { e, ej, s } = serieActual();
    const { campo } = el.dataset;
    const n = Logica.numero(el.value);
    const valor = n == null || campo === 'peso' ? n : Math.round(n);
    if (campo === 'nivel') {
      const x = maquina(ej);
      if (valor > x.niveles.length) { avisar(`Esta máquina llega al nivel ${x.niveles.length}`); return; }
      if (!valor && s.hecha) return;
      Logica.ponerNivel(s, x, valor ?? 0);
    } else {
      if (!cabe(ej, s, campo, valor)) return;
      s[campo] = valor;
      if (campo === 'peso') s.nivel = null;
    }
    if (campo !== 'reps' && ej.tipo === 'peso') $('[data-equivale]').textContent = lecturaPeso(ej, s);
    guardar('entrenamientos', e);
  },
  fecha(el) {
    const e = buscarTerminado(el.dataset.id);
    const [a, m, d] = el.value.split('-').map(Number);
    if (!(a >= 2000) || el.value > diaIso(Date.now())) return;
    const nueva = new Date(e.inicio);
    nueva.setFullYear(a, m - 1, d);
    Logica.moverFecha(e, nueva.getTime());
    guardar('entrenamientos', e);
  },
  nota(el) {
    const { e, ej } = actual();
    ej.nota = el.value;
    guardar('entrenamientos', e);
  }
};

// Al salir del campo se muestra lo que de verdad quedó guardado.
const alSalir = {
  objetivo(el) {
    const r = rutinaAbierta();
    const it = r?.items.find(x => x.id === el.dataset.id);
    if (!it) return;
    if (it.max < it.min) {
      if (el.dataset.campo === 'max') it.min = it.max; else it.max = it.min;
      guardar('rutinas', r);
    }
    el.closest('.numeros').querySelectorAll('input').forEach(c => { c.value = it[c.dataset.campo]; });
  },
  fecha(el) {
    const e = buscarTerminado(el.dataset.id);
    if (e) el.value = diaIso(e.inicio);
  },
  serie(el) {
    const { s } = serieActual();
    if (s) el.value = (el.dataset.campo === 'nivel' ? s.nivel || null : s[el.dataset.campo]) ?? '';
  }
};

// ---------- Arranque ----------

function pintar(arriba = false) {
  const [, ruta = '', id, indice] = location.hash.split('/');
  const y = scrollY;
  const vistas = { '': verInicio, rutinas: verRutinas, rutina: () => verRutina(id), entreno: verEntreno, respaldo: verRespaldo,
    historial: () => id ? verEntrenamiento(id) : verHistorial(), corregir: () => verCorregir(id, Number(indice)),
    progreso: () => id ? verProgresoDe(id) : verProgreso() };
  const registrando = ruta === 'entreno' || ruta === 'corregir';
  indiceGrafica = null;
  pantalla.innerHTML = (vistas[ruta] ?? verInicio)();
  pantalla.className = `${registrando ? 'entreno' : ''} ${ruta === 'entreno' && Cronometro.activo() ? 'descansando' : ''}`;
  $('#menu').hidden = registrando;
  Cronometro.actualizar();
  const seccion = ruta === 'rutina' ? 'rutinas' : ruta;
  document.querySelectorAll('#menu a').forEach(a => {
    if (a.getAttribute('href') === `#/${seccion}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  $('.saltos [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  scrollTo(0, arriba ? 0 : y);
}

let ocupado = false;
document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-a]');
  if (!b || ocupado) return;
  $('#aviso').hidden = true;
  ocupado = true; // evita que un doble toque haga la acción dos veces
  try { await acciones[b.dataset.a](b.dataset); } finally { ocupado = false; }
});
document.addEventListener('input', ev => {
  $('#aviso').hidden = true;
  campos[ev.target.dataset.c]?.(ev.target);
});
document.addEventListener('focusout', ev => alSalir[ev.target.dataset?.c]?.(ev.target));
document.addEventListener('focusin', ev => { if (ev.target.matches('[data-c=serie], [data-c=objetivo]')) ev.target.select(); });
addEventListener('hashchange', () => { navego = true; serieElegida = null; pintar(true); });

async function prepararSinInternet() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  let habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (habia) location.reload();
    habia = true; // la primera instalación no necesita recargar
  });
  sw = await navigator.serviceWorker.register('sw.js');
  const revisar = () => { if (sw.waiting && habia && !location.hash.slice(2)) pintar(); };
  sw.addEventListener('updatefound', () => sw.installing?.addEventListener('statechange', revisar));
  revisar();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sw.update().catch(() => {}); });
}

(async () => {
  try {
    await cargar();
  } catch (e) {
    console.error(e);
    pantalla.innerHTML = '<h1>No pude abrir tus datos</h1><p>Cierra la app por completo y vuelve a abrirla. No borres el ícono: tus datos siguen en el teléfono.</p>';
    return;
  }
  if (!estado.ajustes.iniciada) {
    if (!estado.rutinas.length) {
      for (const [orden, nombre] of ['Día 1', 'Día 2', 'Día 3', 'Día 4'].entries()) {
        await guardar('rutinas', { id: Logica.nuevoId(), nombre, orden, items: [] });
      }
    }
    await ponerAjuste('iniciada', true);
  }
  if (!estado.ajustes.diasNumerados) {
    for (const r of Logica.numerarDias(estado.rutinas)) await guardar('rutinas', r);
    await ponerAjuste('diasNumerados', true);
  }
  Cronometro.reanudar();
  pintar();
  prepararSinInternet().catch(console.error);
})();
