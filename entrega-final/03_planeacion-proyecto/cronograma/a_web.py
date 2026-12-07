# Genera entrega-final/web/src/data/cronograma.json desde 17_Cronograma_proyecto_Lacteos_Altos_de_Teusaca.xlsx.
# Hoja «Trabajo MEVKRA»: fechas, % de avance y corte; los días hábiles, el avance de cada fase, el avance global y el
# estado se calculan con las mismas fórmulas del libro. Hoja «Cronograma» de 17_..._reorganizado.xlsx: plan del proyecto de 43 semanas.
# Uso: python a_web.py
import json, os, datetime as dt, openpyxl
D = os.path.dirname(os.path.abspath(__file__))
wb = openpyxl.load_workbook(os.path.join(D, '17_Cronograma_proyecto_Lacteos_Altos_de_Teusaca.xlsx'), data_only=True)
fest = {r[0].date() for r in wb['Festivos'].iter_rows(min_row=4, values_only=True) if isinstance(r[0], dt.datetime)}
def habiles(a, b):
    n, d = 0, a
    while d <= b:
        if d.weekday() < 5 and d not in fest: n += 1
        d += dt.timedelta(days=1)
    return n
ws = wb['Trabajo MEVKRA']
corte = ws['C4'].value.date()
iso = lambda d: d.isoformat()
FASES = {'1': 'Estudio y propuesta, hasta el 11 de diciembre', '2': 'Gestión y contratación', '3': 'Implementación · base común',
         '4': 'Implementación · yogurts', '5': 'MES y ERP · implementación', '6': 'Medición, evaluación y cierre'}
def limpio(t):  # «yogurt» con t (Res. 2310 de 1986) y mayúsculas sostenidas a frase
    t = t.replace('yogures', 'yogurts').replace('Yogures', 'Yogurts').replace('YOGURES', 'yogurts')
    return t.replace('PARADA PROGRAMADA', 'Parada programada')
def estado(av, a, b):
    return 'Terminada' if av >= 1 else 'Pendiente' if corte < a else 'Atrasada' if corte > b else 'En curso'
fases, hitos, fase = [], [], None
for r in ws.iter_rows(min_row=7, values_only=True):
    _, edt, nom, tipo, resp, ini, fin, _, pred, av = r[:10]
    if not tipo: continue
    if tipo == 'Fase':
        fase = {'codigo': edt, 'nombre': FASES.get(edt, limpio(nom)), 'responsable': '', 'tareas': []}; fases.append(fase); continue
    ini, fin, av = ini.date(), fin.date(), float(av or 0)
    if tipo == 'Hito':
        hitos.append({'codigo': edt, 'nombre': limpio(nom.replace('◆', '').strip()), 'responsable': '', 'inicio': iso(ini), 'fin': iso(fin), 'avance': av, 'estado': estado(av, ini, fin)})
        continue
    fase['tareas'].append({'codigo': edt, 'nombre': limpio(nom), 'responsable': resp or '', 'inicio': iso(ini), 'fin': iso(fin), 'avance': av,
                           'dias': habiles(ini, fin), 'estado': estado(av, ini, fin), 'parada': tipo == 'Parada'})
num = den = 0
for f in fases:
    T = f['tareas']
    a = min(dt.date.fromisoformat(t['inicio']) for t in T); b = max(dt.date.fromisoformat(t['fin']) for t in T)
    w = sum(t['dias'] for t in T); av = sum(t['dias'] * t['avance'] for t in T) / w
    f.update(inicio=iso(a), fin=iso(b), avance=round(av, 3), estado=estado(av, a, b))
    num += sum(t['dias'] * t['avance'] for t in T); den += w
todas = [dt.date.fromisoformat(t[k]) for f in fases for t in f['tareas'] for k in ('inicio', 'fin')]
wr = openpyxl.load_workbook(os.path.join(D, '17_Cronograma_proyecto_Lacteos_Altos_de_Teusaca_reorganizado.xlsx'), data_only=True)
c = wr['Cronograma']
frase = lambda s: s[0] + s[1:].lower().replace('scada', 'SCADA').replace('mes ', 'MES ').replace('erp', 'ERP') if s.isupper() else s
plan = []
for r in c.iter_rows(min_row=5, values_only=True):
    if r[0] is None or not isinstance(r[3], (int, float)): continue
    plan.append({'edt': str(r[0]), 'nombre': limpio(frase(r[1])).replace('basica', 'básica').replace('Scada', 'SCADA'), 'fase': r[6] == 'Fase', 'responsable': r[2], 'inicio': int(r[3]), 'fin': int(r[4]), 'hito': str(r[0]).startswith('H')})
out = {'fuente': '17_Cronograma_proyecto_Lacteos_Altos_de_Teusaca.xlsx + _reorganizado.xlsx', 'semanas': 43, 'inicio': '2026-09-21', 'fin': iso(max(todas)),
       'corte': iso(corte), 'avance': round(num / den, 3), 'fases': fases, 'hitos': hitos, 'plan52': plan}
p = os.path.join(D, '..', '..', 'web', 'src', 'data', 'cronograma.json')
json.dump(out, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('corte', corte, 'avance', out['avance'], 'fin', out['fin'], 'fases', len(fases), 'hitos', len(hitos), 'plan52', len(plan))
for f in fases: print(' ', f['codigo'], f['nombre'], f['inicio'], f['fin'], f['avance'], f['estado'])
