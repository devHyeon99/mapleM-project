import { describe, expect, it } from "vitest";
import {
  formatMasteryValue,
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

  it("한벌옷도 잠재·에디셔널 줄별 보너스를 역산한다", () => {
    const overall200 = {
      ...weapon200,
      itemName: "아케인셰이드 나이트슈트",
      slotName: "한벌옷",
    };
    // 12.8 = 10.8 + 1포인트
    expect(
      resolvePotentialMastery({
        ...overall200,
        points: 1,
        options: opts(
          ["보스 방어력", "12.8%"],
          ["최대 HP", "16589"],
          ["최대 MP", "5962"],
        ),
      }),
    ).toEqual([{ base: 10.8, bonus: 2 }, null, null]);
    // 16 = 14 + 1포인트
    expect(
      resolvePotentialMastery({
        ...overall200,
        kind: "additional",
        points: 1,
        options: opts(
          ["보스 공격력", "16%"],
          ["최대 HP", "12441"],
          ["치명타 저항", "7.3%"],
        ),
      }),
    ).toEqual([{ base: 14, bonus: 2 }, null, null]);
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

  it("옵션·수치가 같은 줄끼리 자리만 바뀌는 분배는 앞 줄에 표기한다", () => {
    // 14.2는 기본값이거나 12.2 + 1포인트 — 둘째·셋째 줄 중 어디든 결과가 같음
    expect(
      resolvePotentialMastery({
        kind: "potential",
        itemName: "앱솔랩스 시프슈트",
        slotName: "한벌옷",
        level: 180,
        grade: "레전더리",
        points: 1,
        options: opts(
          ["아이템 드롭률", "13.2%"],
          ["아이템 드롭률", "14.2%"],
          ["아이템 드롭률", "14.2%"],
        ),
      }),
    ).toEqual([null, { base: 12.2, bonus: 2 }, null]);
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

describe("formatMasteryValue", () => {
  it("최종값(기본값+보너스) 형식으로 표기한다", () => {
    expect(formatMasteryValue({ base: 20.7, bonus: 2 }, "22.70%")).toBe(
      "22.7%(20.7%+2%)",
    );
  });
});
