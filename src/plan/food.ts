/**
 * The nutrition plan and the meal prep, word for word from the plan pages
 * Main (Numbers and plate), Prep (Weekly prep) and Fuel (Fuel and budget).
 * No imports, so anything can load it.
 */

export const NUMBERS = {
  eyebrow: '1 OF 5 · NUMBERS AND PLATE',
  title: 'Keep the thali. Change the proportions.',
  lead: 'A fat-loss plan for a man of 25–30 that stays Malvani: more prawns, chicken, eggs and usal, less rice, coconut and oil.',
  stats: [
    { big: '1,900–2,200', small: 'kcal a day to start', note: 'About 20% under maintenance. Never a bigger cut than 500 kcal.' },
    { big: '25–40 g', small: 'protein at each meal', note: 'Three or four meals a day, spaced 3–4 hours apart.' },
    { big: '0.5–0.7%', small: 'of body weight lost a week', note: 'Faster than 1% a week costs muscle.' },
  ],
  protein: {
    title: 'Daily protein by height',
    head: ['Height', 'Protein a day'],
    rows: [
      { cm: 165, g: '100–125 g' },
      { cm: 170, g: '105–135 g' },
      { cm: 175, g: '115–140 g' },
      { cm: 180, g: '120–150 g' },
      { cm: 185, g: '125–155 g' },
    ],
    foot: '1.6–2.0 g per kg of the weight that gives BMI 23 at your height.',
  },
  look: {
    title: 'What 25 g of protein looks like',
    rows: [
      { big: '120–130 g', small: 'raw prawns, peeled' },
      { big: 'About 4', small: 'eggs' },
      { big: '2½–3 katoris', small: 'matki or moong usal' },
    ],
    foot: 'Egg and usal figures are approximate.',
  },
  plate: {
    title: 'The plate',
    lines: [
      'Bhaji and koshimbir fill the biggest share.',
      'Prawns, chicken, eggs, paneer or usal, at double your usual portion.',
      'Rice as the one staple: ¾ katori, or a full katori on training days.',
    ],
  },
  more: {
    title: 'More of',
    lines: [
      'Tawa fry in 1 tsp oil',
      'Curd and frozen berries at breakfast',
      'Taak or kokum saar',
      'Curd, futane, boiled eggs as snacks',
    ],
  },
  less: {
    title: 'Less of',
    lines: [
      'Rice beyond one katori a meal',
      'Coconut in the vatan: use half',
      'Floating tarri and deep frying',
      'Farsan, vada pav, sugared chai',
    ],
  },
  foot: 'Figures are estimates, good to about ±15%. Adjust by 100–150 kcal after 2–3 weeks of weight and waist readings.',
};

