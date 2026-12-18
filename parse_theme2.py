import re

with open('public/assets/aistudio/_10-__________________2_b63fbd6e.txt', encoding='utf-8') as f:
    text = f.read()

raw_blocks = re.split(r'(?=Հարց\s+\d+\.)', text)
q_blocks = [b.strip() for b in raw_blocks if re.match(r'Հարց\s+\d+\.', b.strip())]

block = q_blocks[0]
lines = block.splitlines()
content = '\n'.join(lines[1:]).strip()

parts = re.split(r'([ԱԲԳԴ])\)\s*', content)
print('Parts len:', len(parts))
print('Prompt:', parts[0].strip())
for i in range(1, len(parts), 2):
    print(f'Option {parts[i]}: {parts[i+1].strip()}')
