export const SOL_TICKER = "SOL";

/** SOL is the app's only crypto asset; common SOL/USD spellings normalize to one ticker. */
export function normalizeAsset(value: string): string {
  const ticker = value.trim().toUpperCase();
  return ticker === "SOL-USD" || ticker === "SOLUSD" ? SOL_TICKER : ticker;
}

export function isSol(ticker: string): boolean {
  return normalizeAsset(ticker) === SOL_TICKER;
}

export function validAssetTicker(value: string): boolean {
  const ticker = normalizeAsset(value);
  return ticker === SOL_TICKER || /^[A-Z.]{1,6}$/.test(ticker);
}

export function unitFor(ticker: string): string {
  return isSol(ticker) ? "SOL" : "shares";
}

export function formatQuantity(ticker: string, quantity: number): string {
  const digits = isSol(ticker) ? 6 : 4;
  return String(Number(quantity.toFixed(digits)));
}
