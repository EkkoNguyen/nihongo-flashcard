// Original introductory examples; JLPT labels are approximate study levels,
// not a claim that these are official examination word lists.
export const kana = [
  ..."あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん",
];
export const katakana = [
  ..."アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン",
];
export const kanaReadings =
  "a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ma mi mu me mo ya yu yo ra ri ru re ro wa wo n".split(
    " ",
  );
const voicedHiragana = [
  ..."がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ",
];
const voicedKatakana = [
  ..."ガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポ",
];
const voicedReadings =
  "ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo pa pi pu pe po".split(
    " ",
  );
const combinations: [string, string, string][] = [
  ["き", "キ", "ky"],
  ["ぎ", "ギ", "gy"],
  ["し", "シ", "sh"],
  ["じ", "ジ", "j"],
  ["ち", "チ", "ch"],
  ["ぢ", "ヂ", "j"],
  ["に", "ニ", "ny"],
  ["ひ", "ヒ", "hy"],
  ["び", "ビ", "by"],
  ["ぴ", "ピ", "py"],
  ["み", "ミ", "my"],
  ["り", "リ", "ry"],
];
export const expandedKana: [string, string, string][] = [
  ...voicedHiragana.map((character, index): [string, string, string] => [
    character,
    voicedKatakana[index],
    voicedReadings[index],
  ]),
  ...combinations.flatMap(
    ([hira, kata, prefix]) =>
      [
        [hira + "ゃ", kata + "ャ", prefix + "a"],
        [hira + "ゅ", kata + "ュ", prefix + "u"],
        [hira + "ょ", kata + "ョ", prefix + "o"],
      ] as [string, string, string][],
  ),
];

// Japanese, reading, Vietnamese meaning, English meaning.
export const beginnerWords: [string, string, string, string][] = [
  ["人", "ひと", "người", "person"],
  ["私", "わたし", "tôi", "I"],
  ["先生", "せんせい", "giáo viên", "teacher"],
  ["学生", "がくせい", "học sinh, sinh viên", "student"],
  ["家", "いえ", "nhà", "house"],
  ["車", "くるま", "ô tô", "car"],
  ["電車", "でんしゃ", "tàu điện", "train"],
  ["駅", "えき", "nhà ga", "station"],
  ["店", "みせ", "cửa hàng", "shop"],
  ["新聞", "しんぶん", "báo", "newspaper"],
  ["時間", "じかん", "thời gian", "time"],
  ["今日", "きょう", "hôm nay", "today"],
  ["明日", "あした", "ngày mai", "tomorrow"],
  ["昨日", "きのう", "hôm qua", "yesterday"],
  ["朝", "あさ", "buổi sáng", "morning"],
  ["夜", "よる", "buổi tối", "night"],
  ["飲む", "のむ", "uống", "to drink"],
  ["行く", "いく", "đi", "to go"],
  ["来る", "くる", "đến", "to come"],
  ["見る", "みる", "nhìn, xem", "to see"],
  ["聞く", "きく", "nghe, hỏi", "to listen or ask"],
  ["読む", "よむ", "đọc", "to read"],
  ["書く", "かく", "viết", "to write"],
  ["話す", "はなす", "nói", "to speak"],
  ["大きい", "おおきい", "to, lớn", "big"],
  ["小さい", "ちいさい", "nhỏ", "small"],
];
export const beginnerKanji: [string, string, string, string][] = [
  ["火", "ひ", "lửa", "fire"],
  ["水", "みず", "nước", "water"],
  ["金", "かね", "tiền, kim loại", "money or metal"],
  ["土", "つち", "đất", "soil"],
  ["人", "ひと", "người", "person"],
  ["口", "くち", "miệng", "mouth"],
  ["目", "め", "mắt", "eye"],
  ["耳", "みみ", "tai", "ear"],
  ["手", "て", "tay", "hand"],
  ["足", "あし", "chân", "foot"],
  ["上", "うえ", "phía trên", "above"],
  ["下", "した", "phía dưới", "below"],
  ["中", "なか", "bên trong", "inside"],
  ["大", "おお", "lớn", "large"],
  ["小", "ちい", "nhỏ", "small"],
];
