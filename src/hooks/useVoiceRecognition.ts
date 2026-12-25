import { useState, useEffect, useRef, useCallback } from 'react';
import { parseVoiceCommand, VoiceCommand } from '../services/voiceParser';

export interface UseVoiceRecognitionOptions {
  enabled?: boolean;
  onCommand?: (command: VoiceCommand) => void;
}

export function useVoiceRecognition({
  enabled = true,
  onCommand,
}: UseVoiceRecognitionOptions = {}) {
  const [isSupported, setIsSupported] = useState<boolean>(false);
  const [isEnabled, setIsEnabled] = useState<boolean>(enabled);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [lastTranscript, setLastTranscript] = useState<string>('');
  const [lastCommand, setLastCommand] = useState<VoiceCommand | null>(null);
  const [lastActionMessage, setLastActionMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);
  const isEnabledRef = useRef<boolean>(isEnabled);
  const onCommandRef = useRef(onCommand);
  const lastProcessedTimeRef = useRef<number>(0);
  const lastProcessedTextRef = useRef<string>('');
  const restartTimerRef = useRef<any>(null);

  isEnabledRef.current = isEnabled;
  onCommandRef.current = onCommand;

  // Initialize SpeechRecognition check
  useEffect(() => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setIsSupported(!!SpeechRec);
  }, []);

  const stopRecognition = useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  const startRecognition = useCallback(() => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRec || !isEnabledRef.current) return;

    stopRecognition();

    try {
      const recognition = new SpeechRec();
      recognition.lang = 'ko-KR';
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        setIsListening(true);
        setErrorMessage(null);
      };

      recognition.onresult = (event: any) => {
        const results = event.results;
        if (!results || results.length === 0) return;

        // Process latest final result
        const latestIdx = results.length - 1;
        const resultItem = results[latestIdx];
        if (!resultItem || !resultItem[0]) return;

        const rawTranscript = resultItem[0].transcript || '';
        const trimmed = rawTranscript.trim();
        if (!trimmed) return;

        const now = Date.now();
        // Prevent accidental duplicate firing of the exact same utterance within 700ms
        if (
          trimmed === lastProcessedTextRef.current &&
          now - lastProcessedTimeRef.current < 700
        ) {
          return;
        }

        lastProcessedTimeRef.current = now;
        lastProcessedTextRef.current = trimmed;
        setLastTranscript(trimmed);

        const cmd = parseVoiceCommand(trimmed);
        setLastCommand(cmd);

        if (cmd.type !== 'unknown' && onCommandRef.current) {
          onCommandRef.current(cmd);
        }
      };

      recognition.onerror = (event: any) => {
        const err = event.error;
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          setErrorMessage('마이크 접근 권한이 차단되었습니다. 브라우저 설정에서 마이크를 허용해주세요.');
          setIsEnabled(false);
          setIsListening(false);
        } else if (err === 'no-speech') {
          // Normal timeout when quiet, handled in onend
        } else if (err !== 'aborted') {
          // General non-fatal error
          setErrorMessage(`음성 인식 안내: ${err}`);
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        // Automatically restart immediately (50ms) if still enabled so no voice command is missed
        if (isEnabledRef.current) {
          restartTimerRef.current = setTimeout(() => {
            if (isEnabledRef.current) {
              startRecognition();
            }
          }, 50);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err: any) {
      setErrorMessage('음성 인식을 시작하지 못했습니다. (마우스/키패드 조작 정상 가능)');
      setIsListening(false);
    }
  }, [stopRecognition]);

  // Handle enable/disable changes
  useEffect(() => {
    if (isEnabled && isSupported) {
      startRecognition();
    } else {
      stopRecognition();
    }

    return () => {
      stopRecognition();
    };
  }, [isEnabled, isSupported, startRecognition, stopRecognition]);

  const toggleEnabled = useCallback(() => {
    setIsEnabled((prev) => !prev);
  }, []);

  return {
    isSupported,
    isEnabled,
    isListening,
    lastTranscript,
    lastCommand,
    lastActionMessage,
    setLastActionMessage,
    errorMessage,
    setErrorMessage,
    toggleEnabled,
    setIsEnabled,
  };
}
