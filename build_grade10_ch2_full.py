import re
import ast

with open('src/data/chapters/grade10Chapter2.ts', encoding='utf-8') as f:
    old_code = f.read()

# Find the start of GRADE10_CH2_QUESTIONS array
start_idx = old_code.find('export const GRADE10_CH2_QUESTIONS')
print('Start idx:', start_idx)
# Let's read the whole file or extract objects using ast
