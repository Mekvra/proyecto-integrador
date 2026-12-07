---
numero: 5
nombre: Janan Libardo Carreño Riaño
rol: Líder de instrumentación y software
github: JananLC
foto: janan.webp
sigla: CTO
tareas:
  - Repositorio en GitHub, página web y MES de la planta
  - "Modelo físico ISA-88: áreas, celdas y unidades"
  - "Operaciones de manufactura ISA-95: producción, calidad y mantenimiento"
  - HMI/SCADA y gemelo digital en Tecnomatix Plant Simulation
  - Aprueba la calidad del entregable final y la sustentación
---

#### Reflexión

Al terminar el proyecto me quedó una idea clara: en la automatización industrial, el problema ya no es hacer funcionar una máquina. Lo difícil es que toda la planta hable el mismo idioma. Cuando me tocó llevar la parte de instrumentación y software, mi forma de ver las cosas cambió. Antes el software me parecía un fin en sí mismo; después entendí que es el centro de las operaciones. Crear un data warehouse, integrar estructuras EDT/WBS y desarrollar un portal ERP · MES fue, a fin de cuentas, un trabajo de arquitectura de la información.

Estudiar ISA-95 desde esa mirada me mostró una brecha del sector: la unión entre OT e IT. Un flujo en el que un dato nace en un PLC y llega a un ERP sin que el operador lo copie a mano no es un requisito de aula. Es una ventaja real frente a la competencia. Llevé la misma lógica a Tecnomatix. La máquina de llenado de vasos funcionaba el 84,5 % de la jornada, pero esa cifra cobraba sentido al simular fallas verdaderas y cambios de formato. Los promedios pueden ocultar el panorama. A veces el cuello de botella no es físico: son registros que no llegan a tiempo a quien decide.

Lo que más valoro no son las líneas de código ni las horas de simulación. Me interesa la capacidad de coordinar sistemas complejos. Con hardware escaso no forcé el equipo: repartí el gemelo digital entre cinco computadoras. Algo parecido ocurrió con la revisión de 136 ventanas de interfaz y 12 perfiles de usuario; aquello exigió resistencia técnica. No programé el robot por las limitaciones de mi máquina. Aun así, encargarme de la integración me mostró que, en la ingeniería actual, quien diseña los enlaces vale tanto como quien arma el componente. Esta vivencia se pareció a un ensayo de la vida laboral: un ecosistema donde control, simulación y conducción deben coexistir sin roces.

#### La inteligencia artificial

Con la IA viví un cambio de paradigma en mi manera de entender al ingeniero moderno. La usé como asistente para programar el portal y automatizar Tecnomatix. El aprendizaje más profundo no fue técnico; fue madurez profesional. Esa herramienta escribe código muy bien y ofrece una segunda mirada. Frente a una planta real, sin embargo, puede ser ingenua. Varias veces propuso explicaciones lógicas sobre la eficiencia energética global que no tenían respaldo en las cifras que habíamos recogido.

Eso me llevó a replantear mi papel. El ingeniero del futuro no competirá con la IA por escribir más rápido; se distinguirá por su criterio. En el equipo fijamos una regla estricta: nada sale sin validarse contra la documentación técnica y contra pruebas reales. Esa herramienta acelera la implementación. La responsabilidad ética y técnica de lo que se hace sigue siendo nuestra. Aprender a controlarla, a detectar sus fallas y a usarla para cerrarlas fue quizá la experiencia más completa que me dio este campo.

#### Lo que recomiendo

- **Acordar el contrato de datos desde el inicio.** Antes de programar o simular, conviene aclarar cómo se comunican los sistemas: qué variables, bajo qué estándar y cada cuánto. Así se evitan retrabajos al integrar PLC, gemelo digital y ERP.
- **Comprobar la capacidad de cálculo del equipo.** Cada integrante necesita desde el principio el hardware adecuado para NX, RobotStudio y Tecnomatix. Un procesador escaso condiciona el reparto de tareas y el alcance de cada actividad.
- **Validar con una sola fuente de verdad.** Para que modelos, sitio web y documentos financieros mantengan coherencia, todas las áreas deben manejar los mismos datos maestros y actualizarlos a la vez cuando cambie el alcance.
- **Integrar pronto, aunque sea con una versión sencilla.** La unión OT/IT no puede quedar al azar. Conectar los módulos con una base común durante las primeras semanas permite descubrir fallos de comunicación y prepara el gemelo digital.
- **Fijar reglas claras de versionado y archivo.** Una estructura común y pocas pautas para colaborar evitan perder información. También aseguran que el trabajo de todos esté disponible y guardado.
