import { useEffect, useRef, useState } from "react";
import type { BaseDeck } from "@nihongo/shared";
import { useLocale } from "../../locale.js";

export function useStudyAudio(setError: (message: string) => void) {
  const { t } = useLocale();
  const [rate, setRate] = useState(1);
  const [japaneseVoice, setJapaneseVoice] =
    useState<SpeechSynthesisVoice | null>(null);
  const audioPlayer = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    const updateVoices = () =>
      setJapaneseVoice(
        synth
          .getVoices()
          .find((voice) => voice.lang.toLowerCase().startsWith("ja")) ?? null,
      );
    updateVoices();
    synth.addEventListener("voiceschanged", updateVoices);
    return () => synth.removeEventListener("voiceschanged", updateVoices);
  }, []);
  useEffect(
    () => () => {
      audioPlayer.current?.pause();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    [],
  );
  const speechAvailable =
    typeof window !== "undefined" && "speechSynthesis" in window;
  const play = (card: BaseDeck["cards"][number]) => {
    if (!card) return;
    if (card.audioUrl) {
      audioPlayer.current?.pause();
      const player = new Audio(card.audioUrl);
      player.crossOrigin = "use-credentials";
      player.playbackRate = rate;
      audioPlayer.current = player;
      setError("");
      void player
        .play()
        .catch(() =>
          setError(
            t(
              "Không thể phát âm thanh. Hãy thử lại.",
              "Could not play audio. Please try again.",
            ),
          ),
        );
      return;
    }
    if (!speechAvailable) return;
    if (!japaneseVoice) {
      setError(
        t(
          "Thiết bị chưa có giọng đọc tiếng Nhật.",
          "This device has no Japanese voice available.",
        ),
      );
      return;
    }
    setError("");
    window.speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(card.japanese);
    speech.voice = japaneseVoice;
    speech.lang = "ja-JP";
    speech.rate = rate;
    window.speechSynthesis.speak(speech);
  };

  const stop = () => {
    audioPlayer.current?.pause();
    if (speechAvailable) window.speechSynthesis.cancel();
  };
  return { japaneseVoice, play, stop, rate, setRate };
}
