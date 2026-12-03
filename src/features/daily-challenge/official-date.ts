import "server-only";

const officialCalendar = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Sao_Paulo",
});

export function officialToday() {
  return officialCalendar.format(new Date());
}

