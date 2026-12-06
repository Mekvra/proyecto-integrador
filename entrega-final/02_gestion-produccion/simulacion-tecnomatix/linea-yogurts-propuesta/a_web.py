# Pasa resultados_propuesta.json al formato de la gráfica de uso de la página (web/src/data/uso-yogurt-propuesta.json).
# Llenadoras: trabajo y fallas en las horas disponibles, más las 3,5 h de CIP y relevos (y 1,5 h de cambios en U312), como la guía.
import json, os
D = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(D, 'resultados_propuesta.json'), encoding='utf-8'))
U = R['uso']
r1 = lambda x: round(x * 100, 1)
def eq(cod, nom, k=None, u=None, cambio_h=None):
    u = u or U[k]
    if cambio_h is None:
        return {'codigo': cod, 'nombre': nom, 'trabajo': r1(u['trabajando']), 'cambio': r1(u['cambio']), 'falla': r1(u['falla']),
                'total': r1(u['trabajando'] + u['cambio'] + u['falla'])}
    f = (24 - cambio_h) / 24
    t, c, fa = u['trabajando'] * f, cambio_h / 24, u['falla'] * f
    return {'codigo': cod, 'nombre': nom, 'trabajo': r1(t), 'cambio': r1(c), 'falla': r1(fa), 'total': r1(t + c + fa)}
ferm = {k: sum(U[f][k] for f in ('U211_Fermentador', 'U212_Fermentador', 'U213_Fermentador', 'U218_Fermentador')) / 4 for k in ('trabajando', 'cambio', 'falla')}
W = {'titulo': 'Uso de los equipos de la línea de yogurts', 'techo': 85,
     'nota': 'Simulación de 12 semanas en Tecnomatix de la línea de yogurts con la propuesta: 52 lotes por semana, llenadora rotativa R-LINE en U311 (21.600 vasos/h, OEE 80 %) y celda robotizada IRB 660 en U341. Uso = trabajo + cambios de formato y limpieza + fallas, en % del día; el robot, en % del día completo.',
     'equipos': [eq('U201', 'Formulación', 'U201_Formulacion'), eq('U202', 'Tratamiento de la base', 'U202_Tratamiento'),
                 eq('U211–U218', 'Fermentadores', u=ferm), eq('U215', 'Ruptura y enfriamiento', 'U215_Enfriamiento'),
                 eq('U216', 'Separador del griego', 'U216_Separador_griego'),
                 eq('U311', 'Llenadora R-LINE', 'U311_Vasos', cambio_h=3.5), eq('U312', 'Llenadora de botellas', 'U312_Botellas', cambio_h=5.0),
                 eq('U313', 'Llenadora del griego', 'U313_Griego', cambio_h=3.5), eq('U341', 'Paletizado robotizado', 'U341_Paletizado'),
                 eq('U342', 'Envolvedora', 'U342_Envolvedora')]}
json.dump(W, open(os.path.join(D, '..', '..', '..', 'web', 'src', 'data', 'uso-yogurt-propuesta.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print([(e['codigo'], e['total']) for e in W['equipos']])
