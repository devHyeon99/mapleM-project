import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "prettier";

// 큐브 잠재옵션 확률표 → 옵션별 수치 그룹 JSON
// - 무기 잠재옵션: 160레벨 이상 / 무기 에디셔널 잠재옵션: 170~200 전체
// - 보조무기 잠재옵션: 100레벨 이상 (마스터리 대상 아님, 데이터만 보관)
// - 엠블렘 묶음 에디셔널 잠재옵션: 장비 여러 개가 표 두 개를 나눠 씀 → 표 단위로 levels "180"·"200"에 저장
//   "180": 200제 외 엠블렘, 보조무기(180제만 에디셔널 부여 가능)
//   "200": 200제 엠블렘, 감시자의 눈(반지), 모방된 신의 매듭(목걸이) — 슬롯이 아니라 아이템 이름으로 매핑
// - 벨트 잠재옵션·에디셔널 잠재옵션: 200레벨만
// - 한벌옷 잠재옵션: 160레벨 이상
// - 한벌옷·상하의 에디셔널 잠재옵션: 표 하나를 같이 씀, 170~200 전체
//   170제 루타비스(상의·하의)도 에디셔널 부여 가능해 표에 상하의가 같이 표기됨
//   유니크 루타비스는 에디셔널 유니크까지, 레전더리 루타비스는 레전더리까지 — 등급 상한은 쓰는 쪽에서 처리
// - 기계심장 잠재옵션: levels key가 레벨이 아니라 기계심장 등급(2·3·5), 유니크까지만 존재
//   API에 등급 필드가 없어 heart_name으로 매핑 필요
// - 기타(링) 잠재옵션: 레벨 구분이 없어 levels "0" 하나에 저장, 유니크까지만 존재
// - 엠블렘 묶음 잠재옵션: 같은 방식 — "180": 180제 엠블렘 / "200": 에디셔널과 같은 대상 (보조무기는 별도 표)
// 큐브 시뮬레이터(확률)·마스터리 보너스 역산(수치) 공용 데이터
// 실행: node scripts/build-potential-data.mjs
//
// 출력 형태
// - options: { [key]: { label, unit } } — unit은 "%" 또는 ""
// - levels: { [레벨]: { [등급]: { first, secondary } } }
//   first/secondary: [{ key, chance, values }] — chance는 values 각 수치 하나의 확률
//   잠재옵션 secondary는 하위 등급 범위가 섞여 같은 key가 확률 구간별로 여러 번 등장함 (에디셔널은 없음)
const DATA_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../src/entities/item/model/data",
);
const SOURCES = [
  {
    url: "https://m.nexon.com/probability/5797?language=ko",
    output: "potential/weapon.json",
    slot: "무기",
    minLevel: 160,
  },
  {
    url: "https://m.nexon.com/probability/6258?language=ko",
    output: "additional-potential/weapon.json",
    slot: "무기",
    minLevel: 0,
  },
  {
    url: "https://m.nexon.com/probability/5799?language=ko",
    output: "potential/sub-weapon.json",
    slot: "보조무기",
    minLevel: 100,
  },
  {
    url: "https://m.nexon.com/probability/6265?language=ko",
    output: "additional-potential/emblem.json",
    // 헤더가 "슬롯+레벨" 형식이 아니라 표기 그대로 레벨에 대응
    headerLevels: {
      "엠블렘,보조무기180": 180,
      "엠블렘200/감시자의눈/모방된신의매듭": 200,
    },
    minLevel: 0,
  },
  {
    url: "https://m.nexon.com/probability/6266?language=ko",
    output: "potential/emblem.json",
    headerLevels: {
      엠블렘180: 180,
      "엠블렘200/감시자의눈/모방된신의매듭": 200,
    },
    minLevel: 0,
  },
  {
    url: "https://m.nexon.com/probability/5803?language=ko",
    output: "potential/belt.json",
    slot: "벨트",
    minLevel: 200,
  },
  {
    url: "https://m.nexon.com/probability/6264?language=ko",
    output: "additional-potential/belt.json",
    slot: "벨트",
    minLevel: 200,
  },
  {
    url: "https://m.nexon.com/probability/5806?language=ko",
    output: "potential/heart.json",
    slot: "기계심장",
    minLevel: 0,
  },
  {
    url: "https://m.nexon.com/probability/5809?language=ko",
    output: "potential/ring.json",
    headerLevels: { 링: 0 },
    minLevel: 0,
  },
  {
    url: "https://m.nexon.com/probability/5798?language=ko",
    output: "potential/overall.json",
    slot: "한벌옷",
    minLevel: 160,
  },
  {
    url: "https://m.nexon.com/probability/6259?language=ko",
    output: "additional-potential/overall-top-bottom.json",
    slot: "한벌옷,상하의",
    minLevel: 0,
  },
];
// 표 헤더 첫 칸 — 잠재·에디셔널 페이지 표기가 다름
const HEADER_LABELS = ["잠재옵션등급", "에디셔널잠재능력등급"];

