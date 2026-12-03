/**
 * Клиентский калькулятор норм питания и воды питомца (стандарты FEDIAF / NRC).
 *
 * Зеркало серверного feeding_calc.py и water_calc.py.
 * Работает полностью на клиенте без сети и без задержек.
 */

const SENIOR_AGE_YEARS = 7;
const GROWTH_PEAK_UNTIL_MONTHS = 3.5;
const GROWTH_RAMP_END_MONTHS = 4.5;
const GROWTH_ENDS_MONTHS = 12;

const ADULT_COEFFICIENTS = {
  cat: {
    low:    { true: 1.0, false: 1.2 },
    normal: { true: 1.2, false: 1.3 },
    high:   { true: 1.4, false: 1.5 },
  },
  dog: {
    low:    { true: 1.2, false: 1.4 },
    normal: { true: 1.4, false: 1.5 },
    high:   { true: 1.6, false: 1.7 },
  },
};

const SENIOR_COEFFICIENTS = {
  cat: { low: 1.0, normal: 1.1, high: 1.2 },
  dog: { low: 1.2, normal: 1.3, high: 1.4 },
};

const GROWTH_PEAK = { cat: 2.5, dog: 3.0 };
const GROWTH_AFTER_PEAK = { cat: 2.0, dog: 2.0 };

function interpolate(x, x0, y0, x1, y1) {
  if (x1 === x0) return y1;
  return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
}

/**
 * Рассчитывает возраст в месяцах по дате рождения.
 */
export function calculateAgeMonths(birthDateStr, today = new Date()) {
  if (!birthDateStr) return null;
  const birth = new Date(birthDateStr);
  if (isNaN(birth.getTime())) return null;

  let months = (today.getFullYear() - birth.getFullYear()) * 12 + (today.getMonth() - birth.getMonth());
  if (today.getDate() < birth.getDate()) {
    months -= 1;
  }
  return Math.max(0, months);
}

/**
 * Определяет жизненную стадию: kitten_puppy, young, adult, senior.
 */
export function resolveLifeStage(birthDateStr, today = new Date()) {
  const months = calculateAgeMonths(birthDateStr, today);
  if (months === null) return 'adult';
  if (months < 4) return 'kitten_puppy';
  if (months < 12) return 'young';
  if (months >= SENIOR_AGE_YEARS * 12) return 'senior';
  return 'adult';
}

/**
 * Базовый обмен веществ (Resting Energy Requirement): 70 * weight ^ 0.75
 */
export function calculateRer(weightKg) {
  if (!weightKg || weightKg <= 0) return 0;
  return 70 * Math.pow(weightKg, 0.75);
}

/**
 * Расчёт суточной нормы питания и воды.
 */
