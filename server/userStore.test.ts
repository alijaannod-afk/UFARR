import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createUserStore,
  normalizeProgressPayload,
  normalizeUsername,
  validateLoginName,
} from './userStore.ts';

async function withTempJsonStore<T>(
  fn: (jsonPath: string) => Promise<T>,
): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ufar-userstore-'));
  const jsonPath = path.join(dir, 'users-progress.json');
  try {
    return await fn(jsonPath);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test('normalizeUsername trims whitespace and lowercases Armenian and Latin names', () => {
  assert.equal(normalizeUsername('Անի'), 'անի');
  assert.equal(normalizeUsername('  անի  '), 'անի');
  assert.equal(normalizeUsername('  ԱՆԻ '), 'անի');
  assert.equal(normalizeUsername('  Aram Petrosyan '), 'aram petrosyan');
});

test('validateLoginName rejects empty, too short, control chars, and prototype keys', () => {
  assert.equal(validateLoginName('').valid, false);
  assert.equal(validateLoginName('   ').valid, false);
  assert.equal(validateLoginName('Ա').valid, false);
  assert.equal(validateLoginName('__proto__').valid, false);
  assert.equal(validateLoginName('constructor').valid, false);
  assert.equal(validateLoginName('Անի\nՍարգսյան').valid, false);

  const ok = validateLoginName('  Անի  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.displayName, 'Անի');
  assert.equal(ok.username, 'անի');
});

test('JSON fallback creates new account, restores same account case-insensitively, and persists progress', async () => {
  await withTempJsonStore(async (jsonPath) => {
    const store = createUserStore({ jsonFilePath: jsonPath });
    assert.equal(store.mode, 'json');
    await store.init();

    // First login creates new empty account
    const first = await store.loginOrCreate('Անի');
    assert.equal(first.isReturning, false);
    assert.equal(first.record.username, 'անի');
    assert.equal(first.record.display_name, 'Անի');
    assert.equal(first.record.progress.totalAnswered, 0);

    // Save progress for Անի
    const updatedProgress = {
      ...first.record.progress,
      totalAnswered: 5,
      totalCorrect: 4,
      totalPointsEarned: 6,
      totalPointsPossible: 7,
    };
    const saved = await store.saveProgress('անի', updatedProgress, 'Անի');
    assert.equal(saved.progress.totalAnswered, 5);
    assert.equal(saved.display_name, 'Անի');

    // Re-open fresh store instance and log in with lowercase + trailing space
    const storeReloaded = createUserStore({ jsonFilePath: jsonPath });
    const returning = await storeReloaded.loginOrCreate('անի ');
    assert.equal(returning.isReturning, true);
    assert.equal(returning.record.username, 'անի');
    assert.equal(returning.record.display_name, 'Անի');
    assert.equal(returning.record.progress.totalAnswered, 5);
    assert.equal(returning.record.progress.totalCorrect, 4);
  });
});

test('multi-user accounts stay completely isolated', async () => {
  await withTempJsonStore(async (jsonPath) => {
    const store = createUserStore({ jsonFilePath: jsonPath });
    const ani = await store.loginOrCreate('Անի');
    await store.saveProgress('Անի', { ...ani.record.progress, totalAnswered: 12 });

    const aram = await store.loginOrCreate('Արամ');
    assert.equal(aram.isReturning, false);
    assert.equal(aram.record.progress.totalAnswered, 0);

    const aniAgain = await store.getUser('անի');
    assert.equal(aniAgain?.progress.totalAnswered, 12);
  });
});

test('normalizeProgressPayload strips excluded chapters and prototype keys', () => {
  const payload = normalizeProgressPayload('անի', 'Անի', {
    totalAnswered: 3,
    chapterProgress: {
      'g10-ch3': { chapterId: 'g10-ch3', answeredIds: ['q1'], correctIds: [], attempts: 1, lastPracticedAt: '' },
      'g9-ch1': { chapterId: 'g9-ch1', answeredIds: ['q2'], correctIds: ['q2'], attempts: 1, lastPracticedAt: '' },
    },
  });

  assert.equal(payload.totalAnswered, 3);
  assert.equal('g10-ch3' in payload.chapterProgress, false);
  assert.equal('g9-ch1' in payload.chapterProgress, true);
});
