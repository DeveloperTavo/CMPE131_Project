// Turns phone numbers like "(408) 555-1234" into "+14085551234",
// the format text-message services need.
// - Empty input is fine: { phone: null, valid: true }
// - Something that isn't a phone number: { phone: null, valid: false }
export function normalizePhone(input: string): { phone: string | null; valid: boolean } {
  const trimmed = input.trim();
  if (!trimmed) return { phone: null, valid: true };

  const digits = trimmed.replace(/\D/g, ""); // keep only the numbers

  // Already has a country code, like +44 20 7946 0958
  if (trimmed.startsWith("+")) {
    return digits.length >= 8 && digits.length <= 15
      ? { phone: `+${digits}`, valid: true }
      : { phone: null, valid: false };
  }

  // US number without country code: (408) 555-1234
  if (digits.length === 10) return { phone: `+1${digits}`, valid: true };

  // US number starting with 1: 1-408-555-1234
  if (digits.length === 11 && digits.startsWith("1")) return { phone: `+${digits}`, valid: true };

  return { phone: null, valid: false };
}