// Gemelo digital de la línea de yogurts en Siemens NX MCD (Pablo de Jesús Arcila).
// Cifras y tags tomados de la presentación de la sustentación final (diapositivas 24 a 36 y 49).

export interface Fila { e: string; plc: string[]; gem: string[] }
export interface Estacion { k: string; t: string; img: string; w: number; h: number; plc: number; gem: number; d: string; filas: Fila[] }

export const ESTACIONES: Estacion[] = [
  {
    k: 'llenadora', t: 'Llenadora de vasos', img: 'nx-llenadora-vasos.webp', w: 1221, h: 948, plc: 16, gem: 6,
    d: 'La llenadora rotativa forma, llena, tapa y sella los vasos. El disco gira con una junta de bisagra y cada cabezal es un eje con control de posición: el PLC manda destino y velocidad, y el gemelo le devuelve la posición real.',
    filas: [
      { e: 'Banda de la llenadora', plc: ['Banda_Llenadora_Marcha · BOOL', 'Banda_Llenadora_Velocidad · DINT'], gem: [] },
      { e: 'Disco rotativo', plc: ['Disco_Destino · DINT', 'Disco_Velocidad · DINT'], gem: ['Disco_Angulo · REAL'] },
      { e: 'Formación de vasos', plc: ['Llenadora_Formar_Vasos · BOOL'], gem: [] },
      { e: 'Cabezal de llenado', plc: ['Cabezal_Llenado_Destino · DINT', 'Cabezal_Llenado_Velocidad · DINT'], gem: ['Cabezal_Llenado_Posicion · REAL'] },
      { e: 'Cabezal de tapas', plc: ['Cabezal_Tapas_Destino · DINT', 'Cabezal_Tapas_Velocidad · DINT'], gem: ['Cabezal_Tapas_Posicion · REAL'] },
      { e: 'Cabezal de sellado', plc: ['Cabezal_Sellado_Destino · DINT', 'Cabezal_Sellado_Velocidad · DINT'], gem: ['Cabezal_Sellado_Posicion · REAL'] },
      { e: 'Elevador', plc: ['Elevador_Destino · DINT', 'Elevador_Velocidad · DINT'], gem: ['Elevador_Posicion · REAL'] },
      { e: 'Empujador de vasos', plc: ['Empujador_Destino · DINT', 'Empujador_Velocidad · DINT'], gem: ['Empujador_Posicion · REAL'] },
      { e: 'Entrega de plantillas', plc: ['Llenadora_Entregar_Plantillas · BOOL'], gem: [] },
    ],
  },
  {
    k: 'encajonadora', t: 'Acumulación y encajonadora', img: 'nx-encajonadora.webp', w: 1212, h: 1075, plc: 9, gem: 10,
    d: 'La banda B311 acumula los vasos hasta completar el grupo. Las ventosas bajan con el cabezal Z, el carro X las lleva sobre la caja y el cabezal B las suelta; tres sensores confirman el grupo medio, en tope y completo.',
    filas: [
      { e: 'Banda de acumulación', plc: ['Banda_B311_Marcha · BOOL', 'Banda_B311_Velocidad · DINT'], gem: ['Sensor_Entrada_B311 · BOOL', 'Sensor_Acumulacion_U311 · BOOL', 'Sensor_Cola_1_U311 · BOOL', 'Sensor_Cola_2_U311 · BOOL'] },
      { e: 'Grupo de vasos', plc: [], gem: ['Sensor_Grupo_Medio_U311 · BOOL', 'Sensor_Grupo_En_Tope_U311 · BOOL', 'Sensor_Grupo_Completo_U311 · BOOL'] },
      { e: 'Cabezal vertical Z', plc: ['Cabezal_Z_Destino · DINT', 'Cabezal_Z_Velocidad · DINT'], gem: ['Cabezal_Z_Posicion · REAL'] },
      { e: 'Carro horizontal X', plc: ['Carro_X_Destino · DINT', 'Carro_X_Velocidad · DINT'], gem: ['Carro_X_Posicion · REAL'] },
      { e: 'Cabezal B', plc: ['Cabezal_B_Destino · DINT', 'Cabezal_B_Velocidad · DINT'], gem: ['Cabezal_B_Posicion · REAL'] },
      { e: 'Vacío de las ventosas', plc: ['Ventosas_Vacio · BOOL'], gem: [] },
    ],
  },
  {
    k: 'formadora', t: 'Formadora y cerradoras', img: 'nx-formadora.webp', w: 1167, h: 1057, plc: 9, gem: 9,
    d: 'La formadora arma la caja y el expulsor la pone en la banda índice, que la lleva a la zona de llenado. Como la línea es rápida, dos cerradoras trabajan en paralelo: retiran la caja abierta y entregan la cerrada.',
    filas: [
      { e: 'Formadora de cajas', plc: ['Formadora_Formar_Caja · BOOL'], gem: ['Sensor_Caja_Formada_A_U311 · BOOL', 'Sensor_Caja_Formada_B_U311 · BOOL'] },
      { e: 'Expulsor de cajas', plc: ['Expulsor_Destino · DINT', 'Expulsor_Velocidad · DINT'], gem: ['Expulsor_Posicion · REAL'] },
      { e: 'Banda índice de cajas', plc: ['Banda_Indice_Marcha · BOOL', 'Banda_Indice_Velocidad · DINT'], gem: ['Sensor_Zona_Llenado_U311 · BOOL'] },
      { e: 'Paso a cerradoras', plc: [], gem: ['Sensor_Paso_Cerradora_U311 · BOOL'] },
      { e: 'Cerradora 1', plc: ['Cerradora_Retirar_Caja_Abierta · BOOL', 'Cerradora_Entregar_Caja_Cerrada · BOOL'], gem: ['Sensor_Caja_En_Cerradora_U311 · BOOL', 'Retiro_Activo_U311 · BOOL'] },
      { e: 'Cerradora 2', plc: ['Cerradora_2_Retirar_Caja_Abierta · BOOL', 'Cerradora_2_Entregar_Caja_Cerrada · BOOL'], gem: ['Sensor_Caja_En_Cerradora_2_U311 · BOOL', 'Retiro_2_Activo_U311 · BOOL'] },
    ],
  },
  {
    k: 'botellas', t: 'Botellas y potes', img: 'nx-botellas-potes.webp', w: 1672, h: 842, plc: 10, gem: 5,
    d: 'Las líneas de botellas y de potes no se automatizan: llegan por su banda a una mesa donde los operarios encajonan a mano. El PLC solo marcha las bandas y la prensa de potes, y cuenta lo que entra y sale.',
    filas: [
      { e: 'Banda de botellas', plc: ['Banda_Producto_U312_Marcha · BOOL', 'Banda_Producto_U312_Velocidad · DINT'], gem: ['Sensor_Llegada_U312 · BOOL'] },
      { e: 'Encajonado de botellas', plc: ['Soltar_Botella_U312 · BOOL', 'Entregar_Caja_U312 · BOOL'], gem: ['Sensor_Salida_U312 · BOOL'] },
      { e: 'Banda de potes', plc: ['Banda_Producto_U313_Marcha · BOOL', 'Banda_Producto_U313_Velocidad · DINT'], gem: ['Sensor_Llegada_U313 · BOOL'] },
      { e: 'Prensa de potes', plc: ['Cabezal_U313_Destino · DINT', 'Cabezal_U313_Velocidad · DINT'], gem: ['Cabezal_U313_Posicion · REAL'] },
      { e: 'Encajonado de potes', plc: ['Soltar_Pote_U313 · BOOL', 'Entregar_Caja_U313 · BOOL'], gem: ['Sensor_Salida_U313 · BOOL'] },
    ],
  },
  {
    k: 'robot', t: 'Salida y robot', img: 'nx-robot.webp', w: 1329, h: 809, plc: 14, gem: 10,
    d: 'Tres bandas largas llevan las cajas a la celda. El robot IRB 660 de NX no calcula trayectorias: copia los ángulos J1, J2, J3 y J6 que llegan de RobotStudio a través del PLC, y su pinza responde a Robot_Gripper.',
    filas: [
      { e: 'Salida de vasos', plc: ['Banda_BC311_Marcha · BOOL', 'Banda_BC311_Velocidad · DINT'], gem: ['Sensor_Caja_En_Etiquetadora_U311 · BOOL'] },
      { e: 'Salida de botellas', plc: ['Banda_BC312_Marcha · BOOL', 'Banda_BC312_Velocidad · DINT'], gem: ['Sensor_Caja_En_Etiquetadora_U312 · BOOL'] },
      { e: 'Salida de potes', plc: ['Banda_BC313_Marcha · BOOL', 'Banda_BC313_Velocidad · DINT'], gem: ['Sensor_Caja_En_Etiquetadora_U313 · BOOL'] },
      { e: 'Bandas largas', plc: [], gem: ['Bandas_Largas_Listas · BOOL · interna'] },
      { e: 'Toma del robot', plc: [], gem: ['Sensor_Robot_U311 · BOOL', 'Sensor_Robot_U312 · BOOL', 'Sensor_Robot_U313 · BOOL'] },
      { e: 'Almacenes', plc: [], gem: ['Sensor_Almacen_Lleno_U311 · BOOL · interna', 'Sensor_Almacen_Lleno_U312 · BOOL · interna', 'Sensor_Almacen_Lleno_U313 · BOOL · interna'] },
      { e: 'Robot IRB 660', plc: ['Robot_J1_NX · REAL', 'Robot_J2_NX · REAL', 'Robot_J3_NX · REAL', 'Robot_J6_NX · REAL'], gem: [] },
      { e: 'Pinza del robot', plc: ['Robot_Gripper · BOOL'], gem: [] },
      { e: 'Modo sin robot', plc: ['Borrar_Caja_Almacen_U311 · BOOL', 'Borrar_Caja_Almacen_U312 · BOOL', 'Borrar_Caja_Almacen_U313 · BOOL'], gem: [] },
    ],
  },
];

