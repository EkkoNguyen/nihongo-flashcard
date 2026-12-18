import { useEffect, useRef, useState, type PointerEvent } from "react";
import { strokeMatches, type StrokePoint } from "./strokeMatching.js";
import { useLocale } from "../../locale.js";

type Reference = {
  status: "loading" | "ready" | "unavailable";
  strokes: StrokePoint[][];
};

function samplePath(pathData: string): StrokePoint[] {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", pathData);
  const length = path.getTotalLength();
  return Array.from({ length: 32 }, (_, index) => {
    const point = path.getPointAtLength((length * index) / 31);
    return { x: (point.x * 300) / 109, y: (point.y * 300) / 109 };
  });
}

export function WritingPad({ character }: { character: string }) {
  const { t } = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<StrokePoint[][]>([]);
  const active = useRef(false);
  const [count, setCount] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [reference, setReference] = useState<Reference>({
    status: "loading",
    strokes: [],
  });
  useEffect(() => {
    const characters = Array.from(character.trim());
    const code =
      characters.length === 1 ? characters[0].codePointAt(0) : undefined;
    if (
      !code ||
      !(
        (code >= 0x3400 && code <= 0x9fff) ||
        (code >= 0x20000 && code <= 0x2fa1f)
      )
    ) {
      setReference({ status: "unavailable", strokes: [] });
      return;
    }
    const controller = new AbortController();
    const block = (code >>> 8).toString(16);
    fetch(`${import.meta.env.BASE_URL}kanji-strokes/${block}.json`, {
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Stroke data unavailable");
        return response.json() as Promise<Record<string, string[]>>;
      })
      .then((data) => {
        const paths = data[characters[0]];
        setReference(
          paths?.length
            ? { status: "ready", strokes: paths.map(samplePath) }
            : { status: "unavailable", strokes: [] },
        );
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setReference({ status: "unavailable", strokes: [] });
      });
    return () => controller.abort();
  }, [character]);

  const paint = () => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, 300, 300);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#14233d";
    context.lineWidth = 5;
    for (const stroke of strokes.current) {
      if (!stroke.length) continue;
      context.beginPath();
      context.moveTo(stroke[0].x, stroke[0].y);
      if (stroke.length === 1) context.lineTo(stroke[0].x + 0.01, stroke[0].y);
      for (const point of stroke.slice(1)) context.lineTo(point.x, point.y);
      context.stroke();
    }
  };
  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) * 300) / bounds.width,
      y: ((event.clientY - bounds.top) * 300) / bounds.height,
    };
  };
  const finish = () => {
    if (!active.current) return;
    active.current = false;
    const index = strokes.current.length - 1;
    if (
      reference.status === "ready" &&
      !strokeMatches(strokes.current[index], reference.strokes[index])
    ) {
      strokes.current.pop();
      setFeedback(
        t(
          `Nét ${index + 1} chưa đúng. Hãy thử lại theo đúng vị trí và hướng.`,
          `Stroke ${index + 1} is incorrect. Try again with the right position and direction.`,
        ),
      );
    } else if (reference.status === "ready") {
      setFeedback(
        strokes.current.length === reference.strokes.length
          ? t(
              "Bạn đã viết đúng thứ tự các nét!",
              "You wrote all strokes in the correct order!",
            )
          : t(
              `Đúng nét ${index + 1}. Tiếp tục nhé.`,
              `Stroke ${index + 1} is correct. Keep going!`,
            ),
      );
    }
    setCount(strokes.current.length);
    paint();
  };
  return (
    <section className="writing-pad">
      <h3>{t("Luyện viết Kanji", "Kanji writing practice")}</h3>
      <p>
        {reference.status === "loading"
          ? t("Đang tải dữ liệu nét viết…", "Loading stroke data…")
          : reference.status === "ready"
            ? t(
                `Viết theo đúng thứ tự và hướng nét (${count}/${reference.strokes.length} nét).`,
                `Write each stroke in order and in the correct direction (${count}/${reference.strokes.length}).`,
              )
            : t(
                "Chưa có dữ liệu nét cho thẻ này. Bạn có thể tự luyện viết.",
                "Stroke data is unavailable for this card. You can still practice writing.",
              )}
      </p>
      <canvas
        ref={canvas}
        width={300}
        height={300}
        role="img"
        aria-label={t("Bảng luyện viết kanji", "Kanji writing pad")}
        onPointerDown={(event) => {
          if (
            event.button !== 0 ||
            reference.status === "loading" ||
            (reference.status === "ready" &&
              strokes.current.length >= reference.strokes.length)
          )
            return;
          event.currentTarget.setPointerCapture(event.pointerId);
          active.current = true;
          strokes.current.push([point(event)]);
          paint();
        }}
        onPointerMove={(event) => {
          if (active.current) {
            strokes.current.at(-1)?.push(point(event));
            paint();
          }
        }}
        onPointerUp={finish}
        onPointerCancel={() => {
          if (active.current) {
            active.current = false;
            strokes.current.pop();
            paint();
          }
        }}
      />
      <p role="status" aria-live="polite">
        {feedback}
      </p>
      <div className="writing-actions">
        <button
          type="button"
          className="ref-outline"
          disabled={!count}
          onClick={() => {
            strokes.current.pop();
            setCount(strokes.current.length);
            setFeedback("");
            paint();
          }}
        >
          {t("Xóa nét cuối", "Undo last stroke")}
        </button>
        <button
          type="button"
          className="ref-outline"
          disabled={!count}
          onClick={() => {
            strokes.current = [];
            setCount(0);
            setFeedback("");
            paint();
          }}
        >
          {t("Làm lại", "Start over")}
        </button>
      </div>
      {reference.status === "ready" && (
        <p>
          {t("Dữ liệu nét:", "Stroke data:")}{" "}
          <a
            href="https://kanjivg.tagaini.net/"
            target="_blank"
            rel="noreferrer"
          >
            KanjiVG
          </a>{" "}
          · CC BY-SA 3.0
        </p>
      )}
    </section>
  );
}
