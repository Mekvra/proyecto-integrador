---
numero: 1
nombre: Luis Alberto Mendoza
rol: Líder de automatización
github: lmendozar2001
foto: luis.webp
sigla: OT/IT
tareas:
  - Programación de las fases en PLC (Logix Emulate) y Grafcet
  - Recetas maestras ISA-88 de las 9 referencias y registro de lote
  - Investigación con cifras de volúmenes, lotes y tiempos
  - Simulación y pruebas del gemelo digital
  - Aprueba el modelo físico, la trazabilidad y la ciberseguridad OT/IT
---

#### Lo que hice

Construí el modelo ISA-88 de la línea: el modelo de proceso, el procedimental, los diagramas y el modelo físico, además de las recetas maestras de las nueve referencias con su registro de lote. Armé el ritmo semanal de la línea de yogurts, con los paros planeados de limpieza y mantenimiento; hice la simulación en Simulink de la línea continua y su integración con la página del tronco común, y trabajé en el VSM de la propuesta y en la revisión de las cifras financieras de la entrega final.

#### Lo que aprendí

Aprendí que la base del modelo, la norma y los datos de entrada, debe fijarse antes de construir, porque si cambia después, todo lo que depende de ella queda desajustado. Entendí que cada línea tiene su presentación y que la receta solo cambia dentro de ella. Y que una cifra no vale sin su fuente: varios documentos daban valores distintos para una misma variable, y tuve que rastrear cuál era la correcta.

#### Lo difícil

La mayor dificultad técnica fue la simulación en Simulink, para la que necesité orientación con funciones, bloques y procesos simulados. También me costó entender las áreas de mis compañeros y estudiarlas a fondo para ver la mejora integral. Lo que más complicó el trabajo fue el cambio de alcance: el kéfir pasó a leche UHT y obligó a rehacer modelos y documentos, en su mayoría de ISA-88.

#### La inteligencia artificial

Usé Claude (Anthropic) y Claude Code como apoyo para buscar fuentes sobre plantas lácteas, orientarme en Simulink y MATLAB, y ayudarme con el código HTML de la página del tronco común. Sus respuestas fueron un punto de partida que verifiqué, y me equivoqué al confiar en algunas: propuso un tiempo de producción de 5 a 15 minutos sin base (las recetas dan 8 a 9 h en el fermentador), dio una incubación de 5 a 5,5 h sin verificarla (la receta de fresa indica 5,25 h), afirmó que la masa cambiaba los resultados del yogurt griego (el enfriamiento depende del tiempo) y dejó el tronco común en operación continua de 24 h sin consultarlo con el equipo. Por eso contrasté cada cifra con la guía técnica y las recetas, y hoy reviso el código antes de publicarlo.

#### Lo que recomiendo

Fijar la base del proyecto, con la norma y los datos de entrada, antes de construir, y decidir con todo el equipo cualquier cambio de alcance antes de empezar a modelar. Hacer reuniones semanales en las que cada integrante salga con una tarea clara, estudiar a fondo el área de los demás cuando uno depende de ella, y pedir la fuente de cada cifra antes de usarla.