const TIERS = {
  레어: "rare",
  에픽: "epic",
  유니크: "unique",
  레전더리: "legendary",
};

// 옵션 key — 미등록 옵션은 라벨 그대로 사용
const STAT_KEYS = {
  명중률: "accuracy",
  물리대미지: "physicalDamage",
  마법대미지: "magicDamage",
  치명타확률: "critRate",
  치명타저항: "critResistance",
  보스방어력: "bossDefense",
  회피율: "evasion",
  최대HP: "maxHp",
  최대MP: "maxMp",
  HP회복력: "hpRecovery",
  MP회복력: "mpRecovery",
  보스공격력: "bossDamage",
  경험치획득량: "expGain",
  메소획득량: "mesoGain",
  아이템드롭률: "dropRate",
};

const decode = (s) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
// 공백 전부 제거 — Word 변환 HTML이라 셀 안 줄바꿈 위치가 제각각임
const cellText = (td) => decode(td).replace(/\s+/g, "");
const toNumber = (s) => Number(s?.replace(/[%,]/g, ""));

for (const { url, output, slot, headerLevels, minLevel } of SOURCES) {
  const html = await (await fetch(url)).text();
  const rows = [...html.matchAll(/<tr[\s\S]*?<\/tr>/g)].map(([tr]) =>
    [...tr.matchAll(/<td[\s\S]*?<\/td>/g)].map(([td]) => cellText(td)),
  );

  const options = {};
  const levels = {};
  let current = null;

  for (const row of rows) {
    // 표 헤더: [잠재옵션등급, 레전더리, (빈칸), 장비분류/레벨, 무기200]
    if (HEADER_LABELS.includes(row[0])) {
      const tier = TIERS[row[1]];
      // 기계심장은 "장비분류/등급" — 값의 숫자가 레벨 대신 기계심장 등급 / 링은 "장비분류"만 있음
      const target =
        row[
          row.findIndex((cell) => /^장비분류(\/(레벨|등급))?$/.test(cell)) + 1
        ];
      const level = headerLevels
        ? headerLevels[target]
        : Number(target?.match(new RegExp(`^${slot}(\\d+)$`))?.[1]);
      current = null;
      if (!tier || !(level >= minLevel)) continue;
      current = (levels[level] ??= {})[tier] = { first: [], secondary: [] };
      continue;
    }
    if (!current) continue;

    // 데이터 행: [옵션, 수치, 확률, (빈칸), 옵션, 수치, 확률] — 한쪽만 채워진 행 존재
    for (const [side, [label, raw, chanceRaw]] of [
      ["first", row.slice(0, 3)],
      ["secondary", row.slice(4, 7)],
    ]) {
      const value = toNumber(raw);
      const chance = toNumber(chanceRaw);
      if (!label || label === "잠재옵션" || Number.isNaN(value + chance))
        continue;

      const key = STAT_KEYS[label] ?? label;
      options[key] ??= { label, unit: raw.endsWith("%") ? "%" : "" };

      // 직전 그룹과 key·확률이 같으면 수치만 추가, 다르면 새 그룹
      const groups = current[side];
      const last = groups.at(-1);
      if (last?.key === key && last.chance === chance) last.values.push(value);
      else groups.push({ key, chance, values: [value] });
    }
  }

  if (Object.keys(levels).length === 0)
    throw new Error(`${output} 파싱 실패 — 페이지 구조 변경 여부 확인 필요`);

  const file = path.join(DATA_DIR, output);
  mkdirSync(path.dirname(file), { recursive: true });
  // 커밋된 파일과 같은 포맷 — 재실행 시 내용이 같으면 diff 없음
  writeFileSync(
    file,
    await format(JSON.stringify({ options, levels }), { parser: "json" }),
  );
  console.log(
    `${output}: ${Object.keys(levels).join(", ")} → ${path.relative(process.cwd(), file)}`,
  );
}
