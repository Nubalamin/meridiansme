export const LOAN_MIN_GHS = 20000;
export const LOAN_MAX_GHS = 500000;
export const MAX_FILE_SIZE_MB = 5;
export const CONSENT_VERSION = 'v2.1 (Nov 2026 - Act 843)';

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function validateLoanAmount(amount: number): ValidationResult {
  if (!Number.isFinite(amount) || amount < LOAN_MIN_GHS || amount > LOAN_MAX_GHS) {
    return {
      valid: false,
      error: 'Amount must be between GHS 20,000 and 500,000',
    };
  }
  return { valid: true };
}

export function validateGhanaCard(card: string): ValidationResult {
  const trimmed = card.trim().toUpperCase();
  const pattern = /^GHA-\d{9}-\d$/;
  if (!pattern.test(trimmed)) {
    return {
      valid: false,
      error: 'Ghana Card must look like GHA-123456789-0',
    };
  }
  return { valid: true };
}

export function validateRegistrationNo(regNo: string): ValidationResult {
  const trimmed = regNo.trim().toUpperCase();
  const pattern = /^BN-\d{4}-\d{5}$/;
  if (!pattern.test(trimmed)) {
    return {
      valid: false,
      error: 'Format looks wrong. Example: BN-2019-48213',
    };
  }
  return { valid: true };
}

export function validateTin(tin: string | null | undefined): ValidationResult {
  if (!tin || tin.trim() === '') {
    return { valid: true };
  }
  const trimmed = tin.trim().toUpperCase();
  const pattern = /^[A-Z0-9]{11}$/;
  if (!pattern.test(trimmed)) {
    return {
      valid: false,
      error: 'TIN must be 11 letters or digits if provided',
    };
  }
  return { valid: true };
}

export function validatePassword(password: string): ValidationResult {
  if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return {
      valid: false,
      error: 'Password must have at least 10 characters, with a letter and a number.',
    };
  }
  return { valid: true };
}

export function validateFileUpload(
  fileName: string,
  fileSizeBytes: number,
  allowCsv = false
): ValidationResult {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  const allowed = allowCsv ? ['pdf', 'jpg', 'jpeg', 'png', 'csv'] : ['pdf', 'jpg', 'jpeg', 'png'];
  if (!allowed.includes(ext)) {
    return {
      valid: false,
      error: allowCsv
        ? 'This file type is not accepted. Allowed: PDF, JPG, PNG, CSV'
        : 'Files must be PDF, JPG or PNG, up to 5 MB.',
    };
  }
  const sizeMb = fileSizeBytes / (1024 * 1024);
  if (sizeMb > MAX_FILE_SIZE_MB) {
    return {
      valid: false,
      error: 'File exceeds the 5 MB size limit.',
    };
  }
  return { valid: true };
}

export function maskGhanaCard(card: string): string {
  const trimmed = card.trim();
  if (trimmed.length < 6) return 'GHA-*********';
  return `${trimmed.slice(0, 6)}*****${trimmed.slice(-2)}`;
}

export function maskTin(tin: string | null | undefined): string {
  if (!tin) return 'Not provided';
  const trimmed = tin.trim();
  if (trimmed.length < 4) return '***********';
  return `${trimmed.slice(0, 3)}******${trimmed.slice(-2)}`;
}

export function hashDemoPassword(raw: string): string {
  // Deterministic non-reversible demo hash for prototype storage (passwords never stored in readable form)
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `h_${(hash >>> 0).toString(16)}`;
}
