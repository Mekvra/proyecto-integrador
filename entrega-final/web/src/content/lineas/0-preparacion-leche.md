---
# orden 0 = etapas compartidas por las tres líneas (se muestran antes de las pestañas)
nombre: Tronco común · 160.000 L/día
orden: 0
resumen: Recursos compartidos por las tres líneas, desde que llega la cisterna hasta que la leche queda lista en el silo de cada línea.
etapas:
  - nombre: Recepción
    tipo: Discreto · Batch
    variables:
      - "≈ 8 cisternas de 20.000 L al día"
      - "Se analiza y se enfría a 4 °C"
      - "Antibióticos: negativo (PCC-1)"
  - nombre: Leche cruda
    tipo: Batch
    variables:
      - "2 tanques de 60.000 L"
      - "La primera que llega es la primera que sale, máximo 24 h"
  - nombre: Clarificación y estandarización
    tipo: Continuo
    variables:
      - "20.000 L/h a 55 °C"
      - "Grasa a la medida de cada línea"
      - "La crema sobrante va a U126"
  - nombre: Pasteurización HTST
    tipo: Continuo
    variables:
      - "75 °C por 15 s"
      - "20.000 L/h, válvula de desvío (PCC-2)"
  - nombre: Silos por línea
    tipo: Batch
    variables:
      - "Yogurts U123A–C · quesos U124A/B · leche U125A/B"
      - "2–4 °C, máximo 24 h"
---
