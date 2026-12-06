# P&ID de la planta

Diagrama de tuberías e instrumentación de Lácteos Altos de Teusacá en su estado actual, en diez láminas con la simbología ISA-5.1: tronco común (recepción, pasteurización y silos), yogurts, quesos, leche UHT, CIP central y convenciones.

## Con la propuesta

`pid_propuesta_envasado_celda.pdf` / `.png` / `.svg` es la lámina de la zona que cambia, en el mismo formato; lo nuevo va en azul:

- Envasado: llenadora rotativa R-LINE en U311 (21.600 / 18.000 vasos/h) y contadores QQI en las tres llenadoras.
- Transportadores de acumulación TA-3410 a TA-3430 con sensores YS.
- Celda robotizada IRB 660 en U341: tres almacenes de toma, pinza de vacío (PSL), tres estaciones de estibado, cortinas de luz, escáner láser, puerta con enclavamiento y SafeMove.
- Control e información: PLC de celda → SCADA Node-RED → MES web → ERP, según los niveles de ISA-95.

Se genera con `python pid_propuesta.py` y `node ../../02_gestion-produccion/vsm/exportar.mjs pid_propuesta_envasado_celda.html 2600 1387`.
