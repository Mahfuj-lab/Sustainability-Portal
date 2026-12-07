// ============================================================
// HR EMPLOYEE FIELD VISIBILITY & PRIVACY CONTROL
// Configured by SUPER_ADMIN in Settings; enforced in HR -> Total Manpower (dossier, directory columns, export list).
// Firestore: system_settings/hr_field_visibility        localStorage: hr_field_visibility_config
// Hiding a field only stops it from being rendered / exported — the data stays stored, so switching it back to Show reveals it at once.
// ============================================================
export type HrFieldKey = 'currentSalary' | 'nid' | 'tin' | 'bankAccount' | 'mobileAccount' | 'mobile' | 'emergencyPhone' | 'address' | 'bloodEducation';
export type HrFieldVisibility = Record<HrFieldKey, boolean>;

export const HR_FIELD_VISIBILITY_COLLECTION = 'system_settings';
export const HR_FIELD_VISIBILITY_DOC = 'hr_field_visibility';
export const HR_FIELD_VISIBILITY_PATH = `${HR_FIELD_VISIBILITY_COLLECTION}/${HR_FIELD_VISIBILITY_DOC}`;
export const HR_FIELD_VISIBILITY_KEY = 'hr_field_visibility_config';
export const HR_FIELD_VISIBILITY_EVENT = 'hr-field-visibility-changed';

export const HR_FIELD_META: { key: HrFieldKey; label: string; hint: string; sensitive: boolean }[] = [
  { key: 'currentSalary', label: 'Current Salary', hint: 'Pay data; also hides pay-related extra HRMS columns.', sensitive: true },
  { key: 'nid', label: 'National ID (NID)', hint: 'Government identity number.', sensitive: true },
  { key: 'tin', label: 'TIN Number', hint: 'Tax identification number.', sensitive: true },
  { key: 'bankAccount', label: 'Bank Account No', hint: 'Salary bank account number.', sensitive: true },
  { key: 'mobileAccount', label: 'Mobile A/C No', hint: 'bKash / Nagad / Rocket wallet number.', sensitive: true },
  { key: 'mobile', label: 'Mobile / Phone Number', hint: 'Personal phone number.', sensitive: false },
  { key: 'emergencyPhone', label: 'Emergency Phone', hint: 'Emergency contact number.', sensitive: false },
  { key: 'address', label: 'Present / Permanent Address', hint: 'Home addresses.', sensitive: true },
  { key: 'bloodEducation', label: 'Blood Group & Education', hint: 'Blood group and education qualification.', sensitive: false },
];

export const DEFAULT_HR_FIELD_VISIBILITY: HrFieldVisibility = {
  currentSalary: false, nid: false, tin: false, bankAccount: false, mobileAccount: false,
  mobile: true, emergencyPhone: true, address: false, bloodEducation: true,
};

/** Unknown / missing keys fall back to their default, so a partly saved document never exposes a sensitive field. */
export const normalizeHrFieldVisibility = (raw: unknown): HrFieldVisibility => {
  const src = raw && typeof raw === 'object' ? (((raw as any).data && typeof (raw as any).data === 'object') ? (raw as any).data : raw) as Record<string, unknown> : {};
  const out = { ...DEFAULT_HR_FIELD_VISIBILITY };
  (Object.keys(out) as HrFieldKey[]).forEach(k => { if (typeof src[k] === 'boolean') out[k] = src[k] as boolean; });
  return out;
};

export const readLocalHrFieldVisibility = (): HrFieldVisibility => {
  try {
    const s = localStorage.getItem(HR_FIELD_VISIBILITY_KEY);
    return normalizeHrFieldVisibility(s ? JSON.parse(s) : null);
  } catch { return { ...DEFAULT_HR_FIELD_VISIBILITY }; }
};

/** Writes the device copy and tells every mounted Total Manpower view to re-render at once. */
export const writeLocalHrFieldVisibility = (v: HrFieldVisibility): boolean => {
  let ok = true;
  try { localStorage.setItem(HR_FIELD_VISIBILITY_KEY, JSON.stringify(v)); } catch (error) { ok = false; console.error('Could not store the HR field visibility on this device.', error); }
  try { window.dispatchEvent(new CustomEvent(HR_FIELD_VISIBILITY_EVENT, { detail: v })); } catch { /* non-browser */ }
  return ok;
};