export function calculateNorm({
  species = 'cat',
  weightKg = null,
  birthDate = null,
  isNeutered = false,
  activityLevel = 'normal',
  weightGoal = 'maintain',
  targetWeightKg = null,
}) {
  const sp = species === 'dog' ? 'dog' : 'cat';
  const weight = parseFloat(weightKg);
  if (!weight || weight <= 0) {
    return null;
  }

  const ageMonths = calculateAgeMonths(birthDate);
  const stage = resolveLifeStage(birthDate);
  const neutered = Boolean(isNeutered);
  const act = ['low', 'normal', 'high'].includes(activityLevel) ? activityLevel : 'normal';

  // Взрослый коэффициент
  const adultCoeff = ADULT_COEFFICIENTS[sp][act][neutered];

  let coefficient = adultCoeff;
  let statusNote = '';

  if (stage === 'kitten_puppy' || stage === 'young') {
    const age = ageMonths !== null ? ageMonths : (stage === 'kitten_puppy' ? 3 : 8);
    const peak = GROWTH_PEAK[sp];
    if (age <= GROWTH_PEAK_UNTIL_MONTHS) {
      coefficient = peak;
    } else if (age < GROWTH_RAMP_END_MONTHS) {
      coefficient = interpolate(age, GROWTH_PEAK_UNTIL_MONTHS, peak, GROWTH_RAMP_END_MONTHS, GROWTH_AFTER_PEAK[sp]);
    } else if (age >= GROWTH_ENDS_MONTHS) {
      coefficient = adultCoeff;
    } else {
      coefficient = interpolate(age, GROWTH_RAMP_END_MONTHS, GROWTH_AFTER_PEAK[sp], GROWTH_ENDS_MONTHS, adultCoeff);
    }
    statusNote = sp === 'cat'
      ? (stage === 'kitten_puppy' ? 'Растущий котёнок (интенсивный рост)' : 'Подросток (формирование мускулатуры)')
      : (stage === 'kitten_puppy' ? 'Растущий щенок (интенсивный рост)' : 'Подросток (формирование мускулатуры)');
  } else if (stage === 'senior') {
    coefficient = SENIOR_COEFFICIENTS[sp][act];
    statusNote = 'Сеньор (7+ лет, бережный обмен веществ)';
  } else {
    statusNote = neutered
      ? 'Стерилизован (потребность в калориях скорректирована)'
      : (act === 'high' ? 'Высокая активность' : 'Взрослый питомец');
  }

  // Расчёт калорий (DER)
  // При похудении/наборе с заданным целевым весом считаем от целевого
  let calcWeight = weight;
  const target = parseFloat(targetWeightKg);
  if (stage === 'adult' || stage === 'senior') {
    if (weightGoal === 'loss') {
      if (target && target > 0 && target < weight) {
        calcWeight = target;
      } else {
        coefficient = (sp === 'cat' ? 0.9 : 1.0);
      }
      statusNote += statusNote ? ' · Похудение' : 'Цель: похудение';
    } else if (weightGoal === 'gain') {
      if (target && target > 0 && target > weight) {
        calcWeight = target;
      } else {
        coefficient = (sp === 'cat' ? 1.5 : 1.6);
      }
      statusNote += statusNote ? ' · Набор массы' : 'Цель: набор массы';
    }
  }

  const rer = calculateRer(calcWeight);
  const derKcal = Math.round(rer * coefficient);

  // Ориентир корма
  // Сухой корм ~380 ккал / 100г -> der / 3.8
  // Влажный корм ~85 ккал / 100г -> der / 0.85
  const dryGrams = Math.round(derKcal / 3.8);
  const wetGrams = Math.round(derKcal / 0.85);

  // Вода (мл в день):
  // Кошки: 40-50 мл/кг (котята 40-60, сеньоры 30-40)
  // Собаки: 50-70 мл/кг
  let waterLowPerKg = 40;
  let waterHighPerKg = 50;

  if (sp === 'dog') {
    waterLowPerKg = 50;
    waterHighPerKg = 70;
  } else {
    if (stage === 'kitten_puppy' || stage === 'young') {
      waterLowPerKg = 40;
      waterHighPerKg = 60;
    } else if (stage === 'senior') {
      waterLowPerKg = 30;
      waterHighPerKg = 40;
    }
  }

  // Вода всегда считается от фактической массы тела
  const waterMinMl = Math.round((waterLowPerKg * weight) / 10) * 10;
  const waterMaxMl = Math.round((waterHighPerKg * weight) / 10) * 10;

  // Рекомендованное количество кормлений в день
  let recommendedFeedings = 2;
  if (stage === 'kitten_puppy') {
    recommendedFeedings = 4;
  } else if (stage === 'young') {
    recommendedFeedings = 3;
  } else if (stage === 'senior') {
    recommendedFeedings = 3;
  }

  return {
    species: sp,
    weightKg: weight,
    stage,
    derKcal,
    waterMinMl,
    waterMaxMl,
    dryGrams,
    wetGrams,
    recommendedFeedings,
    statusNote,
    coefficient: Number(coefficient.toFixed(2)),
  };
}
