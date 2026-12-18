import { useEffect, useRef, useState } from "react";
import { useLocale } from "../../locale.js";

export function AudioInput({
  file,
  onChange,
  existingUrl,
  onDeleteExisting,
}: {
  file: File | null;
  onChange: (file: File | null) => void;
  existingUrl?: string;
  onDeleteExisting?: () => void;
}) {
  const { t } = useLocale();
  const [preview, setPreview] = useState("");
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (recorder.current?.state === "recording") {
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  const start = async () => {
    setError("");
    try {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === "undefined"
      )
        throw new Error("Trình duyệt không hỗ trợ ghi âm.");
      const microphone = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      if (!mounted.current) {
        microphone.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = microphone;
      const capture = new MediaRecorder(microphone);
      recorder.current = capture;
      const chunks: Blob[] = [];
      capture.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      capture.onstop = () => {
        microphone.getTracks().forEach((track) => track.stop());
        stream.current = null;
        const blob = new Blob(chunks, { type: capture.mimeType.split(";")[0] });
        if (blob.size > 5 * 1024 * 1024) {
          setError(t("Âm thanh tối đa 5 MB.", "Audio must be at most 5 MB."));
          return;
        }
        if (blob.size)
          onChange(new File([blob], "ghi-am", { type: blob.type }));
      };
      capture.start();
      setRecording(true);
    } catch {
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
      if (mounted.current)
        setError(
          t(
            "Không thể ghi âm. Kiểm tra quyền microphone và thử lại.",
            "Could not record. Check microphone permissions and try again.",
          ),
        );
    }
  };
  return (
    <div className="audio-input">
      <strong>{t("Âm thanh", "Audio")}</strong>
      <p className="muted">
        {t(
          "Tải lên hoặc ghi âm, tối đa 5 MB.",
          "Upload or record audio, up to 5 MB.",
        )}
      </p>
      {(preview || existingUrl) && (
        <audio
          controls
          crossOrigin={preview ? undefined : "use-credentials"}
          src={preview || existingUrl}
        >
          {t(
            "Trình duyệt không hỗ trợ phát âm thanh.",
            "Your browser does not support audio playback.",
          )}
        </audio>
      )}
      <label className="audio-file">
        {t("Chọn file âm thanh", "Choose an audio file")}
        <input
          type="file"
          accept="audio/mpeg,audio/wav,audio/ogg,audio/webm,audio/mp4"
          onChange={(event) => {
            const selected = event.target.files?.[0] ?? null;
            if (selected && selected.size > 5 * 1024 * 1024) {
              setError(
                t("Âm thanh tối đa 5 MB.", "Audio must be at most 5 MB."),
              );
              event.target.value = "";
              return;
            }
            setError("");
            onChange(selected);
          }}
        />
      </label>
      <button
        type="button"
        className="button secondary"
        onClick={() => {
          if (recording) {
            recorder.current?.stop();
            setRecording(false);
          } else void start();
        }}
      >
        {recording
          ? t("Dừng ghi âm", "Stop recording")
          : t("Ghi âm", "Record audio")}
      </button>
      {file && (
        <button
          type="button"
          className="text-button"
          onClick={() => onChange(null)}
        >
          {t("Bỏ file mới", "Remove new file")}
        </button>
      )}
      {existingUrl && !file && onDeleteExisting && (
        <button
          type="button"
          className="text-button"
          onClick={onDeleteExisting}
        >
          {t("Xóa audio đã lưu", "Delete saved audio")}
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
