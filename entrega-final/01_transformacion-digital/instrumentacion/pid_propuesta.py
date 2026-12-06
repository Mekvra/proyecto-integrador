# Lámina P&ID de la zona que cambia con la propuesta (documento 12): envasado con la llenadora rotativa R-LINE en U311,
# transportadores de acumulación, celda robotizada IRB 660 en U341 y la cadena PLC de celda → SCADA Node-RED → MES → ERP.
# Mismo formato y simbología ISA-5.1 de las diez láminas del estado actual; lo que agrega la propuesta va en azul.
# Uso: python pid_propuesta.py → pid_propuesta_envasado_celda.svg / .html; luego
#      node ../../02_gestion-produccion/vsm/exportar.mjs pid_propuesta_envasado_celda.html 2600 1387
import math, os

D = os.path.dirname(os.path.abspath(__file__))
W, H = 2600, 1387
K, G, AZ = '#000000', '#555555', '#1f4e9a'
F = 'Arial, Helvetica, sans-serif'
S = []


def esc(s): return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def t(x, y, s, size=11, fill=K, w=700, anchor='middle', extra=''):
    for i, ln in enumerate(s.split('\n')):
        S.append(f'<text x="{x}" y="{y + i * size * 1.2:.1f}" font-family="{F}" font-size="{size}" font-weight="{w}" fill="{fill}" text-anchor="{anchor}" {extra}>{esc(ln)}</text>')


def rect(x, y, w, h, stroke=K, sw=2, fill='#fff', dash=''):
    d = f' stroke-dasharray="{dash}"' if dash else ''
    S.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')


def line(pts, c=K, sw=3, dash='', arrow=False):
    d = f' stroke-dasharray="{dash}"' if dash else ''
    m = ' marker-end="url(#ak)"' if arrow and c == K else (' marker-end="url(#aa)"' if arrow else '')
    S.append(f'<polyline points="{" ".join(f"{a},{b}" for a, b in pts)}" fill="none" stroke="{c}" stroke-width="{sw}"{d}{m}/>')


def senal(pts, c=K):                                   # señal eléctrica: discontinua
    line(pts, c, 1.6, '9 6')


