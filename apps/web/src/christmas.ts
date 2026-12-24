// January belongs to the season that started the previous December.
export function christmasSeason(date: Date) {
  const month = date.getMonth();
  const day = date.getDate();
  if (month === 11 && day >= 15) return date.getFullYear();
  if (month === 0 && day <= 13) return date.getFullYear() - 1;
  return undefined;
}

const greetingKey = "organify.christmas-greeting-season";

export function shouldGreet(season?: number) {
  return (
    season !== undefined && localStorage.getItem(greetingKey) !== String(season)
  );
}

export function rememberGreeting(season: number) {
  try {
    localStorage.setItem(greetingKey, String(season));
  } catch {
    // A full storage quota must not prevent the user from entering the app.
  }
}
