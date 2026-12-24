// Cronómetro de descanso. Guarda la hora en que termina (no cuenta segundos),
// así sigue exacto aunque se cambie de app o se cierre y se vuelva a abrir.
const Cronometro = (() => {
  let descanso = null; // { fin, total, avisado }
  let intervalo = null;
  let audio = null;
  let candado = null;  // mantiene la pantalla encendida mientras corre

  const resta = () => Math.max(0, Math.ceil((descanso.fin - Date.now()) / 1000));

  // iOS solo permite sonido si se prepara durante un toque del usuario.
  function prepararSonido() {
    if (estado.ajustes.sonido === false) return;
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'transient'; // suena encima de la música sin quitarla
      audio ??= new AudioContext();
      audio.resume().catch(() => {});
    } catch (e) { console.warn('Sin sonido', e); }
  }

  function sonar() {
    if (!audio || estado.ajustes.sonido === false) return;
    [0, 0.22, 0.44].forEach((espera, i) => {
      const t = audio.currentTime + espera;
      const tono = audio.createOscillator();
      const volumen = audio.createGain();
      tono.frequency.value = i === 2 ? 1175 : 880;
      volumen.gain.setValueAtTime(0.0001, t);
      volumen.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
      volumen.gain.exponentialRampToValueAtTime(0.0001, t + (i === 2 ? 0.45 : 0.16));
      tono.connect(volumen).connect(audio.destination);
      tono.start(t);
      tono.stop(t + 0.5);
    });
  }

  async function encenderPantalla() {
    if (candado || document.hidden || !navigator.wakeLock) return;
    try {
      const nuevo = await navigator.wakeLock.request('screen');
      nuevo.addEventListener('release', () => { if (candado === nuevo) candado = null; });
      if (descanso && !descanso.avisado && !candado) candado = nuevo; else nuevo.release();
    } catch { /* ahorro de batería: el teléfono puede negarlo */ }
  }
  function soltarPantalla() { candado?.release(); candado = null; }

  function panel() {
    if (!descanso) return '';
    if (descanso.avisado) {
      return `<div class="descanso terminado" data-descanso><b class="crece">Descanso terminado</b>
        <button class="texto" data-a="saltarDescanso">Cerrar</button></div>`;
    }
    return `<div class="descanso" data-descanso><span class="avance" data-avance></span>
      <button class="texto" data-a="moverDescanso" data-d="-15" aria-label="Quitar 15 segundos">−15</button>
      <span class="reloj" role="timer" aria-label="Descanso" data-reloj>${Logica.textoReloj(resta())}</span>
      <button class="texto" data-a="moverDescanso" data-d="15" aria-label="Agregar 15 segundos">+15</button>
      <button class="texto" data-a="saltarDescanso">Saltar</button></div>`;
  }

  function actualizar() {
    const reloj = $('[data-reloj]');
    if (!descanso || !reloj) return;
    reloj.textContent = Logica.textoReloj(resta());
    $('[data-avance]').style.transform = `scaleX(${Math.min(1, Math.max(0, (descanso.fin - Date.now()) / (descanso.total * 1000)))})`;
  }

  function revisar() {
    if (!descanso) return;
    if (!descanso.avisado && Date.now() >= descanso.fin) {
      const aTiempo = Date.now() - descanso.fin < 3000; // si volviste mucho después, no hace ruido
      descanso.avisado = true;
      ponerAjuste('descanso', descanso);
      clearInterval(intervalo);
      soltarPantalla();
      const viejo = $('[data-descanso]');
      if (viejo) viejo.outerHTML = panel();
      if (aTiempo) {
        sonar();
        const d = $('#destello');
        d.classList.remove('ver');
        void d.offsetWidth; // reinicia la animación
        d.classList.add('ver');
      }
      return;
    }
    actualizar();
  }

  function arrancar() {
    clearInterval(intervalo);
    intervalo = setInterval(revisar, 200);
    encenderPantalla();
  }

  function iniciar(segundos) {
    if (!segundos) { detener(); return; }
    descanso = { fin: Date.now() + segundos * 1000, total: segundos, avisado: false };
    ponerAjuste('descanso', descanso);
    arrancar();
  }

  function mover(segundos) {
    if (!descanso || descanso.avisado) return;
    descanso.fin += segundos * 1000;
    if (descanso.fin <= Date.now()) { detener(); return; }
    descanso.total = Math.max(descanso.total, resta());
    ponerAjuste('descanso', descanso);
  }

  function detener() {
    clearInterval(intervalo);
    soltarPantalla();
    if (!descanso) return;
    descanso = null;
    ponerAjuste('descanso', null);
  }

  // Al abrir la app: si había un descanso corriendo, continúa donde va.
  function reanudar() {
    const guardado = estado.ajustes.descanso;
    if (!guardado || guardado.avisado || !enCurso() || guardado.fin < Date.now()) return;
    descanso = guardado;
    arrancar();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !descanso) return;
    revisar();
    if (!descanso.avisado) encenderPantalla();
  });

  return { prepararSonido, sonar, panel, actualizar, iniciar, mover, detener, reanudar, activo: () => !!descanso };
})();

const textoDescanso = s => s ? Logica.textoReloj(s) : 'sin cronómetro';

function opcionesDescanso(elegido) {
  const tiempos = [...new Set([0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, elegido])].sort((a, b) => a - b);
  return tiempos.map(s => `<option value="${s}" ${s === elegido ? 'selected' : ''}>${s ? `${Logica.textoReloj(s)} min` : 'Sin cronómetro'}</option>`).join('');
}

const accionesCronometro = {
  moverDescanso({ d }) { Cronometro.mover(Number(d)); if (Cronometro.activo()) Cronometro.actualizar(); else pintar(); },
  saltarDescanso() { Cronometro.detener(); pintar(); },
  async configurarDescanso() {
    const { ej } = actual();
    const e = ejercicio(ej.ejercicioId);
    const r = await ventana(`<form><h2>Descanso</h2>
      <label>Después de cada serie de ${esc(e.nombre)}<select name="descanso">${opcionesDescanso(e.descanso)}</select></label>
      <label class="casilla"><input type="checkbox" name="sonido" ${estado.ajustes.sonido === false ? '' : 'checked'}> Sonido al terminar</label>
      <p class="suave chico">Deja la app abierta durante el descanso: con el teléfono bloqueado no puede avisarte.</p>
      <button class="boton principal">Guardar</button>
      <button type="button" class="boton" data-cancelar>Cancelar</button></form>`,
    (d, cerrar) => {
      const f = $('form', d);
      f.onsubmit = ev => { ev.preventDefault(); cerrar({ descanso: Number(f.descanso.value), sonido: f.sonido.checked }); };
    });
    if (!r) return;
    await guardar('ejercicios', { ...e, descanso: r.descanso });
    await ponerAjuste('sonido', r.sonido);
    pintar();
  }
};
