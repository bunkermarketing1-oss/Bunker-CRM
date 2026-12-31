import { parsePhoneNumber, isValidPhoneNumber, type CountryCode } from "libphonenumber-js";

export const DEFAULT_PHONE_COUNTRY: CountryCode =
  (process.env.DEFAULT_PHONE_COUNTRY as CountryCode) || "US";

export interface PhoneValidationResult {
  isValid: boolean;
  normalized: string | null; // E.164 format (+14697783339)
  formatted: string | null;  // International readable format (+1 469 778 3339)
  country?: string;
  error: string | null;
}

/**
 * Validates and normalizes international telephone numbers to E.164.
 * If no international '+' prefix is provided, uses DEFAULT_PHONE_COUNTRY (default US).
 */
export function validateAndNormalizePhone(
  rawPhone?: string | null,
  defaultCountry: CountryCode = DEFAULT_PHONE_COUNTRY
): PhoneValidationResult {
  if (!rawPhone || typeof rawPhone !== "string" || rawPhone.trim() === "") {
    return {
      isValid: true,
      normalized: null,
      formatted: null,
      error: null,
    };
  }

  const cleaned = rawPhone.trim();

  try {
    // If user provided a '+' or national number
    if (!isValidPhoneNumber(cleaned, defaultCountry)) {
      return {
        isValid: false,
        normalized: null,
        formatted: null,
        error:
          "El número telefónico no es válido para su región. Incluya el prefijo internacional si corresponde (ej. +1 469 778 3339 o +57 300 123 4567).",
      };
    }

    const phoneNumber = parsePhoneNumber(cleaned, defaultCountry);

    return {
      isValid: true,
      normalized: phoneNumber.number, // E.164 (+14697783339)
      formatted: phoneNumber.formatInternational(), // +1 469 778 3339
      country: phoneNumber.country,
      error: null,
    };
  } catch {
    return {
      isValid: false,
      normalized: null,
      formatted: null,
      error:
        "Formato de teléfono no reconocido. Ingrese un número válido (ej. +1 469 778 3339 o +57 300 123 4567).",
    };
  }
}
