import weaponAdditionalPotential from "../../model/data/additional-potential/weapon.json";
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

const TABLES: Record<PotentialKind, Record<string, PotentialTable>> = {
  potential: { 무기: weaponPotential },
  additional: { 무기: weaponAdditionalPotential },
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
interface PotentialVariant {
  points?: number;
  options: ItemOption[];
}

// 옵션 한 줄에 넣을 수 있는 최대 포인트
const MAX_POINTS_PER_LINE = 2;

/**
 * 같은 아이템의 여러 상태(variants)를 동시에 만족하는 포인트 분배 탐색
 * - 줄마다 기본값은 모든 상태에서 공통이라 각 상태의 후보 기본값 교집합만 사용
 * - points가 있는 상태는 줄별 포인트 합계가 points와 일치해야 함
 * - 반환: 해별 첫 번째 상태의 줄별 포인트 (데이터 없음은 null)
 */
function solvePotentialMastery(
  { kind, itemName, slotName, level, grade }: PotentialItem,
  variants: PotentialVariant[],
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

  const [main] = variants;
  const values = variants.map((v) =>
    v.options.map((opt) => parseNumericOptionValue(opt.option_value)),
  );

  // 줄마다 모든 상태에서 성립하는 기본값 후보
  const bases = main.options.map((opt, i) => {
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
    return variants.reduce<number[] | null>((acc, v, k) => {
      const list: number[] = [];
      const maxPoints = isPercent
        ? Math.min(v.points ?? MAX_POINTS_PER_LINE, MAX_POINTS_PER_LINE)
        : 0;
      for (let p = 0; p <= maxPoints; p++) {
        const base = round2(values[k][i] - p * tier.step);
        if (valid.has(base)) list.push(base);
      }
      return acc ? acc.filter((b) => list.includes(b)) : list;
    }, null)!;
  });

  // 기본값 조합 완전 탐색 (줄 3개·후보 몇 개라 소량)
  const solutions: number[][] = [];
  const walk = (i: number, picked: number[]) => {
    if (i < bases.length) {
      for (const b of bases[i]) walk(i + 1, [...picked, b]);
      return;
    }
    const pointsOf = (k: number) =>
      picked.map((b, j) => Math.round((values[k][j] - b) / tier.step));
    const ok = variants.every(
      (v, k) =>
        v.points === undefined ||
        pointsOf(k).reduce((a, b) => a + b, 0) === v.points,
    );
    if (ok) solutions.push(pointsOf(0));
  };
  walk(0, []);
  return { solutions, step: tier.step };
}

/**
 * 잠재·에디셔널 잠재옵션 각 줄의 마스터리 보너스 역산
 * - 줄 수치 − 포인트×증가량이 확률표의 유효 수치가 되는 분배만 후보로 사용
 * - 모든 후보에서 포인트가 같은 줄만 확정, 그 외·데이터 없음은 null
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
  const result = solvePotentialMastery(item, [{ points, options }]);
  if (!result || result.solutions.length === 0) return none;

  const { solutions, step } = result;
  const values = options.map((opt) =>
    parseNumericOptionValue(opt.option_value),
  );
  return values.map((value, i) => {
    const p = solutions[0][i];
    if (p === 0 || solutions.some((s) => s[i] !== p)) return null;
    const bonus = round2(p * step);
    return { base: round2(value - bonus), bonus };
  });
}

/**
 * 마스터리 정보가 없는 아이템(비활성 프리셋)의 잠재·에디셔널 포인트 합계 역산
 * - 다른 프리셋·장착 목록의 같은 아이템과 기본값이 같다는 전제로 함께 계산
 * - 합계가 하나로 정해지지 않으면 undefined
 */
export function inferPotentialPoints({
  options,
  siblings,
  ...item
}: PotentialItem & {
  options: ItemOption[];
  siblings: PotentialVariant[];
}): number | undefined {
  const sameLines = (v: PotentialVariant) =>
    v.options.length === options.length &&
    v.options.every(
      (opt, i) =>
        compact(opt.option_name ?? "") ===
        compact(options[i].option_name ?? ""),
    );
  const result = solvePotentialMastery(item, [
    { options },
    ...siblings.filter(sameLines),
  ]);
  const sums = new Set(
    result?.solutions.map((s) => s.reduce((a, b) => a + b, 0)),
  );
  return sums.size === 1 ? [...sums][0] : undefined;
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

/**
 * 비활성 프리셋 아이템에 역산한 잠재·에디셔널 포인트를 채운 사본
 * - API가 활성 프리셋 아이템에만 mastery_info를 주는 문제 보완
 * - pool: 장착 목록 + 전체 프리셋 아이템 (같은 이름·슬롯·등급만 참고)
 */
export function withInferredMastery(
  item: CharacterItemEquipment,
  pool: CharacterItemEquipment[],
): CharacterItemEquipment {
  if (item.mastery_info) return item;
  const infer = (kind: PotentialKind) => {
    const { options, grade, point } = FIELDS[kind];
    if (!item[options]?.length) return 0;
    const siblings = pool
      .filter(
        (other) =>
          other !== item &&
          other.item_name === item.item_name &&
          other.item_equipment_slot_name === item.item_equipment_slot_name &&
          other[grade] === item[grade] &&
          other[options]?.length,
      )
      .map((other) => ({
        points: other.mastery_info?.[point],
        options: other[options],
      }));
    return (
      inferPotentialPoints({
        ...toPotentialItem(item, kind),
        options: item[options],
        siblings,
      }) ?? 0
    );
  };
  const potential = infer("potential");
  const additional = infer("additional");
  if (!potential && !additional) return item;
  // 잠재·에디셔널 외 포인트는 알 수 없어 0 — 화면에서 표시 생략됨
  return {
    ...item,
    mastery_info: {
      mastery_level: 0,
      mastery_exp: 0,
      base_option_point: 0,
      potential_option_point: potential,
      additional_option_point: 0,
      additional_potential_option_point: additional,
    },
  };
}
