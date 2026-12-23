type Sample = { title: string; serves: number; minutes: number; ingredients: string[]; steps: string[] };
export interface Kitchen {
  cuisine: string;
  region: string;
  samples: [Sample, Sample];
  /** title | description | recipes | naira | meals | diets */
  packs: string[];
}

export const KITCHENS: Kitchen[] = [
  {
    cuisine: 'Yoruba',
    region: 'West Africa',
    samples: [
      {
        title: 'Ẹ̀fọ́ rírò', serves: 4, minutes: 45,
        ingredients: ['2 large bunches of spinach or ṣọkọ, washed and chopped', '4 red bell peppers', '2 scotch bonnets', '2 onions', '150 ml palm oil', '1 tbsp iru (locust beans)', '300 g cooked beef or ponmo', '2 tbsp ground crayfish', 'Salt'],
        steps: ['Blend the peppers, scotch bonnets and one onion until coarse, not smooth.', 'Boil the blend until most of the water is gone, about 10 minutes.', 'Heat the palm oil on medium. Fry the other onion, sliced, with the iru for 3 minutes.', 'Add the pepper and fry until the oil rises to the top, about 15 minutes.', 'Stir in the meat, crayfish and salt. Cook for 5 minutes.', 'Squeeze the water out of the greens, stir them in and take the pot off the heat after 3 minutes.'],
      },
      {
        title: 'Ẹ̀wà agoyin', serves: 5, minutes: 90,
        ingredients: ['500 g honey beans', '1 onion', '150 ml palm oil', '6 dried bell peppers (tatashe), soaked', '2 dried chillies', '2 onions, sliced very thin', '1 tsp ground crayfish', 'Salt'],
        steps: ['Boil the beans with the whole onion until they collapse, about 75 minutes. Mash with a wooden spoon.', 'Blend the soaked peppers and chillies as coarse as you can.', 'Heat the palm oil until it goes clear, with the window open.', 'Fry the sliced onions until nearly black. This is where the flavour is.', 'Add the peppers, crayfish and salt. Fry on low for 15 minutes until dark and grainy.', 'Spoon over the beans and eat with soft bread.'],
      },
    ],
    packs: [
      'The Ọbẹ̀ Book|Ẹ̀fọ́ rírò, ẹ̀gúsí, gbẹ̀gìrì and every other stew a Yoruba household needs, starting with a pepper base you make once a week.|34|6500|Lunch,Dinner|Halal,Gluten-free',
      'Party Jollof and Friends|How caterers get the smoke in the rice, with quantities for 10, 50 and 200 guests.|18|5000|Lunch,Dinner|Halal',
      'Swallow School|Àmàlà without lumps, pounded yam without a mortar, and the soup that goes with each.|22|4500|Lunch,Dinner|Gluten-free',
      'Ẹ̀wà Every Way|Beans for people who think they hate beans. Àkàrà, mọ́ínmọ́ín, gbegiri and more.|26|3500|Breakfast,Lunch|Vegetarian,Gluten-free',
      'Sunday Rice|One pot of rice and one good stew, for fifty-two Sundays.|52|7000|Lunch|Halal',
      'Bukka at Home|The roadside plate, the mixed meats and the stew with too much pepper, scaled for a home stove.|20|4000|Lunch,Dinner|Halal',
    ],
  },
  {
    cuisine: 'Igbo',
    region: 'West Africa',
    samples: [
      {
        title: 'Ofe Oha', serves: 5, minutes: 70,
        ingredients: ['1 kg assorted meat', '2 handfuls of oha leaves, torn by hand', '1 handful of uziza leaves', '6 small cocoyams', '150 ml palm oil', '2 tbsp ogiri', '3 tbsp ground crayfish', '2 yellow peppers', '1 piece of stockfish, soaked', 'Salt'],
        steps: ['Boil the meat and stockfish until tender. Keep the stock.', 'Boil the cocoyams in their skins, peel them and pound to a smooth paste.', 'Add palm oil, crayfish, pepper and ogiri to the stock and boil for 10 minutes.', 'Drop in small lumps of cocoyam. When they dissolve, the soup is thick enough.', 'Add the uziza, then the oha. Give it 3 minutes and stop, or it turns bitter.'],
      },
      {
        title: 'Abacha (African salad)', serves: 4, minutes: 30,
        ingredients: ['4 cups dried abacha', '1 cup ugba', '100 ml palm oil', '1 tsp powdered potash in 3 tbsp water', '1 tbsp ogiri', '2 tbsp ground crayfish', '2 garden eggs, sliced', '1 red onion, sliced', 'Utazi leaves, sliced thin', 'Fried fish to serve'],
        steps: ['Soak the abacha in cold water for 10 minutes, rinse and drain.', 'Pour the potash water into the palm oil, leaving the sediment, and stir until thick and yellow.', 'Stir in the ogiri, crayfish and ground pepper.', 'Fold in the ugba and abacha over very low heat until just warm.', 'Top with garden eggs, onion, utazi and fish.'],
      },
    ],
    packs: [
      'Ofe: Ten Soups from the East|Oha, nsala, onugbu, egusi and six more, with the leaves explained and swaps if you live abroad.|10|4800|Lunch,Dinner|Gluten-free',
      'My Grandmother in Nnewi|Village recipes written down for the first time, with the stories that came with them.|28|6000|Lunch,Dinner|Gluten-free',
      'New Yam|A full festival menu, from roasted yam and palm oil to a proper pepper soup.|16|3800|Lunch,Dinner|Gluten-free',
      'Isi Ewu and Other Late Nights|Goat head, nkwobi, bush meat pepper soup. Best eaten after 9pm with people you like.|12|4200|Dinner,Snacks|Gluten-free',
      'Okpa Mornings|Okpa, akamu, abacha and the rest of the breakfast table, including how to wrap in banana leaf.|15|3000|Breakfast,Snacks|Vegetarian,Gluten-free',
      'Fast Igbo Food|Proper flavour in under forty minutes, on weeknights, with one pressure cooker.|24|4500|Lunch,Dinner|Gluten-free',
    ],
  },
  {
    cuisine: 'Hausa',
    region: 'West Africa',
    samples: [
      {
        title: 'Suya', serves: 4, minutes: 60,
        ingredients: ['700 g beef topside, sliced thin across the grain', '1 cup kuli-kuli, ground to powder', '1 tbsp ground ginger', '1 tbsp chilli powder', '2 tsp paprika', '1 stock cube', '3 tbsp groundnut oil', 'Onion, tomato and cabbage to serve'],
        steps: ['Mix the kuli-kuli, ginger, chilli, paprika and crushed stock cube. This is your yaji.', 'Thread the beef flat on soaked skewers.', 'Brush with oil, press both sides into the yaji and rest for 30 minutes.', 'Grill over hot coals for 3 minutes a side, brushing with more oil.', 'Dust with fresh yaji and wrap in newspaper with raw onion.'],
      },
      {
        title: 'Miyan taushe', serves: 6, minutes: 60,
        ingredients: ['1 kg pumpkin, peeled and cubed', '500 g beef or lamb', '1/2 cup raw groundnuts, ground', '3 tomatoes', '2 red peppers', '1 onion', '1 bunch of spinach', '2 tbsp dawadawa', '4 tbsp palm oil', 'Salt'],
        steps: ['Boil the meat with half the onion until tender.', 'Boil the pumpkin and mash it roughly.', 'Blend the tomatoes, peppers and the rest of the onion. Fry in the palm oil for 10 minutes.', 'Add the stock, meat, pumpkin, groundnuts and dawadawa. Simmer for 20 minutes.', 'Stir in the spinach just before serving with tuwo.'],
      },
    ],
    packs: [
      'Smoke and Yaji|Suya, kilishi, balangu and tsire, with a yaji recipe a mai suya argued about for an hour.|14|4500|Dinner,Snacks|Halal',
      'Tuwo Every Night|Tuwo shinkafa, masara and dawa, and the soup each one is for.|20|4000|Lunch,Dinner|Halal',
      'Ramadan Table|Thirty days of iftar and suhoor that do not repeat and do not keep you in the kitchen until isha.|60|7500|Breakfast,Dinner|Halal',
      'Fura da Nono|Millet, milk and cold drinks for the hot months. Kunu four ways and zobo without the sugar.|12|2500|Breakfast,Drinks|Vegetarian,Halal',
      'Masa and Things Fried|Masa, waina, kosai and funkaso. Street breakfasts from Kano to Jos.|16|3000|Breakfast,Snacks|Vegetarian,Halal',
      'Northern Rice|Dafaduka, shinkafa da wake and rice cooked in meat stock the way it is done at weddings.|18|3800|Lunch,Dinner|Halal',
    ],
  },
  {
    cuisine: 'Ghanaian',
    region: 'West Africa',
    samples: [
      {
        title: 'Red red', serves: 4, minutes: 60,
        ingredients: ['400 g black-eyed beans, soaked overnight', '120 ml palm oil', '2 onions, sliced', '3 tomatoes, blended', '1 thumb of ginger', '1 scotch bonnet', '1 tbsp smoked fish powder (optional)', '4 very ripe plantains', 'Oil for frying', 'Salt'],
        steps: ['Boil the beans until soft but whole, about 40 minutes.', 'Fry the onions in the palm oil until golden.', 'Add the ginger, scotch bonnet and tomato. Cook until the oil separates.', 'Stir in the beans, fish powder and salt with a little of their water. Simmer for 10 minutes.', 'Fry the plantains until dark at the edges and serve on the side.'],
      },
      {
        title: 'Light soup', serves: 5, minutes: 75,
        ingredients: ['1 kg goat meat', '6 tomatoes', '2 onions', '4 garden eggs', '1 thumb of ginger', '3 cloves of garlic', '2 scotch bonnets', '1 tbsp tomato paste', 'Prekese (optional)', 'Salt'],
        steps: ['Steam the goat in its own juice with chopped onion, ginger and garlic for 15 minutes.', 'Drop the whole tomatoes, peppers, garden eggs and the other onion on top, add water and boil until soft.', 'Take the vegetables out, blend and strain them back in.', 'Add the tomato paste and prekese. Simmer until the goat is tender.', 'Serve very hot with fufu.'],
      },
    ],
    packs: [
      'Chop Bar Classics|Fufu and light soup, banku and tilapia, and the shito that makes everything better.|21|4800|Lunch,Dinner|Gluten-free',
      'Waakye Before Work|The Accra breakfast queue, at home: waakye, wele, gari, shito, egg and stew in the right order.|11|3200|Breakfast,Lunch|Halal',
      'Kelewele Nights|Spiced plantain and fifteen other things to eat standing up.|16|2800|Snacks,Dinner|Vegan',
      'The Shito Notebook|Seven kinds of shito, how to store it, and how to post it to your cousin.|7|2200|Lunch,Dinner|Gluten-free',
      'Groundnut Soup and Rice Balls|A short book about one perfect meal, with six ways to make it yours.|8|2000|Lunch,Dinner|Gluten-free',
      'Ghana Jollof, No Apologies|Basmati, a proper base and a crust worth fighting for. Nigerians welcome.|13|3500|Lunch,Dinner|Halal',
    ],
  },
  {
    cuisine: 'Senegalese',
    region: 'West Africa',
    samples: [
      {
        title: 'Yassa poulet', serves: 5, minutes: 80,
        ingredients: ['1 chicken, jointed', '6 large onions, sliced', '5 limes, juiced', '3 tbsp Dijon mustard', '4 cloves of garlic', '1 scotch bonnet, left whole', '100 ml groundnut oil', '2 bay leaves', 'Green olives', 'Salt and black pepper'],
        steps: ['Marinate the chicken and onions in the lime, mustard, garlic, salt and pepper for at least 4 hours.', 'Lift out the chicken and brown it on a grill or in a hot pan.', 'Cook the drained onions slowly in the oil for 30 minutes until soft and golden.', 'Return the chicken with the marinade, bay leaves, scotch bonnet and a glass of water.', 'Simmer for 30 minutes, add the olives and serve over white rice.'],
      },
      {
        title: 'Thiéboudienne', serves: 6, minutes: 110,
        ingredients: ['1.5 kg firm white fish, in steaks', '1 bunch of parsley, 4 cloves of garlic and 1 chilli, pounded', '150 g tomato paste', '1 onion', '2 carrots', '1 small cabbage', '1 aubergine', '1 cassava', '600 g broken rice', '200 ml groundnut oil', 'Tamarind and salt'],
        steps: ['Cut slits in the fish and stuff them with the parsley paste.', 'Brown the fish in the oil and set it aside.', 'Fry the onion and tomato paste in the same oil for 10 minutes until dark.', 'Add 2 litres of water and the vegetables. Take each one out as it becomes tender. Poach the fish for 15 minutes.', 'Steam the rice, then finish it in the broth until it drinks it all.', 'Scrape the crust from the bottom and serve it on top with tamarind.'],
      },
    ],
    packs: [
      'Thiéb|Senegal\'s national dish in red, white and with meat, plus what to do with the crust.|9|3900|Lunch,Dinner|Halal',
      'Teranga|A Dakar family menu for every day of the month, built for one big shared bowl.|31|6800|Lunch,Dinner|Halal',
      'Yassa, Mafé and Rice|Three dishes that taught half of West Africa how to use onions.|12|3000|Lunch,Dinner|Halal',
      'Dakar Street|Fataya, accara, dibi and a café Touba that will keep you up.|17|3300|Snacks,Breakfast|Halal',
      'Bissap and Bouye|Hibiscus, baobab, ginger and tamarind drinks, for a glass or for a wedding.|14|2400|Drinks|Vegan,Halal',
      'Millet Mornings|Thiakry, lakh and fondé. Warm, sweet and ready before school.|10|2300|Breakfast|Vegetarian,Halal',
    ],
  },
  {
    cuisine: 'Ethiopian',
    region: 'East Africa',
    samples: [
      {
        title: 'Misir wot', serves: 4, minutes: 55,
        ingredients: ['300 g split red lentils, rinsed', '3 red onions, chopped very fine', '4 tbsp berbere', '4 cloves of garlic', '1 thumb of ginger', '100 ml oil, or niter kibbeh', '1 tbsp tomato paste', '1 tsp mekelesha', 'Salt'],
        steps: ['Cook the onions in a dry pot on medium for 15 minutes, stirring. No oil yet.', 'Add the oil and berbere. Cook on low for 10 minutes with splashes of water so it never burns.', 'Add the garlic, ginger and tomato paste.', 'Add the lentils and 800 ml of water. Simmer for 25 minutes until thick.', 'Finish with mekelesha and salt. Serve on injera.'],
      },
      {
        title: 'Shiro', serves: 4, minutes: 30,
        ingredients: ['1 cup shiro powder', '2 red onions, chopped fine', '80 ml oil', '3 cloves of garlic', '1 tomato, grated', '1 green chilli', '800 ml water', 'Salt'],
        steps: ['Soften the onions in the oil for 10 minutes.', 'Add the garlic and tomato and cook until jammy.', 'Pour in the water and bring it to the boil.', 'Rain in the shiro while whisking, so it does not clump.', 'Bubble gently for 12 minutes, then top with the chilli and eat straight from the pot.'],
      },
    ],
    packs: [
      'Injera from Scratch|Three days, one jar of starter and the bubbles you are looking for. Includes a teff-free version.|6|3500|Lunch,Dinner|Vegan,Gluten-free',
      'Fasting Food|The meals Ethiopian Orthodox families eat two hundred days a year. All vegan, none of it boring.|32|5500|Lunch,Dinner|Vegan',
      'Berbere|Make the spice, then make fourteen dishes with it.|15|3600|Lunch,Dinner|Gluten-free',
      'Doro Wot for a Holiday|The slow chicken stew, hour by hour, so you can host without panic.|5|2800|Lunch,Dinner|Gluten-free',
      'Addis Breakfast|Firfir, ful, chechebsa and genfo, and how to pour coffee three times.|13|2900|Breakfast,Drinks|Vegetarian',
      'One Platter, Seven Colours|A full beyaynetu for a table of friends, with a plan so everything lands at once.|9|4100|Lunch,Dinner|Vegan',
    ],
  },
  {
    cuisine: 'Somali',
    region: 'East Africa',
    samples: [
      {
        title: 'Bariis iskukaris', serves: 6, minutes: 80,
        ingredients: ['700 g lamb shoulder', '500 g basmati rice, soaked', '2 onions', '3 tomatoes', '4 cloves of garlic', '2 tbsp xawaash', '1 cinnamon stick', '5 cardamom pods', '80 g raisins', 'Saffron in a little warm water', '4 tbsp ghee', 'Bananas to serve'],
        steps: ['Boil the lamb with salt until tender. Keep the broth.', 'Fry the onions in the ghee with the cinnamon and cardamom until brown.', 'Add the garlic, tomatoes and xawaash and cook to a paste.', 'Add the drained rice and enough broth to cover it by a finger. Cook covered on low for 15 minutes.', 'Drip the saffron over one side, cover and rest for 10 minutes.', 'Brown the lamb, pile it on top with fried raisins, and serve with a banana.'],
      },
      {
        title: 'Canjeero', serves: 4, minutes: 40,
        ingredients: ['2 cups self-raising flour', '1/2 cup white cornmeal', '1 tsp yeast', '1 tbsp sugar', '3 cups warm water', 'Pinch of salt', 'Sesame oil and honey to serve'],
        steps: ['Whisk everything into a thin batter, cover and leave overnight.', 'Heat a flat pan on medium without oil.', 'Pour a ladle in the middle and spiral outwards with the back of it.', 'Cover until the top is dry and full of holes, about 2 minutes. Never flip it.', 'Eat warm with sesame oil and honey.'],
      },
    ],
    packs: [
      'Xawaash|The Somali spice mix and the rice, stews and soups that depend on it.|19|4200|Lunch,Dinner|Halal',
      'Canjeero and Shaah|Breakfast pancakes and spiced tea, the way it goes in Hargeisa.|8|2200|Breakfast,Drinks|Vegetarian,Halal',
      'Sambuus Season|Folding, filling and freezing two hundred sambuus before Ramadan starts.|12|3100|Snacks|Halal',
      'Pasta Like Mogadishu|Suugo suqaar and what happened when Italy left the pasta behind.|14|3400|Lunch,Dinner|Halal',
      'Bariis for a Crowd|Wedding rice for 20, 60 or 150, with a shopping list for each.|7|3900|Lunch,Dinner|Halal',
      'Halwo and Sweet Things|Halwo, kac kac, buskut and doolsho for Eid and for guests.|16|2900|Snacks|Vegetarian,Halal',
    ],
  },
  {
    cuisine: 'East African',
    region: 'East Africa',
    samples: [
      {
        title: 'Rolex', serves: 2, minutes: 20,
        ingredients: ['2 chapatis', '4 eggs', '1 handful of cabbage, shredded', '1 tomato', '1/2 red onion', '1 green pepper', 'Salt', 'Oil'],
        steps: ['Beat two eggs with half the vegetables and some salt.', 'Fry it as a thin omelette the size of the chapati.', 'While the top is still wet, press the chapati onto it.', 'Flip for 30 seconds, add slices of tomato and roll it up.', 'Wrap in paper. Repeat for the other one.'],
      },
      {
        title: 'Pilau ya nyama', serves: 6, minutes: 75,
        ingredients: ['700 g beef with some fat', '500 g basmati or pishori rice', '4 onions, sliced', '6 cloves of garlic', '1 thumb of ginger', '2 tbsp pilau masala', '1 cinnamon stick', '5 cloves', '100 ml oil', 'Salt'],
        steps: ['Boil the beef until tender and keep the stock.', 'Fry the onions slowly until deep brown. The colour of the rice comes from here.', 'Add the garlic, ginger and all the spices. Fry for 2 minutes.', 'Add the beef and let it catch a little.', 'Add the rice and stock, cover with foil and a lid, and cook on very low for 20 minutes.', 'Serve with kachumbari.'],
      },
    ],
    packs: [
      'Swahili Coast|Biryani, coconut fish, viazi karai and mahamri from Lamu to Zanzibar.|29|6200|Lunch,Dinner|Halal',
      'Nyama Choma Weekend|The cut, the fire, the salt water and the kachumbari. Nothing else.|9|3000|Lunch,Dinner|Gluten-free,Halal',
      'Kampala Rolex|Eleven rolled chapatis and the one chapati dough you need.|11|2000|Breakfast,Snacks|Vegetarian',
      'Chapati Hands|Soft layered chapati every time, with photos of every fold.|5|1800|Breakfast,Lunch|Vegan',
      'Githeri to Mukimo|Kenyan home cooking for a small budget and a big family.|23|3300|Lunch,Dinner|Vegetarian',
      'Matoke Five Ways|Steamed, stewed, in groundnut sauce, with beef and for babies.|5|1500|Lunch,Dinner|Vegan,Gluten-free',
    ],
  },
  {
    cuisine: 'North African',
    region: 'North Africa',
    samples: [
      {
        title: 'Koshary', serves: 5, minutes: 60,
        ingredients: ['200 g brown lentils', '200 g rice', '200 g small macaroni', '1 tin chickpeas', '3 onions, sliced into rings', '3 tbsp flour', '500 ml passata', '6 cloves of garlic', '3 tbsp vinegar', '1 tsp cumin', '1 tsp chilli', 'Oil'],
        steps: ['Toss the onions in the flour and fry until crisp. Keep the oil.', 'Boil the lentils for 15 minutes, add the rice and cook together until done.', 'Boil the macaroni separately.', 'Fry half the garlic in the onion oil, add the passata, chilli and a spoon of vinegar. Simmer for 15 minutes.', 'Mix the rest of the garlic, vinegar and cumin with a splash of water for the dakka.', 'Layer it all in bowls with the chickpeas and onions on top.'],
      },
      {
        title: 'Shakshouka', serves: 3, minutes: 35,
        ingredients: ['6 eggs', '6 ripe tomatoes, chopped', '2 red peppers', '1 onion', '3 cloves of garlic', '1 tbsp harissa', '1 tsp cumin', '1 tsp caraway', '4 tbsp olive oil', 'Bread'],
        steps: ['Soften the onion and peppers in the oil for 12 minutes.', 'Add the garlic, harissa and spices for a minute.', 'Add the tomatoes and cook until thick, about 12 minutes.', 'Make six wells, crack in the eggs and cover for 5 minutes.', 'Bring the pan to the table with the bread.'],
      },
    ],
    packs: [
      'Tagine Without a Tagine|Moroccan slow cooking in the heavy pot you already own.|24|5200|Lunch,Dinner|Halal,Gluten-free',
      'Koshary and Cairo Carts|Egypt\'s cheapest, best street food: koshary, ta\'ameya, ful and hawawshi.|13|2900|Lunch,Snacks|Vegetarian',
      'Couscous on Friday|How to steam it properly, three times, and seven vegetables to put on top.|10|3600|Lunch|Halal',
      'The Harissa Jar|One Tunisian paste, eighteen dinners.|18|3200|Lunch,Dinner|Vegan,Gluten-free',
      'Mint Tea and Almonds|Moroccan sweets for tea: gazelle horns, ghriba, chebakia and briouats.|15|3000|Snacks,Drinks|Vegetarian',
      'Msemen Mornings|Layered flatbreads, baghrir and amlou for slow breakfasts.|9|2400|Breakfast|Vegetarian,Halal',
    ],
  },
  {
    cuisine: 'Other',
    region: 'Southern Africa',
    samples: [
      {
        title: 'Bunny chow', serves: 4, minutes: 70,
        ingredients: ['2 unsliced white loaves', '700 g mutton or 2 tins of beans', '2 onions', '3 tomatoes', '3 potatoes, cubed', '3 tbsp Durban masala', '1 cinnamon stick', 'Curry leaves', 'Ginger and garlic', 'Carrot sambals'],
        steps: ['Fry the onion, cinnamon and curry leaves until brown.', 'Add the masala, ginger and garlic for a minute, then the tomatoes.', 'Add the meat and a little water. Cook covered for 40 minutes.', 'Add the potatoes and cook until the gravy is thick.', 'Halve the loaves, hollow them out and fill them. Put the bread lid back and eat with your hands.'],
      },
      {
        title: 'Ndolé', serves: 6, minutes: 90,
        ingredients: ['500 g washed bitterleaf', '300 g raw peanuts, boiled and skinned', '500 g beef', '250 g prawns', '3 onions', '6 cloves of garlic', '1 thumb of ginger', '150 ml oil', 'Crayfish', 'Salt'],
        steps: ['Boil the beef until tender and keep the stock.', 'Blend the peanuts with an onion, the garlic and ginger to a smooth paste.', 'Cook the paste in the stock for 15 minutes, stirring often.', 'Add the bitterleaf, beef and crayfish. Simmer for 15 minutes.', 'Fry the prawns with the other onions in the oil and pour it all over the top.'],
      },
    ],
    packs: [
      'Durban Curry House|Bunny chow, mutton curry and the masala blend to start with.|19|4400|Lunch,Dinner|Halal',
      'Cameroon in a Pot|Ndolé, eru, poulet DG and achu, from a kitchen in Douala.|17|4600|Lunch,Dinner|Gluten-free',
    ],
  },
];
