import overallAdditionalPotential from "../../model/data/additional-potential/overall-top-bottom.json";
import weaponAdditionalPotential from "../../model/data/additional-potential/weapon.json";
import overallPotential from "../../model/data/potential/overall.json";
import weaponPotential from "../../model/data/potential/weapon.json";
import { POTENTIAL_GRADE_MAP } from "../grade/gradeConstants";
import { parseNumericOptionValue } from "../options/parseOptionValues";
import type { CharacterItemEquipment, ItemOption } from "../../model/types";

interface PotentialGroup {
  key: string;
  chance: number;
  values: number[];
}
type PotentialSides = { first: PotentialGroup[]; secondary: PotentialGroup[] };
interface PotentialTable {
  options: Record<string, { label: string; unit: string }>;
  levels: Record<string, Record<string, PotentialSides>>;
}

export type PotentialKind = "potential" | "additional";

// 마스터리 대상 시리즈 중 확률표가 있는 슬롯 — 한벌옷은 앱솔랩스·아케인셰이드만 해당
const TABLES: Record<PotentialKind, Record<string, PotentialTable>> = {
  potential: { 무기: weaponPotential, 한벌옷: overallPotential },
  additional: {
    무기: weaponAdditionalPotential,
    한벌옷: overallAdditionalPotential,
  },
};

// 마스터리 포인트 1당 증가량 (%p) — 잠재·에디셔널 공통, % 옵션에만 적용
const TIER_BY_GRADE: Record<string, { key: string; step: number }> = {
  레어: { key: "rare", step: 0.5 },
  에픽: { key: "epic", step: 1 },
  유니크: { key: "unique", step: 1.5 },
  레전더리: { key: "legendary", step: 2 },
};

// 마스터리 포인트를 쓸 수 있는 장비 — 그 외(루타비스 등)는 역산 생략
// inheritFrom: 잠재·에디셔널 전승 — 앱솔랩스(180제) 수치를 아케인(200제)으로 그대로 옮기는 경우
const MASTERY_SERIES = [
  { prefix: "앱솔랩스", inheritFrom: [] },
  { prefix: "아케인셰이드", inheritFrom: [180] },
  { prefix: "제네시스", inheritFrom: [] },
];

const round2 = (n: number) => Math.round(n * 100) / 100;
const compact = (s: string) => s.replace(/\s+/g, "");

export interface MasteryLineBonus {
  base: number;
  bonus: number;
}

interface PotentialItem {
  kind: PotentialKind;
  itemName: string;
  slotName: string;
  level: number | undefined;
  grade: string | null | undefined;
}
// 옵션 한 줄에 넣을 수 있는 최대 포인트
const MAX_POINTS_PER_LINE = 2;

/**
 * 줄별 포인트 분배 탐색
 * - 줄마다 수치 − 포인트×증가량이 확률표 유효 수치가 되는 기본값만 후보
 * - 줄별 포인트 합계가 points와 일치하는 분배만 해로 사용
 * - 반환: 해별 줄별 포인트 (데이터 없음은 null)
 */
function solvePotentialMastery(
  { kind, itemName, slotName, level, grade }: PotentialItem,
  points: number,
  options: ItemOption[],
): { solutions: number[][]; step: number } | null {
  const series = MASTERY_SERIES.find(({ prefix }) =>
    itemName.startsWith(prefix),
  );
  const table = TABLES[kind][slotName];
  const tier = grade
    ? TIER_BY_GRADE[POTENTIAL_GRADE_MAP[grade] ?? grade]
    : undefined;
  if (!series || !table || !tier || !level) return null;

  // 전승 가능한 하위 레벨 표까지 합친 유효 수치 — 전승 후 초이스 큐브로 일부 줄만 재설정한 경우가 있어 줄 단위로 합침
  const tables = [level, ...series.inheritFrom]
    .map((lv) => table.levels[lv]?.[tier.key])
    .filter((sides) => sides !== undefined);
  if (tables.length === 0) return null;

  const values = options.map((opt) =>
    parseNumericOptionValue(opt.option_value),
  );

  // 줄마다 성립하는 기본값 후보
  const bases = options.map((opt, i) => {
    const key = Object.entries(table.options).find(
      ([, meta]) => meta.label === compact(opt.option_name ?? ""),
    )?.[0];
    const valid = new Set(
      tables.flatMap((sides) =>
        (i === 0 ? sides.first : sides.secondary)
          .filter((group) => group.key === key)
          .flatMap((group) => group.values),
      ),
    );
    // 고정 수치 옵션(최대 HP 등)은 포인트 대상 아님
    const isPercent = key !== undefined && table.options[key].unit === "%";
    const maxPoints = isPercent ? Math.min(points, MAX_POINTS_PER_LINE) : 0;
    const list: number[] = [];
    for (let p = 0; p <= maxPoints; p++) {
      const base = round2(values[i] - p * tier.step);
      if (valid.has(base)) list.push(base);
    }
    return list;
  });

  // 기본값 조합 완전 탐색 (줄 3개·후보 몇 개라 소량)
  const solutions: number[][] = [];
  const walk = (i: number, picked: number[]) => {
    if (i < bases.length) {
      for (const b of bases[i]) walk(i + 1, [...picked, b]);
      return;
    }
    const linePoints = picked.map((b, j) =>
      Math.round((values[j] - b) / tier.step),
    );
    if (linePoints.reduce((a, b) => a + b, 0) === points)
      solutions.push(linePoints);
  };
  walk(0, []);
  return { solutions, step: tier.step };
}

