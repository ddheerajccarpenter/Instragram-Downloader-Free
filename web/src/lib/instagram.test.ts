import { describe, expect, it } from 'vitest';
import { parseInstagramUrl } from './instagram';

describe('parseInstagramUrl', () => {
  it('parses valid post, reel, and tv URLs', () => {
    expect(parseInstagramUrl('https://www.instagram.com/p/C12345abcDE/')).toEqual({
      valid: true,
      shortcode: 'C12345abcDE',
      kind: 'post',
      normalizedUrl: 'https://www.instagram.com/p/C12345abcDE/',
    });
    expect(parseInstagramUrl('https://instagram.com/reel/AbCdEf12345/?igsh=xyz')).toEqual({
      valid: true,
      shortcode: 'AbCdEf12345',
      kind: 'reel',
      normalizedUrl: 'https://www.instagram.com/reel/AbCdEf12345/',
    });
    expect(parseInstagramUrl('https://www.instagram.com/tv/ZzYyXx98765/')).toMatchObject({
      valid: true,
      kind: 'tv',
    });
  });

  it('rejects non-Instagram and invalid URLs', () => {
    expect(parseInstagramUrl('https://example.com/p/C12345abcDE/').valid).toBe(false);
    expect(parseInstagramUrl('https://www.instagram.com/username/').valid).toBe(false);
    expect(parseInstagramUrl('not a url').valid).toBe(false);
    expect(parseInstagramUrl('').valid).toBe(false);
  });
});
