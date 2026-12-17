const CATEGORIES = [
  {
    code: 'FUEL',
    name: 'Fuel & Oil',
    glAccount: '6110',
    monthlyBudgetPhp: 180000,
    keywords: ['diesel', 'gasoline', 'unleaded', 'petrol', 'fuel', 'liters'],
  },
  {
    code: 'TOLLS_PARKING',
    name: 'Tolls & Parking',
    glAccount: '6120',
    monthlyBudgetPhp: 45000,
    keywords: ['toll', 'tollway', 'expressway', 'parking', 'rfid'],
  },
  {
    code: 'VEHICLE_MAINT',
    name: 'Vehicle Repairs & Maintenance',
    glAccount: '6130',
    monthlyBudgetPhp: 60000,
    keywords: [
      'tire',
      'tyre',
      'change oil',
      'oil filter',
      'brake',
      'battery',
      'vulcanizing',
      'auto supply',
      'car wash',
      'labor',
    ],
  },
  {
    code: 'TRANSPORT',
    name: 'Transportation & Ride-hailing',
    glAccount: '6140',
    monthlyBudgetPhp: 15000,
    keywords: ['taxi', 'grab', 'ride', 'fare', 'jeepney', 'ferry'],
  },
  {
    code: 'TRAVEL_LODGING',
    name: 'Travel & Lodging',
    glAccount: '6150',
    monthlyBudgetPhp: 30000,
    keywords: ['hotel', 'inn', 'lodging', 'airfare', 'flight', 'room'],
  },
  {
    code: 'MEALS_CLIENT',
    name: 'Representation & Client Meals',
    glAccount: '6210',
    monthlyBudgetPhp: 20000,
    keywords: ['client'],
  },
  {
    code: 'MEALS_STAFF',
    name: 'Staff Meals & Overtime',
    glAccount: '6220',
    monthlyBudgetPhp: 12000,
    keywords: ['meal', 'meals', 'food', 'carinderia', 'snacks', 'overtime'],
  },
  {
    code: 'OFFICE_SUPPLIES',
    name: 'Office Supplies',
    glAccount: '6310',
    monthlyBudgetPhp: 10000,
    keywords: [
      'bond paper',
      'ink',
      'toner',
      'stapler',
      'folder',
      'ballpen',
      'office supplies',
    ],
  },
  {
    code: 'UTILITIES',
    name: 'Utilities (Power, Water, Internet, Phone)',
    glAccount: '6320',
    monthlyBudgetPhp: 35000,
    keywords: [
      'electric',
      'water district',
      'internet',
      'fiber',
      'postpaid',
      'kwh',
    ],
  },
  {
    code: 'SOFTWARE',
    name: 'Software & Subscriptions',
    glAccount: '6330',
    monthlyBudgetPhp: 18000,
    keywords: ['subscription', 'saas', 'license', 'software', 'cloud'],
  },
  {
    code: 'COURIER',
    name: 'Postage & Courier',
    glAccount: '6350',
    monthlyBudgetPhp: 6000,
    keywords: ['courier', 'shipping', 'waybill', 'parcel', 'lbc'],
  },
  {
    code: 'REPAIRS_FACILITY',
    name: 'Office Repairs & Maintenance',
    glAccount: '6340',
    monthlyBudgetPhp: 8000,
    keywords: ['aircon', 'plumbing', 'electrician', 'repair'],
  },
  {
    code: 'PROFESSIONAL_FEES',
    name: 'Professional Fees',
    glAccount: '6410',
    monthlyBudgetPhp: 25000,
    keywords: ['legal', 'audit', 'consultancy', 'notarial', 'professional fee'],
  },
  {
    code: 'GOVT_FEES',
    name: 'Taxes, Licenses & Government Fees',
    glAccount: '6420',
    monthlyBudgetPhp: 10000,
    keywords: [
      'lto',
      'registration',
      'permit',
      'bir',
      'sss',
      'philhealth',
      'pag-ibig',
      'barangay',
    ],
  },
  {
    code: 'OTHER',
    name: 'Uncategorized',
    glAccount: '6990',
    monthlyBudgetPhp: 0,
    keywords: [],
  },
];
const VENDOR_RULES = [
  { pattern: 'petroluz', category: 'FUEL' },
  {
    pattern:
      'northbound tollways|easytrip|autosweep|skyway|nlex|slex|tplex|cavitex',
    category: 'TOLLS_PARKING',
  },
  { pattern: 'water district|electric coop|meralco', category: 'UTILITIES' },
];
function categoryByCode(code) {
  return (
    CATEGORIES.find((c) => c.code === String(code).trim().toUpperCase()) ?? null
  );
}
function resolveCategory({ aiCategory, vendorName = '', text = '' }) {
  const rule = VENDOR_RULES.find((r) =>
    new RegExp(r.pattern, 'i').test(vendorName),
  );
  if (rule) return { code: rule.category, source: 'vendor_rule' };
  const ai = categoryByCode(String(aiCategory).trim().replace(/[ -]+/g, '_'));
  if (ai && ai.code !== 'OTHER') return { code: ai.code, source: 'ai' };
  const hit = CATEGORIES.find((c) =>
    c.keywords.some((k) =>
      new RegExp('\\b' + k + '\\b', 'i').test(vendorName + ' ' + text),
    ),
  );
  return hit
    ? { code: hit.code, source: 'keyword' }
    : { code: 'OTHER', source: 'fallback' };
}
// @exports CATEGORIES, VENDOR_RULES, categoryByCode, resolveCategory
