import { describe, expect, it } from 'vitest';
import {
  buildEnhancedFilename,
  generateFilename,
  generateUniqueFilenames,
  normalizeExtension,
  sanitizeTitleStem,
} from './filenames';

describe('smart filename generator', () => {
  it('generates meaningful numbered filenames from post captions', () => {
    expect(generateFilename('Top 10 Habits To Do When You Wake Up', 1, 'jpg')).toBe(
      'Top_10_Habits_To_Do_When_You_Wake_Up_01.jpg',
    );
    expect(generateFilename('Top 10 Habits To Do When You Wake Up', 5, 'image/png')).toBe(
      'Top_10_Habits_To_Do_When_You_Wake_Up_05.png',
    );
  });

  it('removes invalid filename characters and handles empty captions', () => {
    expect(sanitizeTitleStem('Study: Math / Physics? *2026*')).toBe('Study_Math_Physics_2026');
    expect(sanitizeTitleStem('   ', 'Instagram_ABC12')).toBe('Instagram_ABC12');
  });

  it('generates collision-free unique filenames for carousel batches', () => {
    const names = generateUniqueFilenames(
      'Morning Habits',
      ['jpg', 'jpg', 'jpg'],
      ['Morning_Habits_01.jpg'],
    );
    expect(names).toHaveLength(3);
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(3);
    expect(names[0]).not.toBe('Morning_Habits_01.jpg');
    expect(names[1]).toBe('Morning_Habits_02.jpg');
    expect(names[2]).toBe('Morning_Habits_03.jpg');
  });

  it('normalizes mime types and builds enhanced filenames without overwriting originals', () => {
    expect(normalizeExtension('image/jpeg')).toBe('jpg');
    expect(normalizeExtension('image/webp')).toBe('webp');
    expect(normalizeExtension('.PNG')).toBe('png');
    expect(buildEnhancedFilename('Top_10_Habits_01.jpg', '4K', 'image/png')).toBe(
      'Top_10_Habits_01_enhanced_4k.png',
    );
  });
});
