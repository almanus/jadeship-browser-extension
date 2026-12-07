/** Approximate size conversions. Always double-check the seller's own size chart. */
export const SHOE_ROWS = [
  // EU, US men, US women, UK, foot length cm (≈ CN 码 / 10)
  { eu: '36', usM: '4', usW: '5.5', uk: '3.5', cm: '22.5' },
  { eu: '37', usM: '5', usW: '6.5', uk: '4.5', cm: '23' },
  { eu: '38', usM: '5.5', usW: '7', uk: '5', cm: '24' },
  { eu: '39', usM: '6.5', usW: '8', uk: '6', cm: '24.5' },
  { eu: '40', usM: '7', usW: '8.5', uk: '6.5', cm: '25' },
  { eu: '41', usM: '8', usW: '9.5', uk: '7', cm: '25.5' },
  { eu: '42', usM: '8.5', usW: '10', uk: '8', cm: '26.5' },
  { eu: '43', usM: '9.5', usW: '11', uk: '9', cm: '27' },
  { eu: '44', usM: '10', usW: '11.5', uk: '9.5', cm: '27.5' },
  { eu: '45', usM: '11', usW: '12.5', uk: '10.5', cm: '28.5' },
  { eu: '46', usM: '12', usW: '13.5', uk: '11.5', cm: '29' },
];

export const CLOTHES_ROWS = [
  // Chinese tag runs ~1 size smaller than Western. Chest = body measurement in cm.
  { cn: 'S', west: 'XS', chest: '84–88', eu: '44' },
  { cn: 'M', west: 'S', chest: '88–92', eu: '46' },
  { cn: 'L', west: 'M', chest: '92–96', eu: '48' },
  { cn: 'XL', west: 'L', chest: '96–100', eu: '50' },
  { cn: '2XL', west: 'XL', chest: '100–106', eu: '52' },
  { cn: '3XL', west: 'XXL', chest: '106–112', eu: '54' },
  { cn: '4XL', west: '3XL', chest: '112–118', eu: '56' },
  { cn: '5XL', west: '4XL', chest: '118–124', eu: '58' },
];
