/**
 * Voice Command Parser for Vietnam Baduk (월남바둑)
 * Supports Korean speech recognition outputs for:
 * 1. 점수 선언: "15점", "13", "십오점", "스물넷", "열다섯"
 * 2. 점수 정정 / 지우기 / 취소: "정정", "취소", "지우기", "다시", "정정 8점", "아니 8점", "8점으로 정정"
 * 3. 고 (GO): "고", "고고", "go", "인정", "승인"
 * 4. 스톱 (STOP): "스톱", "스탑", "stop", "멈춰", "스톱 18점"
 */

export type VoiceCommand =
  | { type: 'score'; score: number; rawText: string; isCorrection?: boolean }
  | { type: 'correct'; score?: number; rawText: string }
  | { type: 'go'; rawText: string }
  | { type: 'stop'; score?: number; rawText: string }
  | { type: 'unknown'; rawText: string };

const SINO_DIGITS: Record<string, number> = {
  영: 0,
  공: 0,
  일: 1,
  이: 2,
  삼: 3,
  사: 4,
  오: 5,
  육: 6,
  칠: 7,
  팔: 8,
  구: 9,
};

const NATIVE_TENS: Record<string, number> = {
  열: 10,
  스무: 20,
  스물: 20,
  서른: 30,
  마흔: 40,
  쉰: 50,
  예순: 60,
  일흔: 70,
  여든: 80,
  아흔: 90,
};

const NATIVE_UNITS: Record<string, number> = {
  하나: 1,
  한: 1,
  둘: 2,
  두: 2,
  셋: 3,
  세: 3,
  넷: 4,
  네: 4,
  다섯: 5,
  여섯: 6,
  일곱: 7,
  여덟: 8,
  아홉: 9,
};

/**
 * Parses Sino-Korean numbers like '십오', '이십삼', '삼십', '구', '백' (1~361)
 */
export function parseSinoKoreanNumber(text: string): number | null {
  const clean = text.trim();
  if (!clean) return null;

  // Single digit
  if (SINO_DIGITS[clean] !== undefined && SINO_DIGITS[clean] > 0) {
    return SINO_DIGITS[clean];
  }

  // 10 ~ 99
  // Pattern: (일|이|...|구)?십(일|이|...|구)?
  const match = clean.match(/^([일이삼사오육칠팔구])?십([일이삼사오육칠팔구])?$/);
  if (match) {
    const tensDigit = match[1] ? SINO_DIGITS[match[1]] : 1;
    const unitsDigit = match[2] ? SINO_DIGITS[match[2]] : 0;
    return tensDigit * 10 + unitsDigit;
  }

  // 100 ~ 361
  const matchHundred = clean.match(/^([일이삼사오육칠팔구])?백(?:([일이삼사오육칠팔구])?십)?([일이삼사오육칠팔구])?$/);
  if (matchHundred) {
    const hundreds = matchHundred[1] ? SINO_DIGITS[matchHundred[1]] : 1;
    const tens = matchHundred[2] ? SINO_DIGITS[matchHundred[2]] : 0;
    const units = matchHundred[3] ? SINO_DIGITS[matchHundred[3]] : 0;
    return hundreds * 100 + tens * 10 + units;
  }

  return null;
}

/**
 * Parses Native Korean numbers like '열다섯', '스물넷', '서른', '일곱' (1~99)
 */
export function parseNativeKoreanNumber(text: string): number | null {
  const clean = text.trim();
  if (!clean) return null;

  // Single native unit
  if (NATIVE_UNITS[clean] !== undefined) {
    return NATIVE_UNITS[clean];
  }

  // Single native ten (열, 스물, 서른, ...)
  if (NATIVE_TENS[clean] !== undefined) {
    return NATIVE_TENS[clean];
  }

  // Combined: e.g. 열다섯, 스물하나, 서른둘
  for (const [tenStr, tenVal] of Object.entries(NATIVE_TENS)) {
    if (clean.startsWith(tenStr)) {
      const rest = clean.slice(tenStr.length);
      if (NATIVE_UNITS[rest] !== undefined) {
        return tenVal + NATIVE_UNITS[rest];
      }
    }
  }

  return null;
}

/**
 * Extracts all recognized numeric score values in order from text (e.g. "6점 아니 8점" -> [6, 8])
 */
function extractAllScores(norm: string): number[] {
  const scores: number[] = [];

  // Match all Arabic numerals
  const arabicRegex = /\b(\d{1,3})\s*(?:점|개|포인트|이요|이야|요)?/g;
  let match: RegExpExecArray | null;
  while ((match = arabicRegex.exec(norm)) !== null) {
    const val = parseInt(match[1], 10);
    if (!isNaN(val) && val > 0 && val <= 361) {
      scores.push(val);
    }
  }

  // If no arabic numbers, check word tokens for Korean number words
  if (scores.length === 0) {
    const tokens = norm.split(' ');
    for (const tok of tokens) {
      const cleanTok = tok
        .replace(/(?:점|개|포인트|제시|으로|로|할게|할게요|합니다|입니다|이요|이야|요)+/g, '')
        .trim();
      if (!cleanTok) continue;

      const sino = parseSinoKoreanNumber(cleanTok);
      if (sino !== null && sino > 0 && sino <= 361) {
        scores.push(sino);
        continue;
      }

      const nat = parseNativeKoreanNumber(cleanTok);
      if (nat !== null && nat > 0 && nat <= 361) {
        scores.push(nat);
        continue;
      }
    }
  }

  return scores;
}