// Los 14 elementos de la vista superior del gemelo (diapositiva 26), con la estación que los detalla.
export const ELEMENTOS: { n: number; t: string; d: string; est: string }[] = [
  { n: 1, t: 'Llenadora rotativa de vasos', d: 'Forma, llena, tapa y sella; recetas de 540 a 900 cajas/h. El disco y los cabezales son ejes con control de posición.', est: 'llenadora' },
  { n: 2, t: 'Banda de acumulación B311', d: 'Acumula los vasos y arma cada grupo; cuatro sensores vigilan la entrada, la acumulación y la cola.', est: 'encajonadora' },
  { n: 3, t: 'Encajonadora con ventosas', d: 'Cabezal Z, carro X y cabezal B: toman el grupo completo con vacío y lo sueltan dentro de la caja.', est: 'encajonadora' },
  { n: 4, t: 'Formadora de cajas', d: 'Arma la caja; el expulsor la pone en la banda índice, que la lleva a la zona de llenado.', est: 'formadora' },
  { n: 5, t: 'Dos cerradoras de cajas', d: 'Trabajan en paralelo porque la línea es rápida: retiran la caja abierta y entregan la cerrada.', est: 'formadora' },
  { n: 6, t: 'Etiquetadoras', d: 'Una por línea. Su sensor cuenta cada caja que sale hacia la celda de paletizado.', est: 'robot' },
  { n: 7, t: 'Llenadora de botellas U312', d: 'Llena y tapa las botellas; la banda de producto las lleva a la mesa de encajonado.', est: 'botellas' },
  { n: 8, t: 'Llenadora de potes U313', d: 'Llena los potes; la prensa es un eje con control de posición mandado por el PLC.', est: 'botellas' },
  { n: 9, t: 'Mesa de encajonado de botellas', d: 'Encajonado manual: el operario arma la caja y la entrega a la banda de salida.', est: 'botellas' },
  { n: 10, t: 'Mesa de encajonado de potes', d: 'Encajonado manual de los potes, con el mismo esquema de la mesa de botellas.', est: 'botellas' },
  { n: 11, t: 'Bandas largas hacia el robot', d: 'BC311, BC312 y BC313, con marcha y velocidad desde el PLC; cuatro empujadores giran las cajas en las esquinas.', est: 'robot' },
  { n: 12, t: 'Almacenes con empujadores', d: 'Guardan las cajas frente al robot. Sin robot, el PLC las borra de la escena para no detener la línea.', est: 'robot' },
  { n: 13, t: 'Robot paletizador IRB 660', d: 'Copia los ángulos J1, J2, J3 y J6 de RobotStudio; la pinza toma la caja con Robot_Gripper.', est: 'robot' },
  { n: 14, t: 'Estibas', d: 'Vasos al norte, botellas al este y potes al sur. Palé de 1.000 × 1.200 mm: 7 capas de 6 cajas.', est: 'robot' },
];

export const FISICA = [
  { n: 86, t: 'Sensores de colisión', d: 'detectan vasos, botellas, potes y cajas' },
  { n: 49, t: 'Cuerpos rígidos', d: 'piezas con masa que se mueven con la física' },
  { n: 96, t: 'Cuerpos de colisión', d: 'formas que chocan y se apoyan entre sí' },
  { n: 3, t: 'Superficies de transporte', d: 'arrastran el producto en la llenadora, la acumulación y el índice' },
  { n: 18, t: 'Juntas deslizantes', d: 'ejes lineales: cabezales, elevador, carro y empujadores' },
  { n: 14, t: 'Juntas de bisagra', d: 'giros: disco de la llenadora y ejes del robot' },
  { n: 9, t: 'Juntas fijas', d: 'piezas sujetas a otra que se mueve' },
  { n: 23, t: 'Controles de posición', d: 'llevan cada eje al destino y a la velocidad pedidos' },
  { n: 17, t: 'Fuentes', d: 'crean vasos, botellas, potes y cajas' },
  { n: 22, t: 'Sumideros', d: 'retiran el producto que entra a la caja o sale de la escena' },
];
