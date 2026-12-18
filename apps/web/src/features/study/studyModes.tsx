import type { StudyMode as Mode } from "@nihongo/shared";
export type { StudyMode as Mode } from "@nihongo/shared";
import {
  BookOpen,
  Headphones,
  Keyboard,
  ListChecks,
  Tag,
  Target,
} from "lucide-react";

export const modes: { id: Mode; title: string; description: string }[] = [
  {
    id: "kanji",
    title: "Luyện kanji",
    description: "Nhìn chữ Hán và nhập cách đọc.",
  },
  {
    id: "grammar",
    title: "Luyện ngữ pháp",
    description: "Điền từ còn thiếu trong câu.",
  },
  {
    id: "meaning",
    title: "Nhớ nghĩa",
    description: "Nhìn từ tiếng Nhật và nhớ nghĩa.",
  },
  {
    id: "word",
    title: "Nhớ từ",
    description: "Nhìn nghĩa và nhớ từ tiếng Nhật.",
  },
  {
    id: "listening",
    title: "Nghe",
    description: "Nghe cách đọc và chọn nghĩa đúng.",
  },
  {
    id: "typing",
    title: "Gõ đáp án",
    description: "Nhập từ hoặc cách đọc tiếng Nhật.",
  },
  {
    id: "multiple",
    title: "Trắc nghiệm",
    description: "Chọn nghĩa đúng từ nhiều lựa chọn.",
  },
];
const modeOrder: Mode[] = [
  "word",
  "meaning",
  "listening",
  "typing",
  "multiple",
  "kanji",
  "grammar",
];
modes.sort((a, b) => modeOrder.indexOf(a.id) - modeOrder.indexOf(b.id));
export function ModeGlyph({ mode }: { mode: Mode }) {
  if (mode === "word") return <BookOpen />;
  if (mode === "meaning") return <Tag />;
  if (mode === "listening") return <Headphones />;
  if (mode === "typing") return <Keyboard />;
  if (mode === "multiple") return <ListChecks />;
  if (mode === "grammar") return <Target />;
  return <span aria-hidden="true">漢</span>;
}
export const englishModes: Record<
  Mode,
  { title: string; description: string }
> = {
  kanji: {
    title: "Kanji practice",
    description: "Look at the kanji and enter its reading.",
  },
  grammar: {
    title: "Grammar practice",
    description: "Fill in the missing word.",
  },
  meaning: {
    title: "Recall meaning",
    description: "Look at the Japanese word and recall its meaning.",
  },
  word: {
    title: "Recall word",
    description: "Look at the meaning and recall the Japanese word.",
  },
  listening: {
    title: "Listening",
    description: "Listen to the reading and choose the meaning.",
  },
  typing: {
    title: "Type answer",
    description: "Type the Japanese word or reading.",
  },
  multiple: {
    title: "Multiple choice",
    description: "Choose the correct meaning from several options.",
  },
};
