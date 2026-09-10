import React, { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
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

export function parseRawPrelimsMCQs(rawInput: any): InteractiveMCQCardProps[] {
  if (!rawInput) return [];

  // Case 1: Already an array of structured MCQ objects
  if (Array.isArray(rawInput)) {
    return rawInput.map((item, index) => {
      if (typeof item === "string") {
        return parseSingleMCQString(item, index);
      }
      const qText = item.question || item.title || item.questionText || `Question ${index + 1}`;
      let opts: MCQOption[] = [];

      if (item.options && typeof item.options === "object") {
        if (Array.isArray(item.options)) {
          opts = item.options.map((opt: any, oi: number) => {
            if (typeof opt === "string") {
              const letterMatch = opt.match(/^[\(\[]?([A-D])[\)\]\.]?\s*(.*)$/i);
              return {
                letter: letterMatch ? letterMatch[1].toUpperCase() : String.fromCharCode(65 + oi),
                text: letterMatch ? letterMatch[2].trim() : opt.trim()
              };
            }
            return {
              letter: (opt.letter || String.fromCharCode(65 + oi)).toUpperCase(),
              text: (opt.text || String(opt)).trim()
            };
          });
        } else {
          opts = Object.entries(item.options).map(([key, val], oi) => {
            const letterMatch = key.match(/([A-D])/i);
            return {
              letter: letterMatch ? letterMatch[1].toUpperCase() : String.fromCharCode(65 + oi),
              text: String(val).trim()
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
        answerText: item.answer || item.correct_answer || "",
        explanationText: item.explanation || ""
      };
    });
  }

  // Case 2: String payload (e.g. standard format from Gemini / CrewAI)
  if (typeof rawInput === "string") {
    const blocks = rawInput.split(/(?=\*\*Q\d+\.|\bQ\d+\.|\n\n---\n\n)/gi).filter(b => b.trim().length > 10);
    if (blocks.length > 0) {
      return blocks.map((block, i) => parseSingleMCQString(block, i));
    }
    return [parseSingleMCQString(rawInput, 0)];
  }

  return [];
}

function parseSingleMCQString(raw: string, idx: number): InteractiveMCQCardProps {
  const lines = raw.split("\n").map(l => l.trim()).filter(Boolean);
  let questionText = `Question ${idx + 1}`;
  const options: MCQOption[] = [];
  let answerText = "";
  let explanationText = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Detect Question
    if (line.match(/^(\*\*|\#\#)?\s*Q\d+[\.:]\s*/i)) {
      questionText = line.replace(/^(\*\*|\#\#)?\s*Q\d+[\.:]\s*/i, "").replace(/[\*\_]/g, "").trim();
      continue;
    }

    // Detect Options: (A) text, (B) text, A. text
    const optMatch = line.match(/^[\(\[]?([A-D])[\)\]\.]\s+(.*)$/i);
    if (optMatch) {
      options.push({
        letter: optMatch[1].toUpperCase(),
        text: optMatch[2].replace(/[\*\_]/g, "").trim()
      });
      continue;
    }

    // Detect Answer
    const ansMatch = line.match(/^(\*\*|)?(Answer|Correct Option)[\*\_]*\s*:\s*\(?([A-D])\)?/i);
    if (ansMatch) {
      answerText = ansMatch[3].toUpperCase();
      continue;
    }

    // Detect Explanation
    const expMatch = line.match(/^(\*\*|)?Explanation[\*\_]*\s*:\s*(.*)$/i);
    if (expMatch) {
      explanationText = expMatch[2].replace(/[\*\_]/g, "").trim();
      continue;
    }

    if (explanationText) {
      explanationText += " " + line.replace(/[\*\_]/g, "").trim();
    } else if (options.length === 0 && !questionText.includes(line)) {
      questionText += " " + line.replace(/[\*\_]/g, "").trim();
    }
  }

  // Always sort canonical sequence: A, B, C, D
  options.sort((a, b) => a.letter.localeCompare(b.letter));

  return {
    idx,
    questionText,
    options,
    answerText,
    explanationText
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
    if (!options || !Array.isArray(options)) return [];
    return [...options].sort((a, b) => (a.letter || "").localeCompare(b.letter || ""));
  }, [options]);

  const correctLetterMatch = answerText.match(/\b([A-D])\b/i) || answerText.match(/[\(\[]?([A-D])[\)\]\.]/i);
  const correctLetter = correctLetterMatch ? correctLetterMatch[1].toUpperCase() : null;

  const handleSelectOption = (letter: string) => {
    setSelectedOption(letter);
    setShowAnswer(true);
  };

  return (
    <View style={s.card}>
      {/* Question Header */}
      <View style={s.header}>
        <View style={s.badge}>
          <Text style={s.badgeText}>Q{idx + 1}</Text>
        </View>
        <Text style={s.questionText}>{questionText}</Text>
      </View>

      {/* Options */}
      {sortedOptions.length > 0 && (
        <View style={s.optionsList}>
          {sortedOptions.map((opt) => {
            const isSelected = selectedOption === opt.letter;
            const isCorrect = correctLetter && opt.letter === correctLetter;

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
                <Text style={[s.optionText, optionTextStyle]}>{opt.text}</Text>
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
                  <Text style={s.explanationText}>{explanationText}</Text>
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
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 16,
    backgroundColor: "#F8FAFC",
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
    gap: 12,
  },
  badge: {
    backgroundColor: "#4F46E5",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    flexShrink: 0,
    marginTop: 2,
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "900",
  },
  questionText: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
    color: "#1E293B",
    lineHeight: 22,
  },
  optionsList: {
    padding: 16,
    gap: 10,
  },
  optionBtn: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    gap: 12,
  },
  optionBtnDefault: {
    backgroundColor: "#F8FAFC",
    borderColor: "#E2E8F0",
  },
  optionBtnSelected: {
    backgroundColor: "#EEF2FF",
    borderColor: "#6366F1",
  },
  optionBtnCorrect: {
    backgroundColor: "#F0FDF4",
    borderColor: "#22C55E",
  },
  optionBtnWrong: {
    backgroundColor: "#FEF2F2",
    borderColor: "#EF4444",
  },
  letterCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    marginTop: 1,
  },
  letterCircleDefault: {
    backgroundColor: "#E2E8F0",
  },
  letterCircleSelected: {
    backgroundColor: "#4F46E5",
  },
  letterCircleCorrect: {
    backgroundColor: "#16A34A",
  },
  letterCircleWrong: {
    backgroundColor: "#DC2626",
  },
  letterText: {
    fontSize: 11,
    fontWeight: "900",
  },
  letterTextDefault: {
    color: "#475569",
  },
  letterTextHighlight: {
    color: "#FFFFFF",
  },
  optionText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
  },
  optionTextDefault: {
    color: "#334155",
  },
  optionTextCorrect: {
    color: "#14532D",
    fontWeight: "700",
  },
  optionTextWrong: {
    color: "#7F1D1D",
  },
  footer: {
    padding: 16,
    backgroundColor: "#F8FAFC",
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  revealBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEF2FF",
    borderWidth: 1,
    borderColor: "#C7D2FE",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    gap: 6,
  },
  revealBtnText: {
    color: "#4338CA",
    fontSize: 13,
    fontWeight: "700",
  },
  answerExplanationBox: {
    gap: 12,
  },
  correctAnswerRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    gap: 8,
  },
  correctBadge: {
    backgroundColor: "#16A34A",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  correctBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "900",
  },
  correctAnswerValue: {
    color: "#166534",
    fontSize: 14,
    fontWeight: "800",
  },
  explanationContainer: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    padding: 12,
  },
  explanationLabel: {
    fontSize: 10,
    fontWeight: "900",
    color: "#94A3B8",
    letterSpacing: 1,
    marginBottom: 4,
  },
  explanationText: {
    color: "#475569",
    fontSize: 13,
    lineHeight: 20,
    fontStyle: "italic",
  },
});
