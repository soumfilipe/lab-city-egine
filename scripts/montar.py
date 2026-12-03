#!/usr/bin/env python3
"""Embute engine.js e catalogo.json no index.html (a página publicada precisa ser um arquivo só).

uso: python3 scripts/montar.py
"""
import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
pagina = (RAIZ / 'index.html').read_text(encoding='utf-8').split('\n')
motor = (RAIZ / 'engine.js').read_text(encoding='utf-8').rstrip('\n').split('\n')
catalogo = json.loads((RAIZ / 'catalogo.json').read_text(encoding='utf-8'))

# o motor embutido vai da linha "// Motor de simulação genérico" até a linha em branco antes do </script>
ini = next(i for i, l in enumerate(pagina) if l.startswith('// Motor de simulação genérico'))
fim = ini
while pagina[fim] != '</script>':
    fim += 1
assert motor[-1].startswith('if (typeof module'), 'a última linha do engine.js deve ser o export para o Node'
pagina = pagina[:ini] + motor[:-1] + pagina[fim - 1:]

texto = '\n'.join(pagina)
i = texto.index('const EXEMPLO = ')
j = texto.index('\n', i)
texto = texto[:i] + 'const EXEMPLO = ' + json.dumps(catalogo, ensure_ascii=False) + ';' + texto[j:]

(RAIZ / 'index.html').write_text(texto, encoding='utf-8')
print('index.html montado')