export const PREP = {
  eyebrow: '4 OF 5 · WEEKLY PREP',
  title: 'About an hour of cooking a week.',
  lead: 'Appliances cook unattended while you work or study. Rice is the only staple. Times are estimates.',
  session: 'One 30–40 minute session a week',
  head: ['Task', 'Hands-on', 'Covers'],
  rows: [
    { id: 'chicken', task: '1 kg boneless chicken breast (or half breast, half thighs), vatan and onions into a pressure or slow cooker', on: '10 min', covers: '4 main meals' },
    { id: 'usal', task: 'Sprouted matki or moong usal, if there is time', on: '5 min', covers: 'Lunch sides' },
    { id: 'rice', task: 'Rice cooker, parboiled rice', on: '2 min', covers: '3 days' },
    { id: 'eggs', task: 'A dozen boiled eggs', on: '2 min', covers: 'Snacks' },
    { id: 'vatan', task: 'Vatan with half the coconut, frozen flat', on: 'Once a month', covers: 'Every curry that month' },
  ],
  prawns: {
    title: 'Prawn nights',
    lines: [
      '2 min: toss thawed prawns with Malvani masala and 1 tsp oil',
      '6–8 min: air fryer, or 4 min on a hot tawa',
      'Night before: move the prawns from freezer to fridge',
      '2 min: rice reheated with a splash of water',
    ],
  },
  fallbacks: {
    title: 'No-prep fallbacks',
    lines: [
      'Egg bhurji or egg curry',
      'Rotisserie chicken with your masala',
      'Dahi or Greek yogurt, roasted chana',
      'Frozen spinach or okra for a quick bhaji',
    ],
  },
  rice: {
    title: 'Rice rules',
    rows: [
      { big: '100 g', small: 'cooked rice in a 150 ml katori, about 130 kcal. Weigh yours once.' },
      { big: '1 hour', small: 'to cool and refrigerate cooked rice. Reheat until steaming.' },
      { big: 'Plate last', small: 'Prawns or chicken and bhaji go on first, then rice.' },
    ],
  },
  coffee: {
    big: '32 g',
    small: 'protein, 2 pm',
    title: 'Protein filter coffee',
    how: '2–3 tbsp filter coffee decoction, 1 cup cold milk, 1 scoop Gold Standard whey, ice, 1 tsp sugar if you like. Shake.',
    foot: 'Brew decoction every 2–3 days and keep it chilled. Last caffeine of the day.',
  },
  foot: 'Cooked chicken and usal keep 3–4 days chilled. Freeze half and move it to the fridge midweek. Busy week? Rotisserie chicken, Greek yogurt and rice packets cover it.',
};

export const FUEL = {
  eyebrow: '9 · FUEL AND BUDGET',
  title: 'Fix fibre. Cover vitamin D. $62 a week.',
  lead: 'What the research found missing from the plate, and the cheapest way to shop downtown.',
  fibre: {
    title: 'Fibre: from about 15 g to 30 g a day',
    now: 'Now ~15 g',
    target: 'Target 28–31 g',
    rows: [
      { what: 'Second katori of varan or daily usal', g: '+6.5 g' },
      { what: 'Flax or chia in the bowl', g: '+3 g' },
      { what: 'Roti or bhakri for one rice', g: '+2.5 g' },
      { what: 'Chana from 1 to 3 tbsp', g: '+3 g' },
      { what: 'A vegetable bhaji', g: '+3 g' },
    ],
    foot: 'Raise it over 1–2 weeks and drink more water. Adds about 150–250 kcal.',
  },
  vitaminD: {
    title: 'Vitamin D',
    lines: [
      'Chicago sun makes almost none from November to February.',
      '600 IU a day is the adult target; 4,000 IU the upper limit.',
      'Pick milk or yogurt with vitamin D on the label. Ask your doctor about a winter supplement.',
    ],
  },
  omega: {
    title: 'Omega-3',
    lines: [
      'Prawns carry little, now that fish is out.',
      '1 tbsp ground flax or chia a day gives the plant form.',
      'Ask your doctor whether fish oil makes sense for you.',
    ],
  },
  budget: [
    { big: '$8.85', small: 'a day' },
    { big: '$62', small: 'a week' },
    { big: '$270', small: 'a month' },
  ],
  shops: [
    { when: 'Weekly', where: 'Aldi River North, 30 W. Huron', buy: 'Milk or yogurt, eggs, chicken, prawns, berries, veg' },
    { when: 'Monthly', where: 'Costco', buy: 'Cod, bulk chicken, frozen berries, Gold Standard whey' },
    { when: 'Every 2–3 months', where: 'Weee! or Devon Avenue', buy: 'Dal, matki, chana, atta, Malvani masala' },
  ],
  foot: 'Homemade dahi saves about $5–7 a week. Typical range $50–75 a week; Instacart tips extra. Prices are mostly national listings, ±10–20%.',
};

/** the per-meal ticks and the daily ones; each is one tap */
export const MEALS = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'snack', label: '2 pm snack' },
  { id: 'dinner', label: 'Dinner' },
];

export const DAILY = [
  { id: 'fibre', label: 'Fibre, 30 g' },
  { id: 'flax', label: 'Flax or chia, 1 tbsp' },
  { id: 'water', label: 'Water' },
];
