import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Feather from 'react-native-vector-icons/Feather';

export interface MCQOption {
  letter: string;
  text: string;
}

export interface InteractiveMCQCardProps {
  idx: number;
  questionText: string;
  options: MCQOption[];
  answerText: string;
  explanationText: string;
}

function renderInlineMarkdown(
  text: string,
  baseStyle?: any,
  keyPrefix: string = 'mcq-md'
): React.ReactNode[] {
  if (!text) {return [];}

  const tokenRegex = /(\*\*[^\n*]+\*\*|\*[^\n*]+\*|_[^\n_]+_)/g;
  const parts = text.split(tokenRegex);

  return parts.filter(Boolean).map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;

    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      const boldContent = part.slice(2, -2);
      return (
        <Text key={key} style={[baseStyle, { fontWeight: '700' }]}>
          {boldContent}
        </Text>
      );
    }

    if (
      (part.startsWith('*') && part.endsWith('*') && part.length >= 2) ||
      (part.startsWith('_') && part.endsWith('_') && part.length >= 2)
    ) {
      const italicContent = part.slice(1, -1);
      return (
        <Text key={key} style={[baseStyle, { fontStyle: 'italic' }]}>
          {italicContent}
        </Text>
      );
    }

    // Strip any stray/unmatched asterisks
    const sanitizedPart = part
      .replace(/\*\*/g, '')
      .replace(/(^|\s)\*(?!\S)/g, '$1');

    return (
      <Text key={key} style={baseStyle}>
        {sanitizedPart}
      </Text>
    );
  });
}

export function parseRawPrelimsMCQs(rawInput: any): InteractiveMCQCardProps[] {
  if (!rawInput) {return [];}

  let dataObj = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        dataObj = JSON.parse(trimmed);
      } catch {
        // Not valid JSON, continue with text parsing
      }
    }
  }

  // Case 1: Structured array of MCQ objects
  if (Array.isArray(dataObj)) {
    return dataObj.map((item, index) => {
      if (typeof item === 'string') {
        return parseSingleMCQString(item, index);
      }
      const qText = item.question || item.title || item.q || item.questionText || `Question ${index + 1}`;
      let opts: MCQOption[] = [];

      if (item.options && typeof item.options === 'object') {
        if (Array.isArray(item.options)) {
          opts = item.options.map((opt: any, oi: number) => {
            if (typeof opt === 'string') {
              const letterMatch = opt.match(/^[\(\[]?([A-D])[\)\]\.]?\s*(.*)$/i);
              return {
                letter: letterMatch ? letterMatch[1].toUpperCase() : String.fromCharCode(65 + oi),
                text: letterMatch ? letterMatch[2].trim() : opt.trim(),
              };
            }
            return {
              letter: (opt.letter || String.fromCharCode(65 + oi)).toUpperCase(),
              text: (opt.text || String(opt)).trim(),
            };
          });
        } else {
          opts = Object.entries(item.options).map(([key, val], oi) => {
            const letterMatch = key.match(/([A-D])/i);
            return {
              letter: letterMatch ? letterMatch[1].toUpperCase() : String.fromCharCode(65 + oi),
              text: String(val).trim(),
            };
          });
        }
        // Always sort canonical sequence: A, B, C, D
        opts.sort((a, b) => a.letter.localeCompare(b.letter));
      }

      return {
        idx: index,
        questionText: qText,
        options: opts,
        answerText: String(item.answer || item.correct_answer || item.key || ''),
        explanationText: String(item.explanation || item.exp || ''),
      };
    });
  }

  // Case 1b: Object with questions array wrapper
  if (typeof dataObj === 'object' && dataObj.questions && Array.isArray(dataObj.questions)) {
    return parseRawPrelimsMCQs(dataObj.questions);
  }

  // Case 2: Smart line accumulator text parser
  const text = typeof rawInput === 'string' ? rawInput : JSON.stringify(rawInput);
  const lines = text.replace(/\r\n/g, '\n').split('\n');

  const blocks: string[] = [];
  let currentBlockLines: string[] = [];
  let inOptionsOrAns = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isExplicitQStart = /^\s*(?:Q(?:uestion)?[\s.]?\d+[.:)]|Question\s+\d+[:.]|\*\*Q\d+)/i.test(line);
    const isAnswerOrExp = /^\s*\*{0,2}(?:Answer|Correct|Key|Explanation)\*{0,2}\s*[:\-]/i.test(line);
    const isNumberStart = /^\s*\d{1,2}[.:)]\s+/.test(line);

    if ((isExplicitQStart || (inOptionsOrAns && isNumberStart)) && currentBlockLines.length > 0) {
      blocks.push(currentBlockLines.join('\n').trim());
      currentBlockLines = [line];
      inOptionsOrAns = false;
    } else {
      currentBlockLines.push(line);
      if (isAnswerOrExp || /(?:\([a-dA-D]\)|[a-dA-D][\).]\s|^\s*[a-dA-D]\.\s)/i.test(line)) {
        inOptionsOrAns = true;
      }
    }
  }
  if (currentBlockLines.length > 0) {
    blocks.push(currentBlockLines.join('\n').trim());
  }

  const validBlocks = blocks.filter(b => b.length > 10);
  if (validBlocks.length > 0) {
    return validBlocks.map((block, i) => parseSingleMCQString(block, i));
  }

  return [parseSingleMCQString(text, 0)];
}