def datos(pts, c=AZ, lbl=''):                          # enlace de datos (software): línea con círculos
    line(pts, c, 1.6)
    for (a, b), (p, q) in zip(pts, pts[1:]):
        n = int(math.dist((a, b), (p, q)) // 34)
        for i in range(1, n):
            S.append(f'<circle cx="{a + (p - a) * i / n:.1f}" cy="{b + (q - b) * i / n:.1f}" r="4" fill="#fff" stroke="{c}" stroke-width="1.4"/>')


def inst(x, y, tag, num, c=K, tablero=False):
    S.append(f'<circle cx="{x}" cy="{y}" r="24" fill="#fff" stroke="{c}" stroke-width="2"/>')
    if tablero:
        S.append(f'<line x1="{x - 24}" y1="{y}" x2="{x + 24}" y2="{y}" stroke="{c}" stroke-width="2"/>')
    t(x, y - 4, tag, 10, c)
    t(x, y + 12, num, 10, c)


def plc(x, y, a='PLC', b='OEM', c=K):
    rect(x - 26, y - 26, 52, 52, c, 2)
    S.append(f'<polygon points="{x},{y - 26} {x + 26},{y} {x},{y + 26} {x - 26},{y}" fill="none" stroke="{c}" stroke-width="1.6"/>')
    S.append(f'<line x1="{x - 26}" y1="{y}" x2="{x + 26}" y2="{y}" stroke="{c}" stroke-width="1.6"/>')
    t(x, y - 4, a, 10, c); t(x, y + 12, b, 10, c)


def valvula(x, y, tag, c=K):
    S.append(f'<polygon points="{x - 20},{y - 11} {x + 20},{y + 11} {x + 20},{y - 11} {x - 20},{y + 11}" fill="#fff" stroke="{c}" stroke-width="2"/>')
    S.append(f'<line x1="{x}" y1="{y}" x2="{x}" y2="{y - 20}" stroke="{c}" stroke-width="2"/><line x1="{x - 9}" y1="{y - 20}" x2="{x + 9}" y2="{y - 20}" stroke="{c}" stroke-width="2"/>')
    t(x, y - 30, tag, 10, c)


def caja(x, y, w, h, txt, c=K, sw=2, size=10.5):
    rect(x, y, w, h, c, sw)
    n = txt.count('\n') + 1
    t(x + w / 2, y + h / 2 - (n - 1) * size * 0.6 + size * 0.35, txt, size, c)


def transportador(x, y, w, tag, c=AZ):
    rect(x, y - 13, w, 26, c, 2)
    for cx in (x + 13, x + w - 13):
        S.append(f'<circle cx="{cx}" cy="{y}" r="9" fill="#fff" stroke="{c}" stroke-width="1.6"/>')
    S.append(f'<circle cx="{x + w / 2}" cy="{y + 34}" r="13" fill="#fff" stroke="{c}" stroke-width="1.6"/>')
    t(x + w / 2, y + 38, 'M', 11, c)
    S.append(f'<line x1="{x + w / 2}" y1="{y + 13}" x2="{x + w / 2}" y2="{y + 21}" stroke="{c}" stroke-width="1.6"/>')
    t(x + w / 2, y - 22, tag, 10, c)


def panel(x, w, titulo, modo):
    rect(x, 135, w, 1215, K, 2, 'none', '10 6')
    rect(x, 135, w, 38, K, 2, '#f2f2f2')
    t(x + 20, 159, titulo, 12, K, 700, 'start')
    rect(x + w - 120, 142, 108, 24, K, 1.6)
    t(x + w - 66, 159, f'Modo: {modo}', 10.5)


# marco y rótulo
rect(30, 20, 2540, 95, K, 2)
t(55, 77, 'LÍNEA 1 · YOGURTS · ENVASADO, CELDA ROBOTIZADA Y CONTROL — CON LA PROPUESTA · DIAGRAMA P&ID', 20, K, 700, 'start')
t(2520, 68, 'APM Grupo 6 | 2026-2S', 15, K, 700, 'end')
t(2520, 86, 'Pablo De Jesus Arcila Mora - Daniel Felipe Castro - Luis Alberto Mendoza - David Steven Pinzón Hernández - Janan Libardo Carreño Riaño', 12, K, 400, 'end')

# ── panel 1 · envasado
panel(45, 860, 'U311 – U313: ENVASADO · LLENADORAS EN RED', 'D')
caja(70, 195, 215, 52, 'Desde pulmones U214A/B\ny U217A/B')
line([(110, 247), (110, 870)], K, 3)
LL = [(370, '3110', '3111', 'U311', 'Llenadora rotativa R-LINE\n[U311]\nvasos de 150 y 200 g\n21.600 / 18.000 vasos/h', AZ),
      (615, '3120', '3121', 'U312', 'Llenadora de botellas\n[U312]\nbotellas de 1.000 g\n4.000 botellas/h', K),
      (870, '3130', '3131', 'U313', 'Llenadora de potes\n(pistón) [U313]\npotes de 500 g\n2.400 potes/h', K)]
for y, hv, n, u, txt, c in LL:
    line([(110, y), (205, y)], K, 3)
    valvula(225, y, f'HV-{hv}')
    line([(245, y), (300, y)], K, 3)
    caja(300, y - 18, 56, 36, 'DM')
    inst(328, y - 75, 'XS', str(int(n) + 2))
    senal([(328, y - 51), (328, y - 18)])
    line([(356, y), (478, y)], K, 3, arrow=True)
    rect(455, y - 140, 285, 205, K, 1.4, 'none', '7 5')
    t(512, y - 125, 'Paquete del fabricante', 10, G, 400, 'start', 'font-style="italic"')
    caja(480, y - 50, 230, 100, txt, c, 3 if c == AZ else 2.4, 10.5)
    plc(500, y - 88, c=c)
    inst(585, y - 88, 'TIC', n, K, True)
    inst(655, y - 88, 'WI', n)
    inst(800, y - 88, 'QQI', str(int(n) + 4), AZ, True)          # contador de unidades al MES
    senal([(710, y - 20), (800, y - 20), (800, y - 64)], AZ)
    datos([(500, y - 114), (500, y - 152), (880, y - 152)])
    t(880, y - 160, 'a PLC de celda', 9.5, AZ, 400, 'end')
    line([(710, y), (905, y)], AZ, 3, arrow=False)
    t(808, y + 18, 'cajas', 10, AZ, 400)
caja(80, 1010, 300, 70, 'DM: detector de metales (PCC-5)\ncon alarma y parada de la llenadora;\nel operador separa el producto', K, 1.6, 10.5)
caja(80, 1100, 300, 70, 'CIP-L de U311 – U313 (fabricante)\nCada llenadora es una presentación;\nal cambiar de referencia, lavado', K, 1.6, 10.5)
caja(420, 1010, 455, 160, 'Cada llenadora recibe por red la receta\ny la orden del lote desde el MES, y\nreporta conteos (QQI), paros y fallas\nal PLC de celda: el registro del lote\nse llena solo y el OEE se calcula\nen el MES con datos de máquina.', AZ, 2, 11)

# ── panel 2 · transportadores y celda
panel(915, 885, 'TRANSPORTADORES DE ACUMULACIÓN Y CELDA ROBOTIZADA [U341]', 'D')
for i, (y, *_r) in enumerate(LL):
    line([(915, y), (950, y)], AZ, 3)
    transportador(950, y, 250, f'Transportador de acumulación TA-34{i + 1}0')
    inst(1222, y - 75, 'YS', f'34{i + 1}1', AZ)
    senal([(1222, y - 51), (1222, y)], AZ)
    line([(1200, y), (1290, y)], AZ, 3, arrow=True)
rect(1265, 225, 515, 900, AZ, 2.4, 'none', '14 7')
t(1277, 245, 'Cerramiento de la celda U341 · puerta con enclavamiento', 10.5, AZ, 700, 'start')
for i, (y, *_r) in enumerate(LL):
    caja(1290, y - 32, 95, 64, f'Almacén\nde toma {i + 1}', AZ, 2)
R0 = (1505, 615)
S.append(f'<circle cx="{R0[0]}" cy="{R0[1]}" r="235" fill="none" stroke="{AZ}" stroke-width="1.4" stroke-dasharray="4 5"/>')
S.append(f'<circle cx="{R0[0]}" cy="{R0[1]}" r="58" fill="#fff" stroke="{AZ}" stroke-width="3"/>')
t(R0[0], R0[1] - 6, 'Robot', 11, AZ); t(R0[0], R0[1] + 9, 'IRB 660', 11, AZ); t(R0[0], R0[1] + 24, '[U341]', 10, AZ)
t(R0[0], R0[1] + 255, 'alcance 3,15 m · SafeMove limita zonas y velocidad', 10, AZ, 400)
caja(1435, 430, 140, 52, 'Pinza de vacío\n(capas de cajas)', AZ, 2)
line([(R0[0], 482), (R0[0], 557)], AZ, 2)
inst(1630, 410, 'PSL', '3414', AZ)
senal([(1575, 456), (1606, 425)], AZ)
for i, y in enumerate((330, 615, 900)):
    caja(1645, y - 45, 110, 90, f'Estación de\nestibado {i + 1}', AZ, 2)
    inst(1700, y + 82, 'XS', f'341{5 + i}', AZ)
    t(1736, y + 86, 'cortina', 9.5, AZ, 400, 'start')
    t(1736, y + 98, 'de luz', 9.5, AZ, 400, 'start')
inst(1330, 1060, 'XS', '3418', AZ)
t(1362, 1064, 'escáner láser de área', 10, AZ, 400, 'start')
inst(1560, 1060, 'ZS', '3419', AZ)
t(1592, 1064, 'puerta de la celda', 10, AZ, 400, 'start')
line([(1755, 900), (1793, 900), (1793, 1180), (1640, 1180), (1640, 1205)], K, 3, arrow=True)
t(1716, 1172, 'estibas', 10, K, 400)
caja(1530, 1205, 220, 70, 'Cámara fría [U411]\n≤ 6 °C en ≤ 12 h\nreposo 12 h a 2 – 4 °C', K, 2.4)
inst(1430, 1300, 'TIC', '4111', K, True)
inst(1500, 1300, 'TR', '4111')
senal([(1454, 1300), (1476, 1300)])
caja(960, 1205, 330, 110, 'Las cajas ya no se estiban a mano:\nel robot las toma de los tres\nalmacenes y arma las estibas\nde las tres líneas a la vez.\n649 cajas/h · 942 de diseño', AZ, 2, 11)

# ── panel 3 · control e información
panel(1810, 745, 'CONTROL E INFORMACIÓN · ISA-95 NIVELES 1 A 4', '—')
NIV = [(225, 'ERP propio de la empresa\ncompras · ventas · inventarios · nómina', 'Nivel 4', K),
       (395, 'MES web Mekvra\nórdenes · recetas ISA-88 · OEE · trazabilidad', 'Nivel 3', AZ),
       (565, 'SCADA Node-RED\nplanta completa · alarmas · históricos', 'Nivel 2', AZ)]
for y, txt, niv, c in NIV:
    caja(1900, y, 420, 82, txt, c, 2.4, 12)
    t(2345, y + 46, niv, 11, G, 400, 'start')
plc(2110, 800, 'PLC', 'celda', AZ)
t(2150, 790, 'PLC de celda [U341]', 11, AZ, 700, 'start')
t(2150, 806, 'llenadoras, transportadores y robot', 10, AZ, 400, 'start')
t(2345, 745, 'Nivel 1', 11, G, 400, 'start')
datos([(2110, 307), (2110, 395)], K)
datos([(2110, 477), (2110, 565)])
datos([(2110, 647), (2110, 774)])
t(2124, 350, 'pedido → orden · consumos y producción ← ', 10, G, 400, 'start')
t(2124, 520, 'receta y orden ↓ · conteos y OEE ↑', 10, AZ, 400, 'start')
t(2124, 712, 'MQTT · estados, conteos y alarmas', 10, AZ, 400, 'start')
for x, txt in ((1905, 'PLC OEM\nU311 – U313'), (2045, 'Controlador\ndel robot\nIRC5 · SafeMove'), (2185, 'Transportadores\nTA-3410 – 3430\ny sensores YS'), (2325, 'Seguridad\nXS 3415 – 3418\nZS 3419')):
    caja(x, 900, 125, 80, txt, AZ, 2, 10)
    datos([(x + 62, 826), (x + 62, 900)]) if x != 2325 else senal([(x + 62, 826), (x + 62, 900)], AZ)
line([(1967, 826), (2387, 826)], AZ, 1.6)
# convenciones
yc = 1040
t(1830, yc, 'Convenciones', 12, K, 700, 'start')
line([(1830, yc + 25), (1890, yc + 25)], K, 3); t(1905, yc + 29, 'Proceso / producto', 10.5, K, 400, 'start')
senal([(1830, yc + 50), (1890, yc + 50)]); t(1905, yc + 54, 'Señal eléctrica', 10.5, K, 400, 'start')
datos([(1830, yc + 75), (1898, yc + 75)], K); t(1905, yc + 79, 'Enlace de datos (red industrial)', 10.5, K, 400, 'start')
rect(1830, yc + 92, 60, 18, AZ, 2.4); t(1905, yc + 105, 'En azul, lo que agrega la propuesta', 10.5, AZ, 700, 'start')
t(2200, yc + 29, 'QQI: contador de unidades (al MES)', 10.5, K, 400, 'start')
t(2200, yc + 54, 'YS: sensor de acumulación', 10.5, K, 400, 'start')
t(2200, yc + 79, 'XS / ZS: seguridad de la celda', 10.5, K, 400, 'start')
t(2200, yc + 104, 'PSL: vacío bajo en la pinza', 10.5, K, 400, 'start')
caja(1830, 1180, 700, 140, 'La celda se detiene si alguien entra (cortinas, escáner o puerta);\nSafeMove deja trabajar al operario en una estación\nmientras el robot estiba en las otras dos.\nSimbología ISA-5.1; numeración como en las láminas del estado actual.', K, 1.6, 11)

defs = (f'<defs><marker id="ak" markerWidth="12" markerHeight="12" refX="10" refY="5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0,0 L10,5 L0,10 z" fill="{K}"/></marker>'
        f'<marker id="aa" markerWidth="12" markerHeight="12" refX="10" refY="5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0,0 L10,5 L0,10 z" fill="{AZ}"/></marker></defs>')
svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}"><rect width="{W}" height="{H}" fill="#fff"/>{defs}{"".join(S)}</svg>'
N = 'pid_propuesta_envasado_celda'
open(os.path.join(D, N + '.svg'), 'w', encoding='utf-8').write(svg)
open(os.path.join(D, N + '.html'), 'w', encoding='utf-8').write(
    f'<!doctype html><html lang="es"><head><meta charset="utf-8"><title>P&amp;ID con la propuesta</title>'
    f'<style>html,body{{margin:0;background:#fff}}svg{{display:block}}</style></head><body>{svg}</body></html>')
print('ok')
