// Base de datos dentro del teléfono (IndexedDB).
// REGLA: para cambiar la estructura se sube VERSION y se agrega un paso nuevo en `actualizar`.
// Nunca se borran almacenes ni se cambia NOMBRE: ahí vive el historial del usuario.
const Datos = (() => {
  const NOMBRE = 'mi-rutina';
  const VERSION = 1;
  let conexion = null;
  let cola = Promise.resolve();

  function actualizar(db, desde) {
    if (desde < 1) {
      db.createObjectStore('ejercicios', { keyPath: 'id' });
      db.createObjectStore('rutinas', { keyPath: 'id' });
      db.createObjectStore('entrenamientos', { keyPath: 'id' });
      db.createObjectStore('ajustes', { keyPath: 'clave' });
    }
  }

  function abrir() {
    conexion ??= new Promise((ok, mal) => {
      const p = indexedDB.open(NOMBRE, VERSION);
      p.onupgradeneeded = ev => actualizar(p.result, ev.oldVersion);
      p.onsuccess = () => {
        const db = p.result;
        db.onclose = () => { conexion = null; };
        db.onversionchange = () => { db.close(); conexion = null; };
        ok(db);
      };
      p.onerror = () => { conexion = null; mal(p.error); };
    });
    return conexion;
  }

  async function transaccion(almacenes, modo, trabajo) {
    const db = await abrir();
    return new Promise((ok, mal) => {
      // "strict": no se da por guardado hasta que está escrito en el teléfono.
      const t = db.transaction(almacenes, modo, { durability: 'strict' });
      const resultado = trabajo(t);
      t.oncomplete = () => ok(resultado);
      t.onabort = t.onerror = () => mal(t.error || new Error('No se pudo guardar'));
    });
  }

  // Las operaciones van en fila. iOS a veces corta la conexión al volver a la app:
  // en ese caso se abre de nuevo y se intenta otra vez.
  function enFila(almacenes, modo, trabajo) {
    const tarea = cola.then(async () => {
      try {
        return await transaccion(almacenes, modo, trabajo);
      } catch (error) {
        if (error?.name === 'QuotaExceededError') throw error;
        conexion = null;
        return transaccion(almacenes, modo, trabajo);
      }
    });
    cola = tarea.catch(() => {});
    return tarea;
  }

  const TODOS = ['ejercicios', 'rutinas', 'entrenamientos', 'ajustes'];

  async function leerTodo() {
    const pedidos = await enFila(TODOS, 'readonly', t => TODOS.map(n => t.objectStore(n).getAll()));
    const [ejercicios, rutinas, entrenamientos, ajustes] = pedidos.map(p => p.result);
    return { ejercicios, rutinas, entrenamientos, ajustes: Object.fromEntries(ajustes.map(a => [a.clave, a.valor])) };
  }

  const guardar = (almacen, ...objetos) =>
    enFila([almacen], 'readwrite', t => { objetos.forEach(o => t.objectStore(almacen).put(o)); });

  const borrar = (almacen, id) => enFila([almacen], 'readwrite', t => { t.objectStore(almacen).delete(id); });

  const ponerAjuste = (clave, valor) => guardar('ajustes', { clave, valor });

  // Todo o nada: si algo falla a la mitad, los datos anteriores se quedan como estaban.
  const reemplazarTodo = (nuevo, ajustes) => enFila(TODOS, 'readwrite', t => {
    for (const n of ['ejercicios', 'rutinas', 'entrenamientos']) {
      t.objectStore(n).clear();
      nuevo[n].forEach(o => t.objectStore(n).put(o));
    }
    for (const [clave, valor] of Object.entries(ajustes)) t.objectStore('ajustes').put({ clave, valor });
  });

  return { leerTodo, guardar, borrar, ponerAjuste, reemplazarTodo };
})();
