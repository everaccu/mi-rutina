// Máquinas que se anotan por nivel: el peso de cada nivel, en orden, tal como dice su etiqueta.
// La clave es el nombre del ejercicio en la rutina. Se copian al ejercicio la primera vez que abre
// la versión nueva; si el usuario ya puso o quitó sus niveles en Rutinas, se respeta lo suyo.
const MAQUINAS = {
  'Curl femoral sentado': { unidad: 'kg', niveles: [15, 21, 27, 36, 44, 52, 60, 69, 76, 83, 90, 97, 104, 112, 119, 126, 133, 141] }, // Hoist RS-1402
  'Prensa inclinada, pies a media altura': { unidad: 'kg', niveles: [16, 23, 30, 38, 45, 52, 59, 67, 74, 81, 88, 96, 103, 110, 118, 125, 132, 139] }, // Hoist RS-1403
  'Prensa inclinada, pies arriba': { unidad: 'kg', niveles: [16, 23, 30, 38, 45, 52, 59, 67, 74, 81, 88, 96, 103, 110, 118, 125, 132, 139] }, // Hoist RS-1403, la misma máquina
  'Extensión de rodilla': { unidad: 'kg', niveles: [16, 20, 24, 30, 35, 41, 46, 52, 57, 62, 68, 73, 78, 83, 88, 93, 98, 103] }, // Hoist RS-1401
};
