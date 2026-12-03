import { CharacterItemEquipment } from "../model/types";
import {
  formatMasteryValue,
  resolveItemMastery,
} from "../lib/mastery/resolvePotentialMastery";
import { ItemOptionSection } from "./ItemOptionSection";

interface Props {
  item: CharacterItemEquipment;
}

export const ItemAdditionalPotential = ({ item }: Props) => {
  const options = item.item_additional_potential_option ?? [];
  // 마스터리 대상 장비 중 확률표 데이터가 있는 슬롯(현재 무기·한벌옷)만 줄별 보너스 표기
  const bonuses = resolveItemMastery(item, "additional");

  return (
    <ItemOptionSection
      title="에디셔널 잠재능력"
      options={options.map((opt, i) => {
        const bonus = bonuses[i];
        return bonus
          ? {
              ...opt,
              option_value: formatMasteryValue(bonus, opt.option_value),
            }
          : opt;
      })}
      grade={item.item_additional_potential_option_grade}
      masteryPoint={item.mastery_info?.additional_potential_option_point}
      withGradeBadge
    />
  );
};