/**
 * Normalizes input text and parses any valid score, correction/clear, '고', or '스톱' command.
 */
export function parseVoiceCommand(rawTranscript: string): VoiceCommand {
  const rawText = rawTranscript.trim();
  if (!rawText) {
    return { type: 'unknown', rawText };
  }

  // Lowercase & remove basic punctuation
  const norm = rawText.toLowerCase().replace(/[.,!?:;~]/g, ' ').replace(/\s+/g, ' ').trim();

  // 1. Check for '정정' / '취소' / '지우기' / '다시' (Correction & Clear)
  // 사용자가 "8점인데 6점이라고 했다가 정정하려고 할 때" 지원
  // 단독 명령: "정정", "취소", "지우기", "지워", "다시", "초기화", "삭제", "잘못 말했다"
  // 점수 동반: "정정 8점", "아니 8점", "다시 8점", "8점으로 정정", "6점 아니 8점", "6점 정정 8점"
  const correctionKeywords = [
    '정정',
    '취소',
    '지우기',
    '지워',
    '삭제',
    '다시',
    '초기화',
    '클리어',
    '아니',
    '아니고',
    '아니다',
    '잘못',
    '수정',
    '바꿔',
    '변경',
  ];
  const hasCorrectionKeyword = correctionKeywords.some((kw) => norm.includes(kw));

  if (hasCorrectionKeyword) {
    // Check if there is an accompanying target score to correct to
    const allScores = extractAllScores(norm);
    if (allScores.length > 0) {
      // If multiple numbers were spoken (e.g. "6점 아니 8점", "6 아니 8"), the last number is the intended score!
      const targetScore = allScores[allScores.length - 1];
      return { type: 'correct', score: targetScore, rawText };
    }

    // Pure correction/clear without number: "정정", "취소", "지우기", "다시", "잘못했어"
    return { type: 'correct', rawText };
  }

  // 2. Check for '스톱' (STOP) to avoid confusion with numbers
  // "스톱", "스탑", "stop", "스톱이요", "스톱합니다", "멈춰", "도전"
  // 또는 "스톱 18점", "스탑 20", "18점 스톱" 등 점수와 함께 말한 경우
  const isStopCommand =
    norm === '스톱' ||
    norm === '스탑' ||
    norm === 'stop' ||
    norm === '멈춰' ||
    norm.includes('스톱') ||
    norm.includes('스탑') ||
    norm.includes('stop');

  if (isStopCommand) {
    // Check if there is also an accompanying score declared with the stop command
    // e.g. "스톱 18점", "스탑 20", "스톱 16", "18점 스톱", "스톱하고 22점"
    const withoutStop = norm
      .replace(/(?:스톱|스탑|stop|멈춰|도전|하고|으로|이요|합니다|할게|할게요)+/g, ' ')
      .trim();

    const stopScores = extractAllScores(withoutStop);
    if (stopScores.length > 0) {
      return { type: 'stop', score: stopScores[stopScores.length - 1], rawText };
    }

    return { type: 'stop', rawText };
  }

  // 3. Check for '고' (GO)
  // "고", "고고", "go", "인정", "승인", "고합니다", "고할게", "고다", "고야"
  // Must avoid matching words containing '고' like '공격', '최고'
  const goTokens = norm.split(' ');
  const isGoDirect =
    norm === '고' ||
    norm === '고고' ||
    norm === 'go' ||
    norm === '인정' ||
    norm === '승인' ||
    norm === '진행' ||
    norm === '고합니다' ||
    norm === '고할게요' ||
    norm === '고할게' ||
    norm === '고다' ||
    norm === '고야' ||
    norm === '고 고';

  const hasGoToken = goTokens.some(
    (tok) => tok === '고' || tok === '고고' || tok === 'go' || tok === '인정' || tok === '승인'
  );

  if (isGoDirect || hasGoToken) {
    return { type: 'go', rawText };
  }

  // 4. Check for Numeric / Score Announcement (점수 선언)
  const allScores = extractAllScores(norm);
  if (allScores.length > 0) {
    // If multiple numbers are spoken in one utterance without keyword (e.g. "6 8", "6점 8점"),
    // the speaker corrected themselves, so use the last number!
    const finalScore = allScores[allScores.length - 1];
    return {
      type: 'score',
      score: finalScore,
      isCorrection: allScores.length > 1,
      rawText,
    };
  }

  // 5. Try direct whole string match as Sino or Native Korean number
  let stripped = norm
    .replace(/(?:점|개|포인트|제시|으로|할게|할게요|합니다|입니다|이요|이야|요)+/g, '')
    .replace(/\s+/g, '')
    .trim();

  const sinoNum = parseSinoKoreanNumber(stripped);
  if (sinoNum !== null && sinoNum > 0 && sinoNum <= 361) {
    return { type: 'score', score: sinoNum, rawText };
  }

  const nativeNum = parseNativeKoreanNumber(stripped);
  if (nativeNum !== null && nativeNum > 0 && nativeNum <= 361) {
    return { type: 'score', score: nativeNum, rawText };
  }

  // 6. Unrecognized or other words
  return { type: 'unknown', rawText };
}
