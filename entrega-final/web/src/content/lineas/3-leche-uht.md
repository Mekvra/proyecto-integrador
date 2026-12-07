---
nombre: Leche UHT
orden: 3
resumen: 47.186 L/día de leche de larga vida, entera, descremada y con chocolate, en envase aséptico de 1 L. Reemplaza al kéfir.
etapas:
  - nombre: Mezcla y estandarización
    tipo: Batch
    variables:
      - "Mezcla a 60–65 °C"
      - "Tanque U231 con tolva de cacao"
      - "Chocolate: azúcar 6 %, cacao 1,2 %"
  - nombre: Esterilización UHT
    tipo: Continuo
    variables:
      - "Homogeneización 200/50 bar"
      - "137 °C × 4 s en U232 (PCC-L1)"
  - nombre: Tanque aséptico
    tipo: Batch
    variables:
      - "U233 de 20.000 L con aire estéril"
  - nombre: Envasado aséptico
    tipo: Discreto
    variables:
      - "U331, ≈ 7.000 envases de 1 L por hora"
      - "Material esterilizado con H₂O₂"
  - nombre: Liberación
    tipo: Batch
    variables:
      - "Bodega a temperatura ambiente"
      - "Cuarentena de 7 días"
      - "Prueba rápida de esterilidad por lote"
---
