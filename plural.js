// Склонение существительного после числа: 1 кормление, 2 кормления, 5 кормлений.
export function plural(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function formatAge(birthDateStr) {
  if (!birthDateStr) return '';
  let birthYear, birthMonth, birthDay;
  const str = String(birthDateStr).trim();
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    birthYear = parseInt(match[1], 10);
    birthMonth = parseInt(match[2], 10) - 1;
    birthDay = parseInt(match[3], 10);
  } else {
    const birth = new Date(str);
    if (isNaN(birth.getTime())) return '';
    birthYear = birth.getFullYear();
    birthMonth = birth.getMonth();
    birthDay = birth.getDate();
  }
  const now = new Date();
  let years = now.getFullYear() - birthYear;
  let months = now.getMonth() - birthMonth;
  if (now.getDate() < birthDay) {
    months--;
  }
  if (months < 0) {
    years--;
    months += 12;
  }
  if (years < 0) return '';
  if (years === 0 && months === 0) return 'меньше месяца';
  if (years === 0) {
    return `${months} ${plural(months, 'месяц', 'месяца', 'месяцев')}`;
  }
  if (months === 0) {
    return `${years} ${plural(years, 'год', 'года', 'лет')}`;
  }
  return `${years} ${plural(years, 'год', 'года', 'лет')} ${months} мес.`;
}

