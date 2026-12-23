// Match textarea.value.length on both sides, including pasted whitespace.
export const SHOT_DIRECTION_LIMIT = 16_000;

export function directionError(prompt: string) {
  if (prompt.length > SHOT_DIRECTION_LIMIT)
    return `Shorten your direction to ${SHOT_DIRECTION_LIMIT.toLocaleString("en-US")} characters or fewer.`;
  if (prompt.includes("\0")) return "Remove the null character from your direction.";
  if (!prompt.trim()) return "Add a description to continue.";
  return "";
}

export const LTX_LENGTH_ERROR = "LTX can read up to 1,023 text tokens. Shorten your direction and try again.";
