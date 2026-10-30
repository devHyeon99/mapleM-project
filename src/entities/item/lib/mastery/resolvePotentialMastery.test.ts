import { describe, expect, it } from "vitest";
import {
  formatMasteryValue,
  inferPotentialPoints,
  resolvePotentialMastery,
} from "./resolvePotentialMastery";

const opts = (...lines: [string, string][]) =>
  lines.map(([option_name, option_value], i) => ({
    option_no: i + 1,
    option_name,
    option_value,
  }));

const weapon200 = {
  kind: "potential" as const,
  itemName: "아케인셰이드 가즈",
  slotName: "무기",
  level: 200,
  grade: "레전더리",
};

describe("resolvePotentialMastery", () => {
  it("유효 수치에서 벗어난 만큼을 해당 줄의 보너스로 확정한다", () => {
    expect(
      resolvePotentialMastery({
        ...weapon200,
        points: 3,
        options: opts(
          ["물리 대미지", "22.7%"], // 20.7 + 1포인트
          ["마법 대미지", "20.94%"], // 16.94 + 2포인트
          ["명중률", "7.2%"],
        ),
      }),
    ).toEqual([{ base: 20.7, bonus: 2 }, { base: 16.94, bonus: 4 }, null]);
  });

  it("숫자 잠재등급도 같은 등급으로 처리한다", () => {
    expect(
      resolvePotentialMastery({
        ...weapon200,
        grade: "4",
        points: 1,
        options: opts(["물리 대미지", "22.7%"]),
      }),
    ).toEqual([{ base: 20.7, bonus: 2 }]);
  });

  it("200제 무기는 180제에서 전승된 잠재 수치도 역산한다", () => {
    // 19.78 = 180제 첫 줄 17.78 + 1포인트 (200제 표에는 성립하는 값 없음)
    expect(
      resolvePotentialMastery({
        ...weapon200,
        points: 1,
        options: opts(
          ["물리 대미지", "19.78%"],
          ["물리 대미지", "16.10%"],
          ["물리 대미지", "12.74%"],
        ),
      }),
    ).toEqual([{ base: 17.78, bonus: 2 }, null, null]);
  });

  it("제네시스 무기는 전승 수치를 인정하지 않는다", () => {
    expect(
      resolvePotentialMastery({
        ...weapon200,
        itemName: "제네시스 가즈",
        points: 1,
        options: opts(
          ["물리 대미지", "19.78%"],
          ["물리 대미지", "16.10%"],
          ["물리 대미지", "12.74%"],
        ),
      }),
    ).toEqual([null, null, null]);
  });

  it("마스터리 대상(앱솔랩스·아케인셰이드·제네시스)이 아니면 역산하지 않는다", () => {
    expect(
      resolvePotentialMastery({
        ...weapon200,
        itemName: "파프니르 페니텐시아",
        points: 1,
        options: opts(["물리 대미지", "22.7%"]),
      }),
    ).toEqual([null]);
  });

  it("에디셔널은 % 옵션에만 보너스를 준다", () => {
    const additional = { ...weapon200, kind: "additional" as const };
    // 17.5 = 15.5 + 1포인트, 최대 HP는 고정 수치라 대상 아님
    expect(
      resolvePotentialMastery({
        ...additional,
        points: 1,
        options: opts(
          ["물리 대미지", "17.5%"],
          ["최대 HP", "12441"],
          ["물리 대미지", "9.9%"],
        ),
      }),
    ).toEqual([{ base: 15.5, bonus: 2 }, null, null]);
    // 고정 수치 줄에 보너스가 붙은 것처럼 보이는 값은 성립하지 않음
    expect(
      resolvePotentialMastery({
        ...additional,
        points: 1,
        options: opts(["물리 대미지", "15.5%"], ["최대 HP", "12443"]),
      }),
    ).toEqual([null, null]);
  });

  it("한 줄에 최대 2포인트까지만 분배한다", () => {
    // 첫째 줄 12.4 + 3포인트 / 셋째 줄 14.4 + 1포인트 분배는 줄당 상한 초과라 제외
    expect(
      resolvePotentialMastery({
        ...weapon200,
        kind: "additional",
        points: 6,
        options: opts(
          ["마법 대미지", "18.40%"],
          ["마법 대미지", "10.30%"],
          ["마법 대미지", "16.40%"],
        ),
      }),
    ).toEqual([
      { base: 14.4, bonus: 4 },
      { base: 6.3, bonus: 4 },
      { base: 12.4, bonus: 4 },
    ]);
  });

  it("분배가 여러 가지로 성립하면 줄을 확정하지 않는다", () => {
    // 명중률 6.3 / 6.9는 각각 기본값이거나 4.3 / 4.9 + 1포인트일 수 있음
    expect(
      resolvePotentialMastery({
        ...weapon200,
        points: 1,
        options: opts(
          ["물리 대미지", "20.7%"],
          ["명중률", "6.3%"],
          ["명중률", "6.9%"],
        ),
      }),
    ).toEqual([null, null, null]);
  });

  it("데이터가 없거나 포인트가 없거나 성립하는 분배가 없으면 null을 준다", () => {
    const options = opts(["물리 대미지", "22.7%"]);
    const base = { ...weapon200, points: 1, options };
    expect(resolvePotentialMastery({ ...base, slotName: "모자" })).toEqual([
      null,
    ]);
    expect(resolvePotentialMastery({ ...base, level: 150 })).toEqual([null]);
    expect(resolvePotentialMastery({ ...base, points: 0 })).toEqual([null]);
    expect(resolvePotentialMastery({ ...base, points: 5 })).toEqual([null]);
  });
});

describe("inferPotentialPoints", () => {
  const dmg = (...values: string[]) =>
    opts(...values.map((v) => ["물리 대미지", v] as [string, string]));

  it("다른 프리셋의 같은 아이템과 기본값을 맞춰 포인트 합계를 역산한다", () => {
    // 기본값 17.78 / 16.10 / 12.74 — 활성 프리셋은 1포인트(첫 줄)
    const siblings = [
      { points: 1, options: dmg("19.78%", "16.10%", "12.74%") },
    ];
    expect(
      inferPotentialPoints({
        ...weapon200,
        options: dmg("19.78%", "18.10%", "14.74%"),
        siblings,
      }),
    ).toBe(3);
  });

  it("활성 프리셋보다 적게 투자한 경우도 역산한다", () => {
    // 기본값 17.78 / 16.10 / 12.74 — 활성 프리셋은 3포인트(첫 줄 2·둘째 줄 1)
    const siblings = [
      { points: 3, options: dmg("21.78%", "18.10%", "12.74%") },
    ];
    expect(
      inferPotentialPoints({
        ...weapon200,
        options: dmg("19.78%", "16.10%", "12.74%"),
        siblings,
      }),
    ).toBe(1);
  });

  it("참고할 아이템이 없어 합계가 갈리면 undefined", () => {
    expect(
      inferPotentialPoints({
        ...weapon200,
        options: dmg("19.78%", "18.10%", "14.74%"),
        siblings: [],
      }),
    ).toBeUndefined();
  });
});

describe("formatMasteryValue", () => {
  it("최종값(기본값+보너스) 형식으로 표기한다", () => {
    expect(formatMasteryValue({ base: 20.7, bonus: 2 }, "22.70%")).toBe(
      "22.7%(20.7%+2%)",
    );
  });
});
