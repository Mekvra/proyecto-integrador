# Decoración 3D del escenario «Propuesta»: la misma escena de la línea de yogurts de hoy (decorar_3d.py de la primera
# entrega), con dos cambios a la vista: U311 es la llenadora rotativa R-LINE (carrusel de vasos sobre la máquina) y U341
# es la celda robotizada (robot, tres almacenes de toma, tres estibas en formación y reja de seguridad), sin estibadores.
# Devuelve la lista de órdenes SimTalk del grupo gráfico "Deco".
import os

D = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(os.path.join(D, '..', '..', '..', '..', 'primera-entrega', '02_gestion-produccion', 'simulacion-tecnomatix',
                                   'linea-yogures', 'decorar_3d.py'))


def ordenes():
    s = open(SRC, encoding='utf-8').read()
    s = s.replace("os.path.dirname(os.path.abspath(__file__))", repr(os.path.dirname(SRC)), 1)
    s = s.replace("MANUAL = os.environ.get('PALETIZADO') == 'manual'", 'MANUAL = False')
    s = s.replace("'U311 VASOS · 12.000/h'", "'U311 R-LINE · 21.600/h'")
    a = s.index('if not MANUAL:')
    b = s.index('else:', a)
    celda = '''if not MANUAL:
    # celda robotizada IRB 660: robot al centro, un almacén de toma al final de cada banda y tres estibas en formación
    modelo('Robot Kuka.jt', xp + 0.4, yp, giro=180)
    cil(xp + 0.4, yp, 0, 0.75, 0.08, (60, 62, 70))                         # base del robot
    for dy, c in ((-1.6, FRESA), (0.0, NATURAL), (1.6, GRIEGO)):
        caja(xp - 1.4, yp + dy, 0, 1.0, 0.9, 0.8, (150, 155, 165), 0.5)   # almacén de toma (3 cajas)
        caja(xp - 1.4, yp + dy, 0.8, 1.02, 0.92, 0.04, (60, 62, 70))
        caja(xp - 1.25, yp + dy, 0.84, 0.46, 0.38, 0.2, (196, 160, 112))
    estiba(xp + 2.3, yp - 1.6, (FRESA, NATURAL), niveles=3)
    estiba(xp + 2.3, yp, (NATURAL, FRESA), niveles=2)
    estiba(xp + 2.3, yp + 1.6, (GRIEGO,), niveles=1)
    for sy in (-1, 1):                                              # reja de seguridad con cortinas de luz
        caja(xp + 0.6, yp + sy * 2.7, 0, 5.4, 0.05, 1.8, AMARILLO, transp=0.45)
    caja(xp + 3.3, yp, 0, 0.05, 5.4, 1.8, AMARILLO, transp=0.45)
    for sy in (-1, 1):
        cil(xp - 2.1, yp + sy * 2.4, 0, 0.05, 1.6, (40, 44, 55))           # columnas de la cortina de luz
    cartel('U341_Paletizado', 'U341 CELDA ROBOTIZADA', SEC['6'], dy=3.9)
    operario(xp - 1.5, yp - 3.4)
'''
    s = s[:a] + celda + s[b:]
    # carrusel de la R-LINE encima de U311
    s = s.replace("encajonadora('U321_Encajonadora_vasos'", '''_x, _y = W(*COORD['U311_Vasos'])
cil(_x + 0.6, _y, 2.42, 0.72, 0.1, ACERO, brillo=0.9)                        # disco giratorio de la R-LINE
cil(_x + 0.6, _y, 2.52, 0.12, 0.35, (60, 62, 70))
import math as _m
for _k in range(8):
    _a = _k * _m.pi / 4
    cil(_x + 0.6 + 0.55 * _m.cos(_a), _y + 0.55 * _m.sin(_a), 2.52, 0.09, 0.16, (FRESA, NATURAL)[_k % 2], r2=0.12)
encajonadora('U321_Encajonadora_vasos\'''', 1)
    s = s[:s.index("if __name__ == '__main__':")]
    g = {'__name__': 'deco'}
    exec(compile(s, SRC, 'exec'), g)
    return [o for o in g['ORD'] if 'getGraphic("Deco")' in o]


if __name__ == '__main__':
    o = ordenes()
    print(len(o), 'órdenes', sum(x.count('x := ') for x in o), 'figuras')
