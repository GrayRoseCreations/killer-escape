import { describe, expect, it } from 'vitest';
import packageInfo from '../package.json';

describe('project setup', () => {
  it('runs tests against version 5.7.0', () => {
    expect(packageInfo.version).toBe('5.7.0');
  });
});