/**
 * 잠재·에디셔널 잠재옵션 각 줄의 마스터리 보너스 역산
 * - 줄 수치 − 포인트×증가량이 확률표의 유효 수치가 되는 분배만 후보로 사용
 * - 모든 후보에서 포인트가 같은 줄만 확정, 그 외·데이터 없음은 null
 * - 옵션·수치가 같은 둘째·셋째 줄끼리 포인트 자리만 바뀐 후보는 같은 상태로 보고 앞 줄에 몰아 표기
 */
export function resolvePotentialMastery({
  points,
  options,
  ...item
}: PotentialItem & {
  points: number | undefined;
  options: ItemOption[];
}): (MasteryLineBonus | null)[] {
  const none = options.map(() => null);
  if (!points) return none;
  const result = solvePotentialMastery(item, points, options);
  if (!result || result.solutions.length === 0) return none;

  const { step } = result;
  const values = options.map((opt) =>
    parseNumericOptionValue(opt.option_value),
  );
  // 같은 확률표(둘째·셋째 줄)·같은 옵션·같은 수치인 줄 묶음 — 첫째 줄은 확률표가 달라 제외
  const sameLineKey = options.map((opt, i) =>
    i === 0 ? null : `${compact(opt.option_name ?? "")}|${values[i]}`,
  );
  // 묶음 안에서 포인트를 큰 순서로 앞 줄부터 재배치해 자리만 바뀐 후보를 하나로 통일
  const solutions = result.solutions.map((s) => {
    const out = [...s];
    for (const key of new Set(sameLineKey)) {
      if (key === null) continue;
      const lines = sameLineKey.flatMap((k, i) => (k === key ? [i] : []));
      const sorted = lines.map((i) => s[i]).sort((a, b) => b - a);
      lines.forEach((line, k) => (out[line] = sorted[k]));
    }
    return out;
  });
  return values.map((value, i) => {
    const p = solutions[0][i];
    if (p === 0 || solutions.some((s) => s[i] !== p)) return null;
    const bonus = round2(p * step);
    return { base: round2(value - bonus), bonus };
  });
}

// "22.7%(20.7%+2%)" 형식
export function formatMasteryValue(
  { base, bonus }: MasteryLineBonus,
  original: string | null,
) {
  const unit = original?.includes("%") ? "%" : "";
  // 최종값도 숫자로 다시 써서 끝자리 0 제거 (22.70% → 22.7%)
  return `${round2(base + bonus)}${unit}(${base}${unit}+${bonus}${unit})`;
}

// 종류별 API 필드
const FIELDS = {
  potential: {
    options: "item_potential_option",
    grade: "item_potential_option_grade",
    point: "potential_option_point",
  },
  additional: {
    options: "item_additional_potential_option",
    grade: "item_additional_potential_option_grade",
    point: "additional_potential_option_point",
  },
} as const;

const toPotentialItem = (
  item: CharacterItemEquipment,
  kind: PotentialKind,
): PotentialItem => ({
  kind,
  itemName: item.item_name,
  slotName: item.item_equipment_slot_name,
  level: item.equipment_level,
  grade: item[FIELDS[kind].grade],
});

/** 아이템의 잠재/에디셔널 줄별 마스터리 보너스 */
export const resolveItemMastery = (
  item: CharacterItemEquipment,
  kind: PotentialKind,
) =>
  resolvePotentialMastery({
    ...toPotentialItem(item, kind),
    points: item.mastery_info?.[FIELDS[kind].point],
    options: item[FIELDS[kind].options] ?? [],
  });
