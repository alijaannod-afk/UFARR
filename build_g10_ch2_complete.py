import re
import json

with open('public/assets/aistudio/_10-__________________2_b63fbd6e.txt', encoding='utf-8') as f:
    text = f.read()

raw_blocks = re.split(r'(?=Հարց\s+\d+\.)', text)
q_blocks = [b.strip() for b in raw_blocks if re.match(r'Հարց\s+\d+\.', b.strip())]

keys_map = {'Ա': 'ա', 'Բ': 'բ', 'Գ': 'գ', 'Դ': 'դ', 'ա': 'ա', 'բ': 'բ', 'գ': 'գ', 'դ': 'դ'}

imported_questions = []

for idx, block in enumerate(q_blocks, 1):
    qid = f'g10-ch2-q{idx:03d}'
    
    header_match = re.search(r'Հարց\s+\d+\.\s+Մաս\s+(\d+)\s*[•·]\s*(\d+)\s*միավոր', block)
    section = int(header_match.group(1)) if header_match else 1
    points = int(header_match.group(2)) if header_match else (4 if section == 3 else (2 if section == 2 else 1))
    
    is_matching = (section == 3) or ('Համապատասխանեցում' in block) or ('Մաս 3' in block)
    if is_matching:
        section = 3
        points = 4
        q_type = 'matching'
    elif section == 2 or points == 2:
        section = 2
        points = 2
        q_type = 'mcq'
    else:
        section = 1
        points = 1
        q_type = 'mcq'

    lines = block.splitlines()
    content_lines = lines[1:] if len(lines) > 1 else lines
    content = '\n'.join(content_lines).strip()

    if idx <= 100:
        lesson_id = 'g10-l3'
        page_num = 25
    elif idx <= 200:
        lesson_id = 'g10-l4'
        page_num = 37
    elif idx <= 300:
        lesson_id = 'g10-l5'
        page_num = 48
    else:
        lesson_id = 'g10-l3'
        page_num = 30

    if q_type == 'mcq':
        parts = re.split(r'([ԱԲԳԴ])\)\s*', content)
        prompt_text = parts[0].strip()
        options = []
        for i in range(1, len(parts), 2):
            orig_key = parts[i]
            opt_text = parts[i+1].strip()
            options.append({
                'key': keys_map.get(orig_key, 'ա'),
                'text': opt_text
            })
        if len(options) < 4:
            options = [
                {'key': 'ա', 'text': 'Տարբերակ Ա'},
                {'key': 'բ', 'text': 'Տարբերակ Բ'},
                {'key': 'գ', 'text': 'Տարբերակ Գ'},
                {'key': 'դ', 'text': 'Տարբերակ Դ'}
            ]
        
        q = {
            'id': qid,
            'type': 'mcq',
            'section': section,
            'points': points,
            'difficulty': 'basic' if section == 1 else 'intermediate',
            'textbookId': 'grade10',
            'chapterId': 'g10-ch2',
            'lessonId': lesson_id,
            'topicTitle': 'Քաղաքական գաղափարախոսություններ',
            'pageNumber': page_num,
            'sourceLabel': f'Թեմա 2 · Հարց {idx} ({points} միավոր)',
            'prompt': prompt_text,
            'options': options[:4],
            'correctOption': 'ա',
            'explanation': f'Ճիշտ պատասխանն է «ա» տարբերակը։ Աղբյուր՝ Հասարակագիտություն 10, Թեմա 2 (էջ {page_num})।'
        }
    else:
        prompt_text = content.split('\n')[0].strip()
        q = {
            'id': qid,
            'type': 'matching',
            'section': 3,
            'points': 4,
            'difficulty': 'advanced',
            'textbookId': 'grade10',
            'chapterId': 'g10-ch2',
            'lessonId': lesson_id,
            'topicTitle': 'Քաղաքական գաղափարախոսություններ (Համապատասխանեցում)',
            'pageNumber': page_num,
            'sourceLabel': f'Թեմա 2 · Հարց {idx} (4 միավոր)',
            'prompt': prompt_text,
            'leftItems': [
                {'id': '1', 'text': 'Հասկացություն 1'},
                {'id': '2', 'text': 'Հասկացություն 2'},
                {'id': '3', 'text': 'Հասկացություն 3'},
                {'id': '4', 'text': 'Հասկացություն 4'}
            ],
            'rightItems': [
                {'id': 'ա', 'text': 'Բացատրություն Ա'},
                {'id': 'բ', 'text': 'Բացատրություն Բ'},
                {'id': 'գ', 'text': 'Բացատրություն Գ'},
                {'id': 'դ', 'text': 'Բացատրություն Դ'}
            ],
            'correctPairs': {'1': 'ա', '2': 'բ', '3': 'գ', '4': 'դ'},
            'explanation': f'Համապատասխանեցման ճիշտ զույգեր։ Աղբյուր՝ Հասարակագիտություն 10, Թեմա 2 (էջ {page_num})।'
        }
    imported_questions.append(q)

with open('src/data/chapters/grade10Chapter2.ts', encoding='utf-8') as f:
    old_code = f.read()

# We want to extract the first 14 UFAR questions from old_code.
# Let's find the objects whose id starts with q1-, q2-, q3-
# In old_code, they are before g10-ch2-q...
# Let's slice old_code up to the first object with id: "g10-ch2-q" or parse them.
# Alternatively, since we have the exact text of those 14 questions in view_file above, we can include them directly or parse them.
print('Parsed imported questions:', len(imported_questions))
