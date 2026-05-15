export function validatePriceRecord(record) {
  if (typeof record.provider !== 'string' || !record.provider) return false;
  if (typeof record.model !== 'string' || !record.model) return false;
  if (typeof record.inputPer1M !== 'number' || record.inputPer1M < 0) return false;
  if (typeof record.outputPer1M !== 'number' || record.outputPer1M < 0) return false;
  return true;
}

export function validatePricesPayload(payload) {
  if (!payload || typeof payload.updatedAt !== 'string') return false;
  if (!Array.isArray(payload.models)) return false;
  return payload.models.every(validatePriceRecord);
}
