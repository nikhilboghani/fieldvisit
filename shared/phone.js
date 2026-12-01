const extension = /(?:;ext=|ext\.?|x)\s*(?=\d+\s*$)/i;
const format = /^(\+?[\d(). /-]+)(?:\s*#\s*(\d{1,8}))?$/;

export const phoneHint = "Use 7–15 digits. Add a country code for international calls and # before an extension.";

export function phoneInput(value) {
  return value.replace(/^\s*tel:/i, "").replace(extension, "#")
    .replace(/[^\d+(). /#-]/g, "").replace(/(?!^)\+/g, "");
}

function phoneParts(value) {
  const match = format.exec(value.trim().replace(extension, "#"));
  if (!match) return;
  const main = match[1];
  const digits = main.replace(/\D/g, "");
  const international = main.startsWith("+") || digits.startsWith("00");
  return { international, digits: main.startsWith("+") ? digits : digits.replace(/^00/, ""), extension: match[2] };
}

export function phoneProblem(value) {
  if (!value.trim()) return "";
  const parts = phoneParts(value);
  if (!parts || parts.digits.length < 7 || parts.digits.length > 15 ||
      (parts.international && parts.digits.startsWith("0"))) {
    return "Enter a valid phone number with 7–15 digits and an optional extension of up to 8 digits.";
  }
  return "";
}

export function phoneHref(value) {
  const parts = phoneParts(value);
  if (!parts?.digits) return undefined;
  return `tel:${parts.international ? "+" : ""}${parts.digits}${parts.extension ? `;ext=${parts.extension}` : ""}`;
}
