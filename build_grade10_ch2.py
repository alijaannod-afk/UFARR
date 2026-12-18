import re

with open('public/assets/aistudio/_10-__________________2_b63fbd6e.txt', encoding='utf-8') as f:
    text = f.read()

pos = text.find('ՊԱՏԱՍԽԱՆՆԵՐԻ ԲԱՆԱԼԻՆԵՐ')
if pos == -1:
    pos = text.find('ՊԱՏԱՍԽԱՆՆԵՐ')
ans_text = text[pos:]

lines = ans_text.splitlines()
for i, l in enumerate(lines[3:120]):
    print(f'{i+3}: {l}')
