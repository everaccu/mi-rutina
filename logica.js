// Cálculos y reglas de la app. Aquí no se toca la pantalla ni la base de datos,
// por eso se puede probar por separado (ver pruebas/pruebas.html).
const Logica = (() => {
  const KG_POR_LB = 0.45359237;
  const DIA_MS = 24 * 60 * 60 * 1000;
  const DIAS_PARA_RESPALDO = 14;
  const FORMATO_RESPALDO = 1;
  const PASO = { kg: 1, lb: 5, reps: 1, segundos: 5 };

  function nuevoId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  }

  const redondear = (n, decimales) => Number(n.toFixed(decimales));

  // Acepta "12.5" y "12,5". Devuelve null si está vacío o no es un número válido.
  function numero(texto) {
    const limpio = String(texto ?? '').trim().replace(',', '.');
    if (!/^(\d+\.?\d*|\.\d+)$/.test(limpio)) return null;
    return Number(limpio);
  }

  const aKg = (peso, unidad) => peso == null ? null : redondear(unidad === 'lb' ? peso * KG_POR_LB : peso, 2);

  // Al cambiar de unidad: libras enteras, kilos de medio en medio.
  function convertir(peso, de, a) {
    if (peso == null || de === a) return peso;
    return a === 'lb' ? Math.round(peso / KG_POR_LB) : Math.round(peso * KG_POR_LB * 2) / 2;
  }

  // Botones + y −: brincan al siguiente múltiplo (44 lb → 45 → 50).
  function mover(valor, direccion, paso) {
    const v = valor ?? 0;
    const nuevo = direccion > 0 ? Math.floor(v / paso) * paso + paso : Math.ceil(v / paso) * paso - paso;
    return Math.max(0, nuevo);
  }

  const seriesHechas = ej => ej.series.filter(s => s.hecha);

  // Lo más reciente que se hizo de un ejercicio, sin importar en qué día de la rutina.
  // `porNivel` separa la máquina de siempre (true) de la que se usó anotando el peso (false):
  // sus pesos no se comparan bien entre sí. Si no hay nada de ese modo, vale lo más reciente.
  function ultimaVez(entrenamientos, ejercicioId, porNivel = null) {
    const cuentan = x => seriesHechas(x).filter(s => porNivel == null || s.nivel > 0 === porNivel);
    let mejor = null;
    for (const e of entrenamientos) {
      if (!e.fin || (mejor && e.inicio <= mejor.inicio)) continue;
      const ej = e.ejercicios.find(x => x.ejercicioId === ejercicioId && cuentan(x).length);
      if (ej) mejor = { inicio: e.inicio, series: cuentan(ej), planeadas: ej.objetivo.series, nota: ej.nota };
    }
    return mejor || porNivel == null ? mejor : ultimaVez(entrenamientos, ejercicioId);
  }

  // ---------- Máquinas por nivel ----------
  // El ejercicio guarda `niveles`: el peso de cada nivel en orden, en la unidad del ejercicio.
  // La serie guarda `nivel` además de su peso. null = se anotó el peso; 0 = por nivel, sin elegir todavía.

  const tieneNiveles = ejercicio => ejercicio?.tipo === 'peso' && ejercicio.niveles?.length > 0;

  function ponerNivel(s, ejercicio, nivel) {
    s.nivel = nivel;
    s.peso = ejercicio.niveles[nivel - 1] ?? null;
    s.unidad = ejercicio.unidad;
  }

  // El nivel cuyo peso se parece más. 0 si no hay peso.
  function nivelCercano(ejercicio, peso, unidad) {
    if (peso == null) return 0;
    const lejos = ejercicio.niveles.map(p => Math.abs(aKg(p, ejercicio.unidad) - aKg(peso, unidad)));
    return lejos.indexOf(Math.min(...lejos)) + 1;
  }

  // "5 10 12,5" o "5, 10, 12.5" → [5, 10, 12.5]. Lanza un error con lo que no se entiende.
  function leerNiveles(texto) {
    return texto.split(/[\s;]+/).map(t => t.replace(/,$/, '')).filter(Boolean).map(t => {
      const n = numero(t);
      if (n == null) throw new Error(`No entendí «${t}». Separa los pesos con espacios.`);
      return n;
    });
  }

  // Pone los niveles de las máquinas conocidas a los ejercicios que nunca los han tenido.
  // Devuelve los que cambió. `null` significa que el usuario los quitó: se respeta.
  function ponerMaquinas(ejercicios, maquinas) {
    return ejercicios.filter(e => {
      const m = Object.hasOwn(maquinas, e.nombre) ? maquinas[e.nombre] : null;
      if (!m || e.niveles !== undefined || e.tipo !== 'peso') return false;
      e.niveles = [...m.niveles];
      e.unidad = m.unidad;
      return true;
    });
  }

  // Sobrecarga progresiva: si la última vez llegaste al tope de la meta en todas las series, toca subir.
  // `antes` es lo que devuelve ultimaVez. Un ejercicio puede ir en dos días con distinto número de series:
  // basta con haber cumplido las que tocaban aquella vez.
  function avisoSubir(tipo, objetivo, antes) {
    if (!antes || antes.series.length < Math.min(objetivo.series, antes.planeadas ?? objetivo.series)) return null;
    const logrado = s => (tipo === 'tiempo' ? s.segundos : s.reps) >= objetivo.max;
    if (!antes.series.every(logrado)) return null;
    const tope = `Llegaste a ${objetivo.max}${tipo === 'tiempo' ? ' segundos' : ''} en todas las series: hoy puedes`;
    if (tipo === 'peso') return `${tope} subir de ${antes.series.every(s => s.nivel > 0) ? 'nivel' : 'peso'}`;
    return `${tope} hacer más ${tipo === 'tiempo' ? 'tiempo' : 'repeticiones'}`;
  }

  const pesoDe = s => ({ peso: s.peso, unidad: s.unidad, nivel: s.nivel ?? null });
  const mismoPeso = (a, b) => a.peso === b.peso && a.unidad === b.unidad && (a.nivel ?? null) === (b.nivel ?? null);

  function crearSerie(tipo, unidad, minimo, base) {
    const s = {
      peso: tipo === 'peso' ? base?.peso ?? null : null,
      unidad: (tipo === 'peso' && base?.unidad) || unidad,
      nivel: tipo === 'peso' ? base?.nivel ?? null : null,
      reps: tipo === 'tiempo' ? null : base?.reps ?? minimo,
      segundos: tipo === 'tiempo' ? base?.segundos ?? minimo : null,
      hecha: false,
      fecha: null
    };
    s.previo = pesoDe(s);
    return s;
  }

  // Ejercicio listo para registrarse, prellenado con lo de la última vez.
  // Se guarda copia del nombre y del objetivo: editar la rutina no cambia el historial.
  function prepararEjercicio(ejercicio, objetivo, entrenamientos) {
    const porNivel = tieneNiveles(ejercicio);
    const antes = ultimaVez(entrenamientos, ejercicio.id, porNivel || null);
    const series = [];
    for (let i = 0; i < objetivo.series; i++) {
      const base = antes?.series[i] ?? antes?.series.at(-1);
      const s = crearSerie(ejercicio.tipo, ejercicio.unidad, objetivo.min, base);
      s.nivel = null;
      if (porNivel) {
        // Lo anotado en peso solo sirve si es justo el de un nivel; si no, se elige en el gimnasio.
        const igual = ejercicio.niveles.findIndex(p => p === base?.peso && base.unidad === ejercicio.unidad) + 1;
        ponerNivel(s, ejercicio, base?.nivel > 0 && base.nivel <= ejercicio.niveles.length ? base.nivel : igual);
      }
      s.previo = pesoDe(s);
      series.push(s);
    }
    return {
      id: nuevoId(), ejercicioId: ejercicio.id, nombre: ejercicio.nombre, tipo: ejercicio.tipo,
      equipo: ejercicio.equipo, porLado: ejercicio.porLado,
      objetivo: { series: objetivo.series, min: objetivo.min, max: objetivo.max },
      nota: '', saltado: false, series
    };
  }

  // Si cambiaste el peso en esta serie, las siguientes que traían el mismo peso también cambian.
  function propagarPeso(series, i) {
    const s = series[i];
    const antes = s.previo;
    if (!antes || mismoPeso(s, antes)) return;
    for (const otra of series.slice(i + 1)) {
      if (!otra.hecha && mismoPeso(otra, antes)) Object.assign(otra, pesoDe(s), { previo: pesoDe(s) });
    }
    s.previo = pesoDe(s);
  }

  function faltaEnSerie(tipo, s) {
    if (tipo === 'peso' && s.peso == null) return s.nivel === 0 ? 'Elige el nivel' : 'Escribe el peso (0 si fue sin peso)';
    if (tipo === 'tiempo') return s.segundos > 0 ? null : 'Escribe los segundos';
    return s.reps > 0 ? null : 'Escribe las repeticiones';
  }

  function cerrarEntrenamiento(e) {
    const ejercicios = e.ejercicios
      .map(x => ({ ...x, series: seriesHechas(x) }))
      .filter(x => x.series.length);
    const fechas = ejercicios.flatMap(x => x.series.map(s => s.fecha));
    return { ...e, ejercicios, fin: Math.max(e.inicio, ...fechas) };
  }

  function lunesDe(fecha) {
    const d = new Date(fecha);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    return d.getTime();
  }

  // Qué días de la rutina ya se hicieron esta semana (lunes a domingo) y cuál sigue.
  // Un día perdido sigue pendiente, así que se puede reponer cualquier otro día.
  function semana(rutinas, entrenamientos, ahora = Date.now()) {
    const lunes = lunesDe(ahora);
    const hechas = new Map();
    for (const e of entrenamientos) {
      if (e.fin && e.inicio >= lunes) hechas.set(e.rutinaId, Math.max(e.inicio, hechas.get(e.rutinaId) ?? 0));
    }
    return { hechas, sigue: rutinas.find(r => r.items.length && !hechas.has(r.id))?.id ?? null };
  }

  // Un mes para el calendario: cuántos espacios van antes del día 1 (la semana empieza en lunes)
  // y, por cada día, los entrenamientos terminados. `mes` va de 0 a 11.
  function calendario(entrenamientos, anio, mes) {
    const dias = Array.from({ length: new Date(anio, mes + 1, 0).getDate() }, (_, i) => ({ dia: i + 1, hechos: [] }));
    for (const e of [...entrenamientos].sort((a, b) => a.inicio - b.inicio)) {
      const f = new Date(e.inicio);
      if (e.fin && f.getFullYear() === anio && f.getMonth() === mes) dias[f.getDate() - 1].hechos.push(e);
    }
    return { huecos: (new Date(anio, mes, 1).getDay() + 6) % 7, dias };
  }

  // Días sin respaldo, o null si todavía no toca avisar.
  function avisoRespaldo(entrenamientos, ultimoRespaldo, ahora = Date.now()) {
    const terminados = entrenamientos.filter(e => e.fin && (!ultimoRespaldo || e.fin > ultimoRespaldo));
    if (!terminados.length) return null;
    const desde = ultimoRespaldo || Math.min(...terminados.map(e => e.inicio));
    const dias = Math.floor((ahora - desde) / DIA_MS);
    return ahora - desde > DIAS_PARA_RESPALDO * DIA_MS ? dias : null;
  }

  function textoSerie(tipo, s) {
    if (tipo === 'tiempo') return `${s.segundos ?? '–'} s`;
    if (tipo === 'corporal') return `${s.reps ?? '–'} reps`;
    if (s.nivel === 0) return `Nivel – × ${s.reps ?? '–'}`;
    return `${s.nivel ? `Nivel ${s.nivel} · ` : ''}${s.peso ?? '–'} ${s.unidad} × ${s.reps ?? '–'}`;
  }

  function textoObjetivo(tipo, o) {
    const rango = o.max > o.min ? `${o.min}–${o.max}` : `${o.min}`;
    return `${o.series} × ${rango}${tipo === 'tiempo' ? ' s' : ''}`;
  }

  // ---------- Progreso ----------

  // Lo que se compara en cada tipo de ejercicio. El peso siempre en kg, para mezclar kg y libras.
  const valorSerie = (tipo, s) => tipo === 'peso' ? aKg(s.peso, s.unidad) : tipo === 'tiempo' ? s.segundos : s.reps;

  // Con el mismo peso, gana la de más repeticiones.
  function supera(tipo, a, b) {
    const va = valorSerie(tipo, a), vb = valorSerie(tipo, b);
    return va > vb || (tipo === 'peso' && va === vb && a.reps > b.reps);
  }

  // Máximo estimado a una repetición (fórmula de Epley). Con más de 15 repeticiones ya no es confiable.
  function maximoEstimado(s) {
    if (s.peso == null || !(s.reps >= 1 && s.reps <= 15)) return null;
    const kg = aKg(s.peso, s.unidad);
    return redondear(s.reps === 1 ? kg : kg * (1 + s.reps / 30), 1);
  }

  const mejorDe = (tipo, series) => series.reduce((m, s) => !m || supera(tipo, s, m) ? s : m, null);

  // Un renglón por entrenamiento en que se hizo el ejercicio, del más antiguo al más nuevo.
  function sesiones(entrenamientos, ejercicioId, tipo) {
    const lista = [];
    for (const e of entrenamientos) {
      if (!e.fin) continue;
      const series = e.ejercicios.filter(x => x.ejercicioId === ejercicioId && x.tipo === tipo).flatMap(seriesHechas);
      if (!series.length) continue;
      const mejor = mejorDe(tipo, series);
      const estimados = tipo === 'peso' ? series.map(maximoEstimado).filter(v => v != null) : [];
      lista.push({ id: e.id, fecha: e.inicio, series, mejor, max: valorSerie(tipo, mejor), estimado: estimados.length ? Math.max(...estimados) : null });
    }
    return lista.sort((a, b) => a.fecha - b.fecha);
  }

  // Ejercicios que ya tienen registros, con el nombre y tipo más recientes.
  function conHistorial(entrenamientos) {
    const vistos = new Map();
    for (const e of entrenamientos) {
      if (!e.fin) continue;
      for (const x of e.ejercicios) {
        if (!seriesHechas(x).length || vistos.get(x.ejercicioId)?.fecha > e.inicio) continue;
        vistos.set(x.ejercicioId, { id: x.ejercicioId, nombre: x.nombre, tipo: x.tipo, fecha: e.inicio });
      }
    }
    return [...vistos.values()];
  }

  // Escala de la gráfica con números redondos.
  function escala(min, max, partes = 4) {
    if (min === max) { const margen = Math.max(1, max * 0.1); min -= margen; max += margen; }
    const bruto = (max - min) / partes;
    const base = 10 ** Math.floor(Math.log10(bruto));
    const paso = [1, 2, 2.5, 5, 10].map(m => m * base).find(p => p >= bruto * 0.999);
    const desde = Math.max(0, Math.floor(min / paso + 1e-9));
    const hasta = Math.ceil(max / paso - 1e-9);
    const marcas = [];
    for (let i = desde; i <= hasta; i++) marcas.push(redondear(i * paso, 4));
    return { min: marcas[0], max: marcas.at(-1), marcas };
  }

  // ---------- Historial y cronómetro ----------

  // Cambia la fecha de un entrenamiento terminado sin alterar su duración. Nunca queda en el futuro.
  function moverFecha(e, inicio, ahora = Date.now()) {
    const cambio = Math.min(inicio, ahora - (e.fin - e.inicio)) - e.inicio;
    e.inicio += cambio;
    e.fin += cambio;
    for (const x of e.ejercicios) for (const s of x.series) if (s.fecha != null) s.fecha += cambio;
  }

  const textoReloj = segundos => `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;

  // Las primeras versiones llamaban a los días Lunes, Martes, Jueves y Viernes. Solo cambia el nombre.
  // Devuelve los días que cambió; no toca nombres propios ni repite uno que ya exista.
  function numerarDias(rutinas) {
    return rutinas.filter(r => {
      const nuevo = { Lunes: 'Día 1', Martes: 'Día 2', Jueves: 'Día 3', Viernes: 'Día 4' }[r.nombre];
      if (!nuevo || rutinas.some(x => x.nombre === nuevo)) return false;
      r.nombre = nuevo;
      return true;
    });
  }

  // ---------- Respaldo ----------

  function crearRespaldo(estado, ahora = Date.now()) {
    return {
      app: 'mi-rutina', formato: FORMATO_RESPALDO, creado: ahora, diasNumerados: true,
      ejercicios: estado.ejercicios, rutinas: estado.rutinas, entrenamientos: estado.entrenamientos
    };
  }

  const txt = (v, porDefecto = '') => typeof v === 'string' ? v : porDefecto;
  const num = (v, porDefecto = null) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : porDefecto;
  const uno = (v, opciones) => opciones.includes(v) ? v : opciones[0];
  const TIPOS = ['peso', 'corporal', 'tiempo'];
  const EQUIPOS = ['mancuerna', 'barra', 'otro'];
  const UNIDADES = ['kg', 'lb'];

  function lista(v, nombre) {
    if (!Array.isArray(v)) throw new Error(`Al archivo le falta la parte de ${nombre}.`);
    return v;
  }
  function conId(v) {
    if (!v || typeof v.id !== 'string' || !v.id) throw new Error('El archivo tiene datos dañados.');
    return v.id;
  }
  function objetivoLimpio(o) {
    const min = num(o?.min, 8);
    return { series: Math.min(20, Math.max(1, Math.round(num(o?.series, 3)))), min, max: Math.max(min, num(o?.max, min)) };
  }

  // Revisa el archivo completo antes de tocar los datos actuales. Si algo no cuadra, lanza un error.
  function leerRespaldo(texto) {
    let r;
    try { r = JSON.parse(texto); } catch { throw new Error('El archivo no es un respaldo de esta app.'); }
    if (!r || r.app !== 'mi-rutina') throw new Error('El archivo no es un respaldo de esta app.');
    if (!(r.formato <= FORMATO_RESPALDO)) throw new Error('El respaldo es de una versión más nueva. Actualiza la app primero.');

    const ejercicios = lista(r.ejercicios, 'ejercicios').map(e => ({
      id: conId(e), nombre: txt(e.nombre, 'Sin nombre'), tipo: uno(e.tipo, TIPOS), equipo: uno(e.equipo, EQUIPOS),
      porLado: e.porLado === true, unidad: uno(e.unidad, UNIDADES), descanso: num(e.descanso, 90),
      ...(e.niveles === undefined ? {} : { niveles: Array.isArray(e.niveles) && e.niveles.length && e.niveles.every(n => num(n) != null) ? e.niveles : null })
    }));
    const conocidos = new Set(ejercicios.map(e => e.id));
    const rutinas = lista(r.rutinas, 'rutinas').map((x, i) => ({
      id: conId(x), nombre: txt(x.nombre, 'Sin nombre'), orden: num(x.orden, i),
      items: lista(x.items, 'rutinas').filter(it => conocidos.has(it?.ejercicioId)).map(it => ({
        id: conId(it), ejercicioId: it.ejercicioId, ...objetivoLimpio(it)
      }))
    }));
    if (!r.diasNumerados) numerarDias(rutinas); // respaldo anterior al cambio de nombres
    const entrenamientos = lista(r.entrenamientos, 'entrenamientos').map(e => {
      if (num(e?.inicio) == null) throw new Error('El archivo tiene un entrenamiento sin fecha.');
      return {
        id: conId(e), rutinaId: txt(e.rutinaId), rutinaNombre: txt(e.rutinaNombre), inicio: e.inicio, fin: num(e.fin),
        actual: num(e.actual, 0),
        ejercicios: lista(e.ejercicios, 'entrenamientos').map(x => ({
          id: conId(x), ejercicioId: txt(x.ejercicioId), nombre: txt(x.nombre, 'Sin nombre'), tipo: uno(x.tipo, TIPOS),
          equipo: uno(x.equipo, EQUIPOS), porLado: x.porLado === true, objetivo: objetivoLimpio(x.objetivo),
          nota: txt(x.nota), saltado: x.saltado === true,
          series: lista(x.series, 'series').map(s => {
            const serie = {
              peso: num(s?.peso), unidad: uno(s?.unidad, UNIDADES), nivel: num(s?.nivel), reps: num(s?.reps), segundos: num(s?.segundos),
              hecha: s?.hecha === true, fecha: num(s?.fecha, s?.hecha === true ? e.inicio : null)
            };
            serie.previo = pesoDe(serie);
            return serie;
          })
        }))
      };
    });
    return { creado: num(r.creado, 0), ejercicios, rutinas, entrenamientos };
  }

  // ---------- CSV para Excel ----------

  function celda(v) {
    if (v == null) return '';
    let t = String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = "'" + t; // Excel no debe tomarlo como fórmula
    return /[",\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
  }

  function crearCsv(entrenamientos) {
    const dos = n => String(n).padStart(2, '0');
    const filas = [['Fecha', 'Hora', 'Día', 'Ejercicio', 'Serie', 'Peso', 'Unidad', 'Peso en kg', 'Repeticiones', 'Segundos', 'Por lado', 'Nota', 'Nivel']];
    for (const e of entrenamientos.filter(x => x.fin).sort((a, b) => a.inicio - b.inicio)) {
      const d = new Date(e.inicio);
      const fecha = `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
      const hora = `${dos(d.getHours())}:${dos(d.getMinutes())}`;
      for (const ej of e.ejercicios) {
        seriesHechas(ej).forEach((s, i) => filas.push([
          fecha, hora, e.rutinaNombre, ej.nombre, i + 1, s.peso, s.peso == null ? '' : s.unidad, aKg(s.peso, s.unidad),
          s.reps, s.segundos, ej.porLado ? 'Sí' : 'No', ej.nota, s.nivel || ''
        ]));
      }
    }
    // La marca del inicio (BOM) hace que Excel muestre bien los acentos.
    return '\uFEFF' + filas.map(f => f.map(celda).join(',')).join('\r\n') + '\r\n';
  }

  return {
    PASO, nuevoId, numero, aKg, convertir, mover, seriesHechas, ultimaVez, tieneNiveles, ponerNivel, nivelCercano, leerNiveles, ponerMaquinas, avisoSubir, crearSerie, prepararEjercicio, propagarPeso,
    faltaEnSerie, cerrarEntrenamiento, semana, calendario, avisoRespaldo, textoSerie, textoObjetivo,
    supera, maximoEstimado, mejorDe, sesiones, conHistorial, escala, moverFecha, textoReloj, numerarDias, crearRespaldo, leerRespaldo, crearCsv
  };
})();
