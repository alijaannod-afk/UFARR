import re

with open('public/assets/aistudio/_10-__________________2_b63fbd6e.txt', encoding='utf-8') as f:
    text = f.read()

pos = text.find('ՊԱՏԱՍԽԱՆՆԵՐԻ ԲԱՆԱԼԻՆԵՐ')
if pos == -1:
    pos = text.find('ՊԱՏԱՍԽԱՆՆԵՐ')
ans_text = text[pos:]

matches = re.findall(r'Հարց\s+(\d+)', ans_text)
print('Found question numbers in answers:', len(set(matches)))
print('First 20:', matches[:20])
