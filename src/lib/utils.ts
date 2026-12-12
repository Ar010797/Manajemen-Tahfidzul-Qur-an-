import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function isMtsHalaqoh(halaqohName?: string | null): boolean {
  if (!halaqohName) return false;
  const name = halaqohName.trim();
  if (!name) return false;
  if (/m\.?ts|tsanawiyah|\bsmp\b/i.test(name)) return true;
  if (/\b(?:sd|sdit|mi)\b/i.test(name)) return false;
  return (
    /\b(?:vii|viii|ix)(?:\b|[-\s]?[a-f]\b)/i.test(name) ||
    /(?:^|[\s\-/(])(?:7|8|9)(?=$|[\s\-/.)]|[a-z](?=$|[\s\-/.)]))/i.test(name)
  );
}

