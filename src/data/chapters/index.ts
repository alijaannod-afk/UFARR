import type { ExamQuestion } from '../../types/curriculum.ts';
import { GRADE9_CH1_QUESTIONS } from './grade9Chapter1.ts';
import { GRADE9_CH2_QUESTIONS } from './grade9Chapter2.ts';
import { GRADE9_CH3_QUESTIONS } from './grade9Chapter3.ts';
import { GRADE9_CH4_QUESTIONS } from './grade9Chapter4.ts';
import { GRADE9_CH5_QUESTIONS } from './grade9Chapter5.ts';
import { GRADE9_CH6_QUESTIONS } from './grade9Chapter6.ts';
import { GRADE10_CH1_QUESTIONS } from './grade10Chapter1.ts';
import { GRADE10_CH2_QUESTIONS } from './grade10Chapter2.ts';
import { GRADE11_CH1_QUESTIONS } from './grade11Chapter1.ts';
import { GRADE11_CH3_QUESTIONS } from './grade11Chapter3.ts';
import { GRADE11_CH4_QUESTIONS } from './grade11Chapter4.ts';
import { GRADE11_CH5_QUESTIONS } from './grade11Chapter5.ts';
import { GRADE11_CH6_QUESTIONS } from './grade11Chapter6.ts';

export {
  GRADE9_CH1_QUESTIONS,
  GRADE9_CH2_QUESTIONS,
  GRADE9_CH3_QUESTIONS,
  GRADE9_CH4_QUESTIONS,
  GRADE9_CH5_QUESTIONS,
  GRADE9_CH6_QUESTIONS,
  GRADE10_CH1_QUESTIONS,
  GRADE10_CH2_QUESTIONS,
  GRADE11_CH1_QUESTIONS,
  GRADE11_CH3_QUESTIONS,
  GRADE11_CH4_QUESTIONS,
  GRADE11_CH5_QUESTIONS,
  GRADE11_CH6_QUESTIONS,
};

/**
 * Modular chapter-by-chapter question banks for all 13 active UFAR exam chapters.
 * (Excludes Grade 10 Themes 3–4 and Grade 11 Theme 2 per official UFAR scope.)
 */
export const CHAPTER_QUESTION_BANKS: Record<string, ExamQuestion[]> = {
  'g9-ch1': GRADE9_CH1_QUESTIONS,
  'g9-ch2': GRADE9_CH2_QUESTIONS,
  'g9-ch3': GRADE9_CH3_QUESTIONS,
  'g9-ch4': GRADE9_CH4_QUESTIONS,
  'g9-ch5': GRADE9_CH5_QUESTIONS,
  'g9-ch6': GRADE9_CH6_QUESTIONS,
  'g10-ch1': GRADE10_CH1_QUESTIONS,
  'g10-ch2': GRADE10_CH2_QUESTIONS,
  'g11-ch1': GRADE11_CH1_QUESTIONS,
  'g11-ch3': GRADE11_CH3_QUESTIONS,
  'g11-ch4': GRADE11_CH4_QUESTIONS,
  'g11-ch5': GRADE11_CH5_QUESTIONS,
  'g11-ch6': GRADE11_CH6_QUESTIONS,
};
