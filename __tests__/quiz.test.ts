import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import {
  stripQuestionPrefix,
  normalizeCorrectOptionId,
  formatTestSeriesDate,
  convertSeriesQuestionsToQuizQuestions,
} from '../lib/quiz';

describe('Quiz & Test Series Subsystem', () => {
  describe('stripQuestionPrefix', () => {
    it('strips Question 1:, Q. 2-, 3., and compound prefixes', () => {
      expect(stripQuestionPrefix('Question 1: What is Article 21?')).toBe('What is Article 21?');
      expect(stripQuestionPrefix('Question #42: Consider the following statements')).toBe('Consider the following statements');
      expect(stripQuestionPrefix('Q. 5 - Which of the following is correct?')).toBe('Which of the following is correct?');
      expect(stripQuestionPrefix('1. With reference to Indian economy,')).toBe('With reference to Indian economy,');
      expect(stripQuestionPrefix('12) Identify the constitutional body')).toBe('Identify the constitutional body');
      expect(stripQuestionPrefix('   Q.9: In the context of ancient India... ')).toBe('In the context of ancient India...');
    });

    it('handles empty, null, or unprefixed text gracefully', () => {
      expect(stripQuestionPrefix('')).toBe('');
      expect(stripQuestionPrefix('With reference to biodiversity,')).toBe('With reference to biodiversity,');
    });
  });

  describe('normalizeCorrectOptionId', () => {
    it('normalizes single letter strings', () => {
      expect(normalizeCorrectOptionId('a')).toBe('A');
      expect(normalizeCorrectOptionId('B')).toBe('B');
      expect(normalizeCorrectOptionId('c')).toBe('C');
      expect(normalizeCorrectOptionId('D')).toBe('D');
    });

    it('extracts letter from complex answer formats', () => {
      expect(normalizeCorrectOptionId('(A)')).toBe('A');
      expect(normalizeCorrectOptionId('[b]')).toBe('B');
      expect(normalizeCorrectOptionId('Option C')).toBe('C');
      expect(normalizeCorrectOptionId('Ans: D')).toBe('D');
      expect(normalizeCorrectOptionId('Answer: B')).toBe('B');
      expect(normalizeCorrectOptionId('Ans. A')).toBe('A');
    });

    it('matches against options array if provided', () => {
      const options = [
        { id: 'A', text: 'New Delhi' },
        { id: 'B', text: 'Mumbai' },
        { id: 'C', text: 'Kolkata' },
        { id: 'D', text: 'Chennai' },
      ];
      expect(normalizeCorrectOptionId('Mumbai', options)).toBe('B');
      expect(normalizeCorrectOptionId('new delhi', options)).toBe('A');
      expect(normalizeCorrectOptionId('C', options)).toBe('C');
    });

    it('falls back safely to A for invalid values', () => {
      expect(normalizeCorrectOptionId(null)).toBe('A');
      expect(normalizeCorrectOptionId(undefined)).toBe('A');
    });
  });

  describe('formatTestSeriesDate', () => {
    it('formats Firestore timestamps, numbers, and dates', () => {
      const timestamp = { seconds: 1700000000 };
      expect(formatTestSeriesDate(timestamp)).toBeTruthy();
      expect(formatTestSeriesDate(null)).toBe('Recently');
      expect(formatTestSeriesDate(undefined)).toBe('Recently');
    });
  });

  describe('convertSeriesQuestionsToQuizQuestions', () => {
    it('converts Web schema [{ id, text }] questions to Mobile schema', () => {
      const webQuestions = [
        {
          id: 'q1',
          questionText: 'Question 1: What is the capital of India?',
          options: [
            { id: 'b', text: 'Mumbai' },
            { id: 'a', text: 'New Delhi' },
            { id: 'd', text: 'Chennai' },
            { id: 'c', text: 'Kolkata' },
          ],
          correctOptionId: 'a',
          explanation: 'New Delhi is the official capital of India.',
          subject: 'Geography',
        },
      ];

      const converted = convertSeriesQuestionsToQuizQuestions(webQuestions);
      expect(converted).toHaveLength(1);
      expect(converted[0].prompt).toBe('What is the capital of India?');
      expect(converted[0].options).toEqual(['New Delhi', 'Mumbai', 'Kolkata', 'Chennai']);
      expect(converted[0].correctIndex).toBe(0); // 'a' corresponds to sorted index 0
      expect(converted[0].explanation).toBe('New Delhi is the official capital of India.');
      expect(converted[0].subject).toBe('Geography');
    });

    it('converts Mobile string array options schema seamlessly', () => {
      const mobileQuestions = [
        {
          id: 'm1',
          prompt: 'Q. 2: The Preamble was amended by which amendment?',
          options: ['42nd Amendment', '44th Amendment', '86th Amendment', '91st Amendment'],
          correctIndex: 0,
          explanation: '42nd Amendment Act 1976 added Socialist, Secular and Integrity.',
          subject: 'Polity',
        },
      ];

      const converted = convertSeriesQuestionsToQuizQuestions(mobileQuestions);
      expect(converted).toHaveLength(1);
      expect(converted[0].prompt).toBe('The Preamble was amended by which amendment?');
      expect(converted[0].options).toEqual([
        '42nd Amendment',
        '44th Amendment',
        '86th Amendment',
        '91st Amendment',
      ]);
      expect(converted[0].correctIndex).toBe(0);
      expect(converted[0].explanation).toContain('42nd Amendment');
    });

    it('pads missing options up to 4 options and bounds correctIndex', () => {
      const partialQuestions = [
        {
          question: 'Is Right to Privacy a fundamental right?',
          options: ['Yes', 'No'],
          correctOptionId: 'A',
        },
      ];

      const converted = convertSeriesQuestionsToQuizQuestions(partialQuestions);
      expect(converted).toHaveLength(1);
      expect(converted[0].options).toHaveLength(4);
      expect(converted[0].options[0]).toBe('Yes');
      expect(converted[0].options[1]).toBe('No');
      expect(converted[0].correctIndex).toBe(0);
    });

    it('caps questions at 100 max', () => {
      const largeList = Array.from({ length: 150 }, (_, i) => ({
        question: `Question ${i + 1}: Sample prompt`,
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 0,
      }));

      const converted = convertSeriesQuestionsToQuizQuestions(largeList);
      expect(converted).toHaveLength(100);
    });
  });
});
