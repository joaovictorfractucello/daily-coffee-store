// Sempre no horário de São Paulo: servidor (UTC) e navegador precisam desenhar o mesmo texto.
const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

// "01/12/2026 às 14:30"
export const formatOrderDateTime = (iso: string) =>
  dateTimeFormatter.format(new Date(iso)).replace(", ", " às ");

// "14:30"
export const formatOrderTime = (iso: string) =>
  timeFormatter.format(new Date(iso));