function parseSingleMCQString(raw: string, idx: number): InteractiveMCQCardProps {
  let beforeAns = raw;
  let ansPart = '';
  let expPart = '';

  const ansMatch = raw.match(/(?:^|\n)\s*(\*{0,2}(?:Answer|Correct(?:\s+(?:Answer|Option))?|Key)\*{0,2}[\s\S]*)$/i);
  if (ansMatch) {
    const fullAnsSection = ansMatch[1];
    beforeAns = raw.slice(0, ansMatch.index);

    const expMatch = fullAnsSection.match(/(?:^|\n)\s*(\*{0,2}Explanation\*{0,2}[\s\S]*)$/i);
    if (expMatch) {
      ansPart = fullAnsSection
        .slice(0, expMatch.index)
        .replace(/^\s*\*{0,2}(?:Answer|Correct(?:\s+(?:Answer|Option))?|Key)\*{0,2}\s*[:\-]?\s*\*{0,2}\s*[:\-]?\s*/i, '')
        .trim();
      expPart = expMatch[1]
        .replace(/^\s*\*{0,2}Explanation\*{0,2}\s*[:\-]?\s*\*{0,2}\s*[:\-]?\s*/i, '')
        .trim();
    } else {
      ansPart = fullAnsSection
        .replace(/^\s*\*{0,2}(?:Answer|Correct(?:\s+(?:Answer|Option))?|Key)\*{0,2}\s*[:\-]?\s*\*{0,2}\s*[:\-]?\s*/i, '')
        .trim();
    }
  }

  const optionSplitter = /(?=(?:\([a-dA-D]\)|[a-dA-D][\).]\s|^\s*[a-dA-D]\.\s))/gm;
  const optionParts = beforeAns.split(optionSplitter).map(s => s.trim()).filter(Boolean);

  let questionText = `Question ${idx + 1}`;
  const options: MCQOption[] = [];

  if (optionParts.length > 0) {
    questionText = optionParts[0]
      .replace(/^(?:\*{0,2}Q(?:uestion)?[\s.]?\d+[.:)]\*{0,2}|\d{1,2}[.):]\s*)/i, '')
      .replace(/^\*+\s*/, '')
      .replace(/^[:\-]\s*/, '')
      .trim();

    optionParts.slice(1).forEach((optStr) => {
      const cleanOptStr = optStr.trim();
      if (!cleanOptStr) {return;}
      const match = cleanOptStr.match(/^(?:\*\*|\*|`)*[\(\[]?([a-dA-D])[\)\]\.\s:]+(?:\*\*|\*|`)*(.*)$/i);
      if (match) {
        const textContent = match[2].trim().replace(/^[\:\-]/, '').replace(/[\*\_]/g, '').trim();
        if (textContent) {
          options.push({
            letter: match[1].toUpperCase(),
            text: textContent,
          });
        }
      }
    });
    options.sort((a, b) => a.letter.localeCompare(b.letter));
  }

  return {
    idx,
    questionText: questionText || `Question ${idx + 1}`,
    options,
    answerText: ansPart,
    explanationText: expPart,
  };
}

