import { describe, it, expect } from '@jest/globals';
import App from '../App';

describe('App', () => {
  it('defines App component properly', () => {
    expect(App).toBeDefined();
    expect(typeof App).toBe('function');
  });
});
