import { describe, it, expect } from '@jest/globals';
import { parseRawPrelimsMCQs } from '../components/InteractiveMCQCard';

describe('InteractiveMCQCard - parseRawPrelimsMCQs', () => {
  it('should parse structured JSON array format', () => {
    const raw = [
      {
        question: 'Under Article 280, what is the role of the Finance Commission?',
        options: [
          { letter: 'A', text: 'Five Year Plans' },
          { letter: 'B', text: 'Tax Devolution' },
          { letter: 'C', text: 'Auditing' },
          { letter: 'D', text: 'Stock Exchange' },
        ],
        answer: 'B',
        explanation: 'Article 280 mandates Finance Commission for tax devolution.',
      },
    ];

    const result = parseRawPrelimsMCQs(raw);
    expect(result).toHaveLength(1);
    expect(result[0].questionText).toContain('Article 280');
    expect(result[0].options).toHaveLength(4);
    expect(result[0].options[1].letter).toBe('B');
    expect(result[0].options[1].text).toBe('Tax Devolution');
    expect(result[0].answerText).toBe('B');
  });

  it('should parse object wrapper with questions array', () => {
    const raw = {
      questions: [
        {
          title: 'Which fund is established under Section 48(1)(a) of DM Act 2005?',
          options: {
            a: 'NDRF',
            b: 'PM CARES',
            c: 'SDRF',
            d: 'SDMF',
          },
          correct_answer: 'c',
          explanation: 'SDRF is established under Section 48(1)(a).',
        },
      ],
    };

    const result = parseRawPrelimsMCQs(raw);
    expect(result).toHaveLength(1);
    expect(result[0].options[2].letter).toBe('C');
    expect(result[0].options[2].text).toBe('SDRF');
    expect(result[0].answerText).toBe('c');
  });

  it('should parse statement-based UPSC Prelims questions without splitting on internal statements', () => {
    const raw = `**Q1. With reference to the Finance Commission, consider the following statements:**
1. It is a statutory body constituted under the Finance Act.
2. Recommendations are advisory in nature.
3. Consists of a Chairman and 4 members appointed by the President.

Which of the statements given above are correct?
(a) 1 and 2 only
(b) 2 and 3 only
(c) 1 and 3 only
(d) 1, 2 and 3

**Answer:** (b) 2 and 3 only
**Explanation:** The Finance Commission is a constitutional body (Article 280).`;

    const result = parseRawPrelimsMCQs(raw);
    expect(result).toHaveLength(1);
    expect(result[0].questionText).toContain('1. It is a statutory body');
    expect(result[0].questionText).toContain('2. Recommendations are advisory');
    expect(result[0].options).toHaveLength(4);
    expect(result[0].options[0].letter).toBe('A');
    expect(result[0].options[1].letter).toBe('B');
    expect(result[0].options[2].letter).toBe('C');
    expect(result[0].options[3].letter).toBe('D');
    expect(result[0].answerText).toContain('(b) 2 and 3 only');
    expect(result[0].explanationText).toContain('constitutional body');
  });

  it('should parse multiple questions from a single raw text block', () => {
    const raw = `1. Which Article deals with the Annual Financial Statement?
(a) Article 110
(b) Article 112
(c) Article 123
(d) Article 280
Answer: (b) Article 112
Explanation: Article 112 is the Union Budget.

2. State Disaster Response Fund allocation for General states:
(a) 50:50
(b) 75:25
(c) 90:10
(d) 60:40
Answer: (b) 75:25
Explanation: Centre contributes 75%.`;

    const result = parseRawPrelimsMCQs(raw);
    expect(result).toHaveLength(2);
    expect(result[0].questionText).toContain('Annual Financial Statement');
    expect(result[0].options).toHaveLength(4);
    expect(result[1].questionText).toContain('State Disaster Response Fund');
    expect(result[1].options).toHaveLength(4);
  });
});