export default function InteractiveMCQCard({
  idx,
  questionText,
  options,
  answerText,
  explanationText,
}: InteractiveMCQCardProps) {
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [showAnswer, setShowAnswer] = useState<boolean>(false);

  // Guarantee options are ALWAYS ordered strictly: A, B, C, D
  const sortedOptions = React.useMemo(() => {
    if (!options || !Array.isArray(options)) {return [];}
    return [...options].sort((a, b) => (a.letter || '').localeCompare(b.letter || ''));
  }, [options]);

  const correctLetterMatch = answerText.match(/\b([A-D])\b/i) || answerText.match(/[\(\[]?([A-D])[\)\]\.]/i);
  const correctLetter = correctLetterMatch ? correctLetterMatch[1].toUpperCase() : null;

  const handleSelectOption = (letter: string) => {
    setSelectedOption(letter.toUpperCase());
    setShowAnswer(true);
  };

  return (
    <View style={s.card}>
      {/* Question Header */}
      <View style={s.header}>
        <View style={s.badge}>
          <Text style={s.badgeText}>Q{idx + 1}</Text>
        </View>
        <Text style={s.questionText}>
          {renderInlineMarkdown(questionText, s.questionText, `q-${idx}`)}
        </Text>
      </View>

      {/* Options */}
      {sortedOptions.length > 0 && (
        <View style={s.optionsList}>
          {sortedOptions.map((opt) => {
            const isSelected = (selectedOption || '').toUpperCase() === (opt.letter || '').toUpperCase();
            const isCorrect = correctLetter && (opt.letter || '').toUpperCase() === correctLetter;

            let btnStyle = s.optionBtnDefault;
            let circleStyle = s.letterCircleDefault;
            let letterTextStyle = s.letterTextDefault;
            let optionTextStyle = s.optionTextDefault;

            if (showAnswer) {
              if (isCorrect) {
                btnStyle = s.optionBtnCorrect;
                circleStyle = s.letterCircleCorrect;
                letterTextStyle = s.letterTextHighlight;
                optionTextStyle = s.optionTextCorrect;
              } else if (isSelected && !isCorrect) {
                btnStyle = s.optionBtnWrong;
                circleStyle = s.letterCircleWrong;
                letterTextStyle = s.letterTextHighlight;
                optionTextStyle = s.optionTextWrong;
              }
            } else if (isSelected) {
              btnStyle = s.optionBtnSelected;
              circleStyle = s.letterCircleSelected;
              letterTextStyle = s.letterTextHighlight;
            }

            return (
              <TouchableOpacity
                key={opt.letter}
                activeOpacity={0.7}
                onPress={() => handleSelectOption(opt.letter)}
                style={[s.optionBtn, btnStyle]}
              >
                <View style={[s.letterCircle, circleStyle]}>
                  <Text style={[s.letterText, letterTextStyle]}>{opt.letter}</Text>
                </View>
                <Text style={[s.optionText, optionTextStyle]}>
                  {renderInlineMarkdown(opt.text, [s.optionText, optionTextStyle], `opt-${opt.letter}`)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Reveal Answer Toggle / Explanation Box */}
      {(answerText || explanationText) && (
        <View style={s.footer}>
          {!showAnswer ? (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setShowAnswer(true)}
              style={s.revealBtn}
            >
              <Feather name="help-circle" size={14} color="#4F46E5" />
              <Text style={s.revealBtnText}>Reveal Correct Answer & Explanation</Text>
            </TouchableOpacity>
          ) : (
            <View style={s.answerExplanationBox}>
              {answerText ? (
                <View style={s.correctAnswerRow}>
                  <View style={s.correctBadge}>
                    <Text style={s.correctBadgeText}>CORRECT ANSWER</Text>
                  </View>
                  <Text style={s.correctAnswerValue}>({correctLetter || answerText})</Text>
                </View>
              ) : null}

              {explanationText ? (
                <View style={s.explanationContainer}>
                  <Text style={s.explanationLabel}>EXPLANATION</Text>
                  <Text style={s.explanationText}>
                    {renderInlineMarkdown(explanationText, s.explanationText, `exp-${idx}`)}
                  </Text>
                </View>
              ) : null}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 16,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 12,
  },
  badge: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    flexShrink: 0,
    marginTop: 2,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  questionText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
    lineHeight: 22,
  },
  optionsList: {
    padding: 16,
    gap: 10,
  },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    gap: 12,
  },
  optionBtnDefault: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  optionBtnSelected: {
    backgroundColor: '#EEF2FF',
    borderColor: '#6366F1',
  },
  optionBtnCorrect: {
    backgroundColor: '#F0FDF4',
    borderColor: '#22C55E',
  },
  optionBtnWrong: {
    backgroundColor: '#FEF2F2',
    borderColor: '#EF4444',
  },
  letterCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 1,
  },
  letterCircleDefault: {
    backgroundColor: '#E2E8F0',
  },
  letterCircleSelected: {
    backgroundColor: '#4F46E5',
  },
  letterCircleCorrect: {
    backgroundColor: '#16A34A',
  },
  letterCircleWrong: {
    backgroundColor: '#DC2626',
  },
  letterText: {
    fontSize: 11,
    fontWeight: '900',
  },
  letterTextDefault: {
    color: '#475569',
  },
  letterTextHighlight: {
    color: '#FFFFFF',
  },
  optionText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  optionTextDefault: {
    color: '#334155',
  },
  optionTextCorrect: {
    color: '#14532D',
    fontWeight: '700',
  },
  optionTextWrong: {
    color: '#7F1D1D',
  },
  footer: {
    padding: 16,
    backgroundColor: '#F8FAFC',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  revealBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    gap: 6,
  },
  revealBtnText: {
    color: '#4338CA',
    fontSize: 13,
    fontWeight: '700',
  },
  answerExplanationBox: {
    gap: 12,
  },
  correctAnswerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    gap: 8,
  },
  correctBadge: {
    backgroundColor: '#16A34A',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  correctBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
  correctAnswerValue: {
    color: '#166534',
    fontSize: 14,
    fontWeight: '800',
  },
  explanationContainer: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 12,
  },
  explanationLabel: {
    fontSize: 10,
    fontWeight: '900',
    color: '#94A3B8',
    letterSpacing: 1,
    marginBottom: 4,
  },
  explanationText: {
    color: '#475569',
    fontSize: 13,
    lineHeight: 20,
    fontStyle: 'italic',
  },
});
