function formatMoney(value, options = {}, scale = 2) {
  const units = BigInt(value ?? 0);
  const magnitude = units < 0n ? -units : units;
  const divisor = 10n ** BigInt(scale);
  const fraction = String(magnitude % divisor).padStart(scale, '0');
  const decimal = `${units < 0n ? '-' : ''}${magnitude / divisor}.${fraction}`;
  return new Intl.NumberFormat('es-AR', options).format(decimal);
}

module.exports = {formatMoney};
