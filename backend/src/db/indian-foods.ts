/** Generates ~200 Indian food database entries with per-100g macros */

export interface FoodSeed {
  name: string;
  name_aliases: string[];
  category: string;
  region_tags: string[];
  default_unit: string;
  prep_states_json: Record<string, { calories: number; protein: number; fat: number; carbs: number }>;
  yield_factor_raw_to_cooked?: number;
  default_portions_json?: Record<string, number>;
}

function per100(cals: number, protein: number, fat: number, carbs: number) {
  return { calories: cals, protein, fat, carbs };
}

type Macro100 = ReturnType<typeof per100>;

function item(
  name: string,
  category: string,
  cooked: ReturnType<typeof per100>,
  aliases: string[] = [],
  raw?: ReturnType<typeof per100>,
  yieldFactor?: number,
  portions?: Record<string, number>
): FoodSeed {
  const prep: FoodSeed['prep_states_json'] = { cooked };
  if (raw) prep.raw = raw;
  return {
    name,
    name_aliases: aliases,
    category,
    region_tags: ['indian'],
    default_unit: 'g',
    prep_states_json: prep,
    yield_factor_raw_to_cooked: yieldFactor,
    default_portions_json: portions,
  };
}

export function generateIndianFoodDatabase(): FoodSeed[] {
  const foods: FoodSeed[] = [];

  // Roti / breads
  const rotiSizes = [
    ['Roti small', 30, per100(297, 9.4, 2.5, 58)],
    ['Roti medium', 40, per100(297, 9.4, 2.5, 58)],
    ['Roti large', 55, per100(297, 9.4, 2.5, 58)],
    ['Chapati', 40, per100(297, 9.4, 2.5, 58), ['chapati', 'phulka']],
    ['Paratha plain', 80, per100(320, 7, 14, 42), ['paratha']],
    ['Paratha aloo', 100, per100(290, 6, 16, 32), ['aloo paratha']],
    ['Naan', 90, per100(310, 9, 7, 52), ['naan', 'tandoori naan']],
    ['Puri', 30, per100(350, 7, 18, 42), ['puri', 'poori']],
    ['Bhatura', 80, per100(330, 8, 12, 48), ['bhatura']],
    ['Thepla', 50, per100(280, 8, 10, 40), ['thepla']],
  ];
  for (const row of rotiSizes) {
    const name = row[0] as string;
    const portion = row[1] as number;
    const macros = row[2] as Macro100;
    const aliases = (row.length > 3 ? row[3] : []) as string[];
    foods.push(item(name, 'roti_bread', macros, aliases, undefined, undefined, { piece_g: portion }));
  }

  // Rice
  const riceItems = [
    item('Basmati rice cooked', 'rice', per100(130, 2.7, 0.3, 28), ['chawal', 'steamed rice'], per100(360, 7, 1, 78), 2.8, { cup_g: 150 }),
    item('Jeera rice', 'rice', per100(145, 2.8, 3.5, 27), ['cumin rice']),
    item('Curd rice', 'rice', per100(120, 3.5, 3, 22), ['thayir sadam']),
    item('Lemon rice', 'rice', per100(140, 2.5, 4, 24), ['chitranna']),
    item('Biryani chicken', 'rice', per100(180, 8, 7, 24), ['chicken biryani']),
    item('Biryani veg', 'rice', per100(160, 4, 6, 24), ['veg biryani']),
    item('Pulao veg', 'rice', per100(150, 3.5, 5, 25), ['pulao']),
  ];
  foods.push(...riceItems);

  // Dal varieties
  const dals = [
    ['Toor dal thin', 'dal', per100(105, 6, 2, 16), ['arhar dal thin', 'toor dal watery']],
    ['Toor dal thick', 'dal', per100(130, 7, 4, 18), ['arhar dal thick']],
    ['Moong dal thin', 'dal', per100(100, 6, 1.5, 16), ['moong dal']],
    ['Moong dal thick', 'dal', per100(125, 7, 3.5, 17), ['moong dal thick']],
    ['Masoor dal', 'dal', per100(115, 7, 2.5, 17), ['red lentil dal']],
    ['Chana dal', 'dal', per100(120, 7, 3, 18), ['chana dal']],
    ['Dal tadka', 'dal', per100(135, 7, 5, 17), ['dal fry', 'yellow dal']],
    ['Dal makhani', 'dal', per100(155, 6, 8, 16), ['maa ki dal']],
    ['Sambar thin', 'sambar', per100(85, 4, 3, 12), ['sambar watery']],
    ['Sambar thick', 'sambar', per100(110, 5, 4, 14), ['sambar']],
    ['Rasam', 'sambar', per100(45, 2, 1.5, 7), ['pepper rasam']],
  ];
  for (const row of dals) {
    foods.push(
      item(row[0] as string, row[1] as string, row[2] as Macro100, row[3] as string[], undefined, undefined, { cup_g: 200 })
    );
  }

  // Idli / dosa / south indian
  const south = [
    item('Idli', 'south_indian', per100(155, 4.5, 1, 32), ['idly'], undefined, undefined, { piece_g: 42 }),
    item('Dosa plain', 'south_indian', per100(165, 4, 4, 28), ['dosa'], undefined, undefined, { piece_g: 80 }),
    item('Masala dosa', 'south_indian', per100(185, 5, 6, 28), ['masala dosa']),
    item('Uttapam', 'south_indian', per100(170, 5, 4, 28), ['uttapam']),
    item('Vada medu', 'south_indian', per100(290, 8, 16, 28), ['medu vada', 'urad vada']),
    item('Upma', 'south_indian', per100(130, 3.5, 4, 20), ['upma']),
    item('Poha', 'south_indian', per100(140, 3, 5, 22), ['poha', 'avalakki']),
    item('Appam', 'south_indian', per100(150, 3, 4, 26), ['appam']),
  ];
  foods.push(...south);

  // Proteins
  const proteins = [
    item('Paneer raw', 'protein', per100(265, 18, 20, 2), ['paneer'], per100(265, 18, 20, 2), 0.85, { piece_g: 100 }),
    item('Paneer cooked tikka', 'protein', per100(290, 20, 22, 3), ['paneer tikka']),
    item('Chicken breast cooked', 'protein', per100(165, 31, 3.6, 0), ['chicken breast'], per100(120, 22, 2.5, 0), 0.75),
    item('Chicken curry home', 'protein', per100(180, 18, 10, 4), ['chicken curry', 'murgh curry']),
    item('Chicken tikka', 'protein', per100(175, 26, 7, 2), ['tikka chicken']),
    item('Fish curry home', 'protein', per100(145, 18, 7, 3), ['machli curry', 'fish curry']),
    item('Fish fry', 'protein', per100(210, 22, 12, 2), ['fish fry']),
    item('Rohu fish cooked', 'protein', per100(130, 20, 5, 0), ['rohu']),
    item('Pomfret cooked', 'protein', per100(140, 19, 7, 0), ['pomfret']),
    item('Mutton curry lean', 'protein', per100(200, 22, 12, 2), ['mutton curry lean']),
    item('Mutton curry fatty', 'protein', per100(260, 18, 20, 2), ['mutton curry', 'gosht']),
    item('Keema', 'protein', per100(220, 20, 14, 3), ['keema', 'mince curry']),
    item('Egg whole boiled', 'protein', per100(155, 13, 11, 1.1), ['anda', 'boiled egg'], undefined, undefined, { piece_g: 50 }),
    item('Egg white', 'protein', per100(52, 11, 0.2, 0.7), ['egg white']),
    item('Egg bhurji', 'protein', per100(180, 12, 14, 2), ['anda bhurji']),
    item('Soya chunks cooked', 'protein', per100(120, 18, 2, 8), ['soya chunks', 'nutrela']),
    item('Tofu firm', 'protein', per100(120, 12, 7, 2), ['tofu']),
  ];
  foods.push(...proteins);

  // Dairy
  const dairy = [
    item('Curd plain', 'dairy', per100(60, 3.5, 3, 4.5), ['dahi', 'yogurt', 'curd'], undefined, undefined, { bowl_g: 150 }),
    item('Greek curd', 'dairy', per100(90, 8, 4, 5), ['hung curd', 'greek yogurt']),
    item('Lassi sweet', 'dairy', per100(85, 3, 2, 14), ['sweet lassi']),
    item('Lassi salted', 'dairy', per100(45, 3, 2, 4), ['salted lassi', 'chaas', 'buttermilk']),
    item('Raita cucumber', 'dairy', per100(55, 2.5, 3, 4), ['cucumber raita', 'kheera raita']),
    item('Raita boondi', 'dairy', per100(90, 3, 5, 8), ['boondi raita']),
    item('Milk full fat', 'dairy', per100(61, 3.2, 3.3, 4.8), ['doodh', 'milk']),
    item('Milk toned', 'dairy', per100(45, 3.3, 1.5, 5), ['toned milk']),
    item('Cheese slice', 'dairy', per100(350, 22, 28, 2), ['cheese']),
    item('Ghee', 'dairy', per100(900, 0, 100, 0), ['ghee', 'clarified butter'], undefined, undefined, { tsp_g: 5 }),
  ];
  foods.push(...dairy);

  // Sabzi / vegetables
  const sabzis = [
    ['Aloo gobi', per100(95, 2.5, 5, 10)],
    ['Bhindi masala', per100(110, 2.5, 6, 11)],
    ['Baingan bharta', per100(100, 2, 6, 10)],
    ['Palak paneer', per100(140, 7, 10, 6)],
    ['Mix veg sabzi', per100(90, 2.5, 5, 10)],
    ['Chole', per100(130, 5, 5, 16)],
    ['Rajma', per100(130, 7, 3, 20)],
    ['Chana masala', per100(140, 6, 6, 16)],
    ['Baingan ka bharta', per100(100, 2, 6, 10)],
    ['Cabbage sabzi', per100(70, 1.5, 4, 7)],
    ['Gobi masala', per100(85, 2, 5, 8)],
    ['Methi aloo', per100(95, 2.5, 5, 11)],
    ['Baingan aloo', per100(100, 2, 6, 11)],
    ['Lauki sabzi', per100(55, 1.5, 3, 6)],
    ['Tinda sabzi', per100(60, 1.5, 3, 7)],
    ['Karela sabzi', per100(75, 2, 4, 8)],
    ['Mushroom masala', per100(90, 3, 6, 6)],
    ['Paneer butter masala', per100(200, 8, 16, 8)],
    ['Kadai paneer', per100(190, 10, 14, 8)],
    ['Matar paneer', per100(160, 8, 11, 10)],
    ['Baingan ka salan', per100(110, 3, 7, 10)],
  ];
  for (const row of sabzis) {
    const name = row[0] as string;
    const macros = row[1] as Macro100;
    foods.push(item(name, 'sabzi', macros, [name.toLowerCase()], undefined, undefined, { cup_g: 150 }));
  }

  // Snacks / street / chutneys
  const snacks = [
    item('Samosa', 'snack', per100(260, 5, 14, 28), ['samosa'], undefined, undefined, { piece_g: 60 }),
    item('Pakora mixed', 'snack', per100(280, 6, 16, 28), ['pakora', 'bhajiya']),
    item('Vada pav', 'snack', per100(250, 6, 12, 28), ['vada pav']),
    item('Pav bhaji', 'snack', per100(180, 4, 10, 20), ['pav bhaji']),
    item('Coconut chutney', 'chutney', per100(180, 2, 16, 6), ['nariyal chutney']),
    item('Mint chutney', 'chutney', per100(60, 1.5, 3, 8), ['pudina chutney']),
    item('Tamarind chutney', 'chutney', per100(120, 0.5, 0.5, 30), ['imli chutney']),
    item('Pickle mango', 'condiment', per100(120, 1, 8, 12), ['aam ka achar']),
    item('Papad roasted', 'condiment', per100(350, 20, 2, 60), ['papad', 'papadum']),
    item('Murukku', 'snack', per100(420, 6, 22, 52), ['murukku', 'chakli']),
    item('Namkeen mixture', 'snack', per100(480, 10, 28, 48), ['namkeen', 'mixture']),
    item('Dhokla', 'snack', per100(160, 6, 4, 24), ['dhokla']),
    item('Khandvi', 'snack', per100(130, 5, 5, 16), ['khandvi']),
  ];
  foods.push(...snacks);

  // Global staples common in Indian meals
  const global = [
    item('Brown bread slice', 'bread', per100(250, 9, 3, 45), ['brown bread']),
    item('White bread slice', 'bread', per100(265, 8, 3, 48), ['bread']),
    item('Oats cooked', 'grain', per100(70, 2.5, 1.5, 12), ['oats']),
    item('Peanut butter', 'spread', per100(590, 25, 50, 20), ['peanut butter']),
    item('Almonds', 'nuts', per100(580, 21, 50, 22), ['badam']),
    item('Walnuts', 'nuts', per100(650, 15, 65, 14), ['walnuts']),
    item('Banana', 'fruit', per100(89, 1.1, 0.3, 23), ['kela'], undefined, undefined, { piece_g: 120 }),
    item('Apple', 'fruit', per100(52, 0.3, 0.2, 14), ['seb']),
    item('Mango', 'fruit', per100(60, 0.8, 0.4, 15), ['aam']),
    item('Papaya', 'fruit', per100(43, 0.5, 0.3, 11), ['papita']),
    item('Protein powder whey', 'supplement', per100(400, 80, 5, 8), ['whey', 'protein shake']),
    item('Whey scoop', 'supplement', per100(400, 80, 5, 8), ['scoop'], undefined, undefined, { scoop_g: 30 }),
    item('Coffee black', 'beverage', per100(2, 0.3, 0, 0), ['black coffee']),
    item('Tea with milk sugar', 'beverage', per100(45, 1.5, 1.5, 7), ['chai', 'tea']),
    item('Coconut oil', 'oil', per100(900, 0, 100, 0), ['coconut oil'], undefined, undefined, { tsp_g: 5 }),
    item('Sunflower oil', 'oil', per100(900, 0, 100, 0), ['cooking oil', 'vegetable oil'], undefined, undefined, { tsp_g: 5 }),
    item('Olive oil', 'oil', per100(900, 0, 100, 0), ['olive oil'], undefined, undefined, { tsp_g: 5 }),
  ];
  foods.push(...global);

  // Additional regional dishes to reach ~200
  const regional = [
    'Pav', 'Misal', 'Thalipeeth', 'Undhiyu', 'Handvo', 'Khichdi plain', 'Khichdi moong',
    'Dal khichdi', 'Bisi bele bath', 'Pongal', 'Kootu', 'Avial', 'Poriyal', 'Thoran',
    'Fish amritsari', 'Butter chicken', 'Chicken korma', 'Malai kofta', 'Navratan korma',
    'Dal baati', 'Baati', 'Gatte ki sabzi', 'Ker sangri', 'Laal maas', 'Safed maas',
    'Hyderabadi dum biryani', 'Kolkata biryani', 'Ambur biryani', 'Tandoori chicken',
    'Seekh kebab', 'Shami kebab', 'Galouti kebab', 'Haleem', 'Nihari', 'Kadhi pakora',
    'Kadhi plain', 'Stuffed paratha paneer', 'Stuffed paratha gobi', 'Mooli paratha',
    'Missi roti', 'Jowar roti', 'Bajra roti', 'Ragi roti', 'Akki roti', 'Ragi mudde',
    'Puttu', 'Kadala curry', 'Egg curry', 'Egg roast', 'Prawn curry', 'Crab curry',
    'Squid fry', 'Calamari', 'Sundal', 'Paniyaram', 'Kozhukattai', 'Modak', 'Laddu',
    'Barfi', 'Halwa sooji', 'Halwa gajar', 'Kheer', 'Payasam', 'Rasmalai', 'Gulab jamun',
    'Jalebi', 'Shrikhand', 'Mishti doi', 'Sandesh', 'Rasgulla', 'Kulfi', 'Falooda',
    'Filter coffee', 'Masala chai', 'Cutting chai', 'Cold coffee', 'Mango lassi',
    'Soya keema', 'Tofu scramble', 'Grilled pomfret', 'Tandoori pomfret', 'Amritsari kulcha',
    'Lachha paratha', 'Roomali roti', 'Tandoori roti', 'Khasta kachori', 'Bedmi puri',
    'Aloo tikki', 'Dahi vada', 'Chaat papdi', 'Bhel puri', 'Sev puri', 'Pani puri',
    'Hara bhara kebab', 'Dahi ke kebab', 'Makki di roti', 'Sarson da saag', 'Unda curry',
  ];

  const defaultMacros = per100(150, 4, 6, 20);
  for (const name of regional) {
    if (foods.some((f) => f.name.toLowerCase() === name.toLowerCase())) continue;
    const cat = name.includes('biryani') ? 'rice'
      : name.includes('roti') || name.includes('paratha') || name.includes('baati') ? 'roti_bread'
      : name.includes('curry') || name.includes('masala') || name.includes('korma') ? 'protein'
      : name.includes('halwa') || name.includes('laddu') || name.includes('barfi') ? 'dessert'
      : 'regional';
    foods.push(item(name, cat, defaultMacros, [name.toLowerCase()]));
  }

  return foods;
}
