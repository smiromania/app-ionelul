/**
 * The offline food list: values per 100 g (per 100 ml for drinks, counted as
 * grams), mostly from USDA FoodData Central, rounded; cooked dishes are typical
 * home recipes. Each food has a usual portion and its name in every language
 * of the site. Pure data, so the MCP server can use it too.
 */

/** Order of the names in each row. */
export const NAME_LOCALES = ['en', 'ro', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'hu', 'cs', 'bg', 'uk', 'tr'];

export const FOOD_CATEGORIES = ['fruit', 'vegetables', 'grains', 'dairy', 'meat', 'fish', 'legumes', 'nuts', 'fats', 'sweets', 'drinks', 'dishes'];

/** Portion units; their names are translated in the page's messages. */
export const PORTIONS = ['piece', 'slice', 'cup', 'glass', 'bowl', 'serving', 'tbsp', 'tsp', 'handful', 'can', 'bottle', 'scoop', 'shot'];

// id, category, kcal, protein, carbs, fat, fiber, portion, portion grams, names
const ROWS = [
  ['apple', 'fruit', 52, 0.3, 13.8, 0.2, 2.4, 'piece', 182, 'Apple|Măr|Apfel|Pomme|Manzana|Mela|Maçã|Appel|Jabłko|Alma|Jablko|Ябълка|Яблуко|Elma'],
  ['banana', 'fruit', 89, 1.1, 22.8, 0.3, 2.6, 'piece', 118, 'Banana|Banană|Banane|Banane|Plátano|Banana|Banana|Banaan|Banan|Banán|Banán|Банан|Банан|Muz'],
  ['orange', 'fruit', 47, 0.9, 11.8, 0.1, 2.4, 'piece', 131, 'Orange|Portocală|Orange|Orange|Naranja|Arancia|Laranja|Sinaasappel|Pomarańcza|Narancs|Pomeranč|Портокал|Апельсин|Portakal'],
  ['pear', 'fruit', 57, 0.4, 15.2, 0.1, 3.1, 'piece', 178, 'Pear|Pară|Birne|Poire|Pera|Pera|Pera|Peer|Gruszka|Körte|Hruška|Круша|Груша|Armut'],
  ['grapes', 'fruit', 69, 0.7, 18.1, 0.2, 0.9, 'cup', 151, 'Grapes|Struguri|Weintrauben|Raisin|Uvas|Uva|Uvas|Druiven|Winogrona|Szőlő|Hroznové víno|Грозде|Виноград|Üzüm'],
  ['strawberries', 'fruit', 32, 0.7, 7.7, 0.3, 2, 'cup', 152, 'Strawberries|Căpșuni|Erdbeeren|Fraises|Fresas|Fragole|Morangos|Aardbeien|Truskawki|Eper|Jahody|Ягоди|Полуниця|Çilek'],
  ['blueberries', 'fruit', 57, 0.7, 14.5, 0.3, 2.4, 'cup', 148, 'Blueberries|Afine|Heidelbeeren|Myrtilles|Arándanos|Mirtilli|Mirtilos|Blauwe bessen|Borówki|Áfonya|Borůvky|Боровинки|Чорниця|Yaban mersini'],
  ['raspberries', 'fruit', 52, 1.2, 11.9, 0.7, 6.5, 'cup', 123, 'Raspberries|Zmeură|Himbeeren|Framboises|Frambuesas|Lamponi|Framboesas|Frambozen|Maliny|Málna|Maliny|Малини|Малина|Ahududu'],
  ['watermelon', 'fruit', 30, 0.6, 7.6, 0.2, 0.4, 'slice', 280, 'Watermelon|Pepene roșu|Wassermelone|Pastèque|Sandía|Anguria|Melancia|Watermeloen|Arbuz|Görögdinnye|Meloun vodní|Диня|Кавун|Karpuz'],
  ['melon', 'fruit', 34, 0.8, 8.2, 0.2, 0.9, 'slice', 134, 'Melon|Pepene galben|Honigmelone|Melon|Melón|Melone|Melão|Meloen|Melon|Sárgadinnye|Meloun cukrový|Пъпеш|Диня|Kavun'],
  ['peach', 'fruit', 39, 0.9, 9.5, 0.3, 1.5, 'piece', 150, 'Peach|Piersică|Pfirsich|Pêche|Melocotón|Pesca|Pêssego|Perzik|Brzoskwinia|Őszibarack|Broskev|Праскова|Персик|Şeftali'],
  ['apricot', 'fruit', 48, 1.4, 11.1, 0.4, 2, 'piece', 35, 'Apricot|Caisă|Aprikose|Abricot|Albaricoque|Albicocca|Damasco|Abrikoos|Morela|Sárgabarack|Meruňka|Кайсия|Абрикос|Kayısı'],
  ['plum', 'fruit', 46, 0.7, 11.4, 0.3, 1.4, 'piece', 66, 'Plum|Prună|Pflaume|Prune|Ciruela|Prugna|Ameixa|Pruim|Śliwka|Szilva|Švestka|Слива|Слива|Erik'],
  ['cherries', 'fruit', 63, 1.1, 16, 0.2, 2.1, 'cup', 138, 'Cherries|Cireșe|Kirschen|Cerises|Cerezas|Ciliegie|Cerejas|Kersen|Czereśnie|Cseresznye|Třešně|Череши|Черешня|Kiraz'],
  ['kiwi', 'fruit', 61, 1.1, 14.7, 0.5, 3, 'piece', 69, 'Kiwi|Kiwi|Kiwi|Kiwi|Kiwi|Kiwi|Kiwi|Kiwi|Kiwi|Kivi|Kiwi|Киви|Ківі|Kivi'],
  ['mango', 'fruit', 60, 0.8, 15, 0.4, 1.6, 'piece', 200, 'Mango|Mango|Mango|Mangue|Mango|Mango|Manga|Mango|Mango|Mangó|Mango|Манго|Манго|Mango'],
  ['pineapple', 'fruit', 50, 0.5, 13.1, 0.1, 1.4, 'slice', 84, 'Pineapple|Ananas|Ananas|Ananas|Piña|Ananas|Ananás|Ananas|Ananas|Ananász|Ananas|Ананас|Ананас|Ananas'],
  ['lemon', 'fruit', 29, 1.1, 9.3, 0.3, 2.8, 'piece', 58, 'Lemon|Lămâie|Zitrone|Citron|Limón|Limone|Limão|Citroen|Cytryna|Citrom|Citron|Лимон|Лимон|Limon'],
  ['avocado', 'fruit', 160, 2, 8.5, 14.7, 6.7, 'piece', 150, 'Avocado|Avocado|Avocado|Avocat|Aguacate|Avocado|Abacate|Avocado|Awokado|Avokádó|Avokádo|Авокадо|Авокадо|Avokado'],
  ['dates', 'fruit', 282, 2.5, 75, 0.4, 8, 'piece', 7, 'Dates (dried)|Curmale|Datteln|Dattes|Dátiles|Datteri|Tâmaras|Dadels|Daktyle|Datolya|Datle|Фурми|Фініки|Hurma'],
  ['raisins', 'fruit', 299, 3.1, 79, 0.5, 3.7, 'handful', 30, 'Raisins|Stafide|Rosinen|Raisins secs|Pasas|Uvetta|Passas|Rozijnen|Rodzynki|Mazsola|Rozinky|Стафиди|Родзинки|Kuru üzüm'],

  ['tomato', 'vegetables', 18, 0.9, 3.9, 0.2, 1.2, 'piece', 123, 'Tomato|Roșie|Tomate|Tomate|Tomate|Pomodoro|Tomate|Tomaat|Pomidor|Paradicsom|Rajče|Домат|Помідор|Domates'],
  ['cucumber', 'vegetables', 15, 0.7, 3.6, 0.1, 0.5, 'piece', 300, 'Cucumber|Castravete|Gurke|Concombre|Pepino|Cetriolo|Pepino|Komkommer|Ogórek|Uborka|Okurka|Краставица|Огірок|Salatalık'],
  ['pepper', 'vegetables', 31, 1, 6, 0.3, 2.1, 'piece', 120, 'Bell pepper|Ardei gras|Paprika|Poivron|Pimiento|Peperone|Pimento|Paprika|Papryka|Kaliforniai paprika|Paprika|Чушка|Болгарський перець|Dolmalık biber'],
  ['carrot', 'vegetables', 41, 0.9, 9.6, 0.2, 2.8, 'piece', 61, 'Carrot|Morcov|Karotte|Carotte|Zanahoria|Carota|Cenoura|Wortel|Marchew|Sárgarépa|Mrkev|Морков|Морква|Havuç'],
  ['potato', 'vegetables', 87, 1.9, 20.1, 0.1, 1.8, 'piece', 150, 'Potato (boiled)|Cartof fiert|Kartoffel (gekocht)|Pomme de terre (cuite)|Patata (cocida)|Patata (lessa)|Batata (cozida)|Aardappel (gekookt)|Ziemniak (gotowany)|Burgonya (főtt)|Brambor (vařený)|Картоф (варен)|Картопля (варена)|Patates (haşlanmış)'],
  ['sweet-potato', 'vegetables', 90, 2, 20.7, 0.2, 3.3, 'piece', 130, 'Sweet potato (baked)|Cartof dulce copt|Süßkartoffel (gebacken)|Patate douce (au four)|Boniato (asado)|Patata dolce (al forno)|Batata-doce (assada)|Zoete aardappel (gebakken)|Batat (pieczony)|Édesburgonya (sült)|Batáty (pečené)|Сладък картоф (печен)|Батат (печений)|Tatlı patates (fırın)'],
  ['onion', 'vegetables', 40, 1.1, 9.3, 0.1, 1.7, 'piece', 110, 'Onion|Ceapă|Zwiebel|Oignon|Cebolla|Cipolla|Cebola|Ui|Cebula|Hagyma|Cibule|Лук|Цибуля|Soğan'],
  ['broccoli', 'vegetables', 34, 2.8, 6.6, 0.4, 2.6, 'cup', 91, 'Broccoli|Broccoli|Brokkoli|Brocoli|Brócoli|Broccoli|Brócolis|Broccoli|Brokuły|Brokkoli|Brokolice|Броколи|Броколі|Brokoli'],
  ['cauliflower', 'vegetables', 25, 1.9, 5, 0.3, 2, 'cup', 107, 'Cauliflower|Conopidă|Blumenkohl|Chou-fleur|Coliflor|Cavolfiore|Couve-flor|Bloemkool|Kalafior|Karfiol|Květák|Карфиол|Цвітна капуста|Karnabahar'],
  ['cabbage', 'vegetables', 25, 1.3, 5.8, 0.1, 2.5, 'cup', 89, 'Cabbage|Varză|Weißkohl|Chou|Repollo|Cavolo|Repolho|Kool|Kapusta|Káposzta|Zelí|Зеле|Капуста|Lahana'],
  ['spinach', 'vegetables', 23, 2.9, 3.6, 0.4, 2.2, 'cup', 30, 'Spinach|Spanac|Spinat|Épinards|Espinacas|Spinaci|Espinafre|Spinazie|Szpinak|Spenót|Špenát|Спанак|Шпинат|Ispanak'],
  ['lettuce', 'vegetables', 15, 1.4, 2.9, 0.2, 1.3, 'cup', 36, 'Lettuce|Salată verde|Kopfsalat|Laitue|Lechuga|Lattuga|Alface|Sla|Sałata|Fejes saláta|Hlávkový salát|Маруля|Салат латук|Marul'],
  ['zucchini', 'vegetables', 17, 1.2, 3.1, 0.3, 1, 'piece', 200, 'Zucchini|Dovlecel|Zucchini|Courgette|Calabacín|Zucchina|Abobrinha|Courgette|Cukinia|Cukkini|Cuketa|Тиквичка|Кабачок|Kabak'],
  ['eggplant', 'vegetables', 25, 1, 5.9, 0.2, 3, 'cup', 82, 'Eggplant|Vânătă|Aubergine|Aubergine|Berenjena|Melanzana|Berinjela|Aubergine|Bakłażan|Padlizsán|Lilek|Патладжан|Баклажан|Patlıcan'],
  ['green-beans', 'vegetables', 31, 1.8, 7, 0.2, 2.7, 'cup', 100, 'Green beans|Fasole verde|Grüne Bohnen|Haricots verts|Judías verdes|Fagiolini|Feijão-verde|Sperziebonen|Fasolka szparagowa|Zöldbab|Fazolové lusky|Зелен боб|Стручкова квасоля|Taze fasulye'],
  ['peas', 'vegetables', 81, 5.4, 14.5, 0.4, 5.1, 'cup', 145, 'Green peas|Mazăre|Erbsen|Petits pois|Guisantes|Piselli|Ervilhas|Doperwten|Groszek|Zöldborsó|Hrášek|Грах|Зелений горошок|Bezelye'],
  ['corn', 'vegetables', 86, 3.3, 19, 1.4, 2.7, 'piece', 90, 'Sweet corn|Porumb dulce|Zuckermais|Maïs doux|Maíz dulce|Mais dolce|Milho doce|Maïs|Kukurydza|Csemegekukorica|Kukuřice|Царевица|Кукурудза|Mısır'],
  ['mushrooms', 'vegetables', 22, 3.1, 3.3, 0.3, 1, 'cup', 70, 'Mushrooms|Ciuperci|Champignons|Champignons|Champiñones|Funghi|Cogumelos|Champignons|Pieczarki|Gomba|Žampiony|Гъби|Печериці|Mantar'],
  ['beetroot', 'vegetables', 43, 1.6, 9.6, 0.2, 2.8, 'piece', 82, 'Beetroot|Sfeclă roșie|Rote Bete|Betterave|Remolacha|Barbabietola|Beterraba|Rode biet|Burak|Cékla|Červená řepa|Цвекло|Буряк|Pancar'],
  ['pickles', 'vegetables', 11, 0.3, 2.3, 0.2, 1.2, 'piece', 35, 'Pickled cucumber|Castravete murat|Essiggurke|Cornichon|Pepinillo encurtido|Cetriolino sottaceto|Pepino em conserva|Augurk|Ogórek kiszony|Savanyú uborka|Kyselá okurka|Кисела краставичка|Маринований огірок|Salatalık turşusu'],

  ['white-bread', 'grains', 265, 9, 49, 3.2, 2.7, 'slice', 30, 'White bread|Pâine albă|Weißbrot|Pain blanc|Pan blanco|Pane bianco|Pão branco|Witbrood|Chleb pszenny|Fehér kenyér|Bílý chléb|Бял хляб|Білий хліб|Beyaz ekmek'],
  ['wholemeal-bread', 'grains', 247, 13, 41, 3.4, 7, 'slice', 32, 'Wholemeal bread|Pâine integrală|Vollkornbrot|Pain complet|Pan integral|Pane integrale|Pão integral|Volkorenbrood|Chleb pełnoziarnisty|Teljes kiőrlésű kenyér|Celozrnný chléb|Пълнозърнест хляб|Цільнозерновий хліб|Tam buğday ekmeği'],
  ['rye-bread', 'grains', 259, 8.5, 48, 3.3, 5.8, 'slice', 32, 'Rye bread|Pâine de secară|Roggenbrot|Pain de seigle|Pan de centeno|Pane di segale|Pão de centeio|Roggebrood|Chleb żytni|Rozskenyér|Žitný chléb|Ръжен хляб|Житній хліб|Çavdar ekmeği'],
  ['tortilla', 'grains', 312, 8.3, 52, 8, 3.5, 'piece', 45, 'Wheat tortilla|Lipie tortilla|Weizentortilla|Tortilla de blé|Tortilla de trigo|Tortilla di frumento|Tortilha de trigo|Tarwetortilla|Tortilla pszenna|Búzatortilla|Pšeničná tortilla|Пшенична тортила|Пшенична тортилья|Buğday tortilla'],
  ['pasta-cooked', 'grains', 158, 5.8, 31, 0.9, 1.8, 'cup', 140, 'Pasta (cooked)|Paste fierte|Nudeln (gekocht)|Pâtes (cuites)|Pasta (cocida)|Pasta (cotta)|Massa (cozida)|Pasta (gekookt)|Makaron (gotowany)|Tészta (főtt)|Těstoviny (vařené)|Паста (варена)|Макарони (варені)|Makarna (haşlanmış)'],
  ['pasta-dry', 'grains', 371, 13, 75, 1.5, 3.2, 'serving', 80, 'Pasta (dry)|Paste crude|Nudeln (roh)|Pâtes (crues)|Pasta (seca)|Pasta (cruda)|Massa (crua)|Pasta (ongekookt)|Makaron (suchy)|Tészta (száraz)|Těstoviny (suché)|Паста (суха)|Макарони (сухі)|Makarna (kuru)'],
  ['rice-cooked', 'grains', 130, 2.7, 28, 0.3, 0.4, 'cup', 158, 'White rice (cooked)|Orez alb fiert|Weißer Reis (gekocht)|Riz blanc (cuit)|Arroz blanco (cocido)|Riso bianco (cotto)|Arroz branco (cozido)|Witte rijst (gekookt)|Ryż biały (gotowany)|Fehér rizs (főtt)|Bílá rýže (vařená)|Бял ориз (варен)|Білий рис (варений)|Beyaz pirinç (pişmiş)'],
  ['brown-rice-cooked', 'grains', 112, 2.6, 23, 0.9, 1.8, 'cup', 195, 'Brown rice (cooked)|Orez brun fiert|Naturreis (gekocht)|Riz complet (cuit)|Arroz integral (cocido)|Riso integrale (cotto)|Arroz integral (cozido)|Zilvervliesrijst (gekookt)|Ryż brązowy (gotowany)|Barna rizs (főtt)|Natural rýže (vařená)|Кафяв ориз (варен)|Бурий рис (варений)|Esmer pirinç (pişmiş)'],
  ['rice-dry', 'grains', 365, 7.1, 80, 0.7, 1.3, 'serving', 75, 'Rice (dry)|Orez crud|Reis (roh)|Riz (cru)|Arroz (crudo)|Riso (crudo)|Arroz (cru)|Rijst (ongekookt)|Ryż (suchy)|Rizs (nyers)|Rýže (syrová)|Ориз (суров)|Рис (сухий)|Pirinç (çiğ)'],
  ['oats', 'grains', 389, 16.9, 66, 6.9, 10.6, 'serving', 40, 'Rolled oats|Fulgi de ovăz|Haferflocken|Flocons d’avoine|Copos de avena|Fiocchi d’avena|Flocos de aveia|Havermout|Płatki owsiane|Zabpehely|Ovesné vločky|Овесени ядки|Вівсяні пластівці|Yulaf ezmesi'],
  ['cornflakes', 'grains', 357, 7.5, 84, 0.4, 3.3, 'serving', 30, 'Cornflakes|Fulgi de porumb|Cornflakes|Pétales de maïs|Copos de maíz|Fiocchi di mais|Flocos de milho|Cornflakes|Płatki kukurydziane|Kukoricapehely|Kukuřičné lupínky|Корнфлейкс|Кукурудзяні пластівці|Mısır gevreği'],
  ['muesli', 'grains', 367, 10, 66, 6, 7.3, 'serving', 50, 'Muesli|Musli|Müsli|Muesli|Muesli|Muesli|Muesli|Muesli|Musli|Müzli|Müsli|Мюсли|Мюслі|Müsli'],
  ['polenta', 'grains', 70, 1.6, 15, 0.3, 0.8, 'cup', 240, 'Polenta (cooked)|Mămăligă|Polenta (gekocht)|Polenta (cuite)|Polenta (cocida)|Polenta (cotta)|Polenta (cozida)|Polenta (gekookt)|Polenta (gotowana)|Puliszka|Polenta (vařená)|Качамак|Мамалига|Mısır lapası'],
  ['couscous', 'grains', 112, 3.8, 23, 0.2, 1.4, 'cup', 157, 'Couscous (cooked)|Cuscus fiert|Couscous (gekocht)|Couscous (cuit)|Cuscús (cocido)|Cuscus (cotto)|Cuscuz (cozido)|Couscous (gekookt)|Kuskus (gotowany)|Kuszkusz (főtt)|Kuskus (vařený)|Кускус (варен)|Кускус (варений)|Kuskus (pişmiş)'],
  ['quinoa', 'grains', 120, 4.4, 21.3, 1.9, 2.8, 'cup', 185, 'Quinoa (cooked)|Quinoa fiartă|Quinoa (gekocht)|Quinoa (cuit)|Quinoa (cocida)|Quinoa (cotta)|Quinoa (cozida)|Quinoa (gekookt)|Komosa ryżowa (gotowana)|Quinoa (főtt)|Quinoa (vařená)|Киноа (варена)|Кіноа (варена)|Kinoa (pişmiş)'],
  ['bulgur', 'grains', 83, 3.1, 18.6, 0.2, 4.5, 'cup', 182, 'Bulgur (cooked)|Bulgur fiert|Bulgur (gekocht)|Boulgour (cuit)|Bulgur (cocido)|Bulgur (cotto)|Bulgur (cozido)|Bulgur (gekookt)|Bulgur (gotowany)|Bulgur (főtt)|Bulgur (vařený)|Булгур (варен)|Булгур (варений)|Bulgur (pişmiş)'],
  ['flour', 'grains', 364, 10.3, 76, 1, 2.7, 'tbsp', 8, 'Wheat flour|Făină albă|Weizenmehl|Farine de blé|Harina de trigo|Farina di frumento|Farinha de trigo|Tarwebloem|Mąka pszenna|Búzaliszt|Pšeničná mouka|Пшенично брашно|Пшеничне борошно|Buğday unu'],
  ['croissant', 'grains', 406, 8.2, 45.8, 21, 2.6, 'piece', 57, 'Croissant|Croissant|Croissant|Croissant|Cruasán|Cornetto|Croissant|Croissant|Rogalik francuski|Croissant|Croissant|Кроасан|Круасан|Kruvasan'],

  ['egg', 'dairy', 143, 12.6, 0.7, 9.5, 0, 'piece', 50, 'Egg|Ou|Ei|Œuf|Huevo|Uovo|Ovo|Ei|Jajko|Tojás|Vejce|Яйце|Яйце|Yumurta'],
  ['egg-white', 'dairy', 52, 10.9, 0.7, 0.2, 0, 'piece', 33, 'Egg white|Albuș|Eiweiß|Blanc d’œuf|Clara de huevo|Albume|Clara de ovo|Eiwit|Białko jaja|Tojásfehérje|Bílek|Белтък|Яєчний білок|Yumurta akı'],
  ['milk', 'dairy', 61, 3.2, 4.8, 3.3, 0, 'glass', 250, 'Whole milk|Lapte integral|Vollmilch|Lait entier|Leche entera|Latte intero|Leite gordo|Volle melk|Mleko pełne|Teljes tej|Plnotučné mléko|Пълномаслено мляко|Незбиране молоко|Tam yağlı süt'],
  ['milk-low', 'dairy', 47, 3.4, 4.9, 1.5, 0, 'glass', 250, 'Semi-skimmed milk (1.5%)|Lapte 1,5%|Fettarme Milch (1,5 %)|Lait demi-écrémé|Leche semidesnatada|Latte parzialmente scremato|Leite meio-gordo|Halfvolle melk|Mleko 1,5%|Félzsíros tej (1,5%)|Polotučné mléko|Мляко 1,5%|Молоко 1,5%|Yarım yağlı süt'],
  ['yogurt', 'dairy', 61, 3.5, 4.7, 3.3, 0, 'piece', 150, 'Plain yogurt|Iaurt natural|Naturjoghurt|Yaourt nature|Yogur natural|Yogurt bianco|Iogurte natural|Yoghurt naturel|Jogurt naturalny|Natúr joghurt|Bílý jogurt|Кисело мляко|Натуральний йогурт|Sade yoğurt'],
  ['greek-yogurt', 'dairy', 73, 9.9, 3.9, 2, 0, 'piece', 170, 'Greek yogurt (2%)|Iaurt grecesc 2%|Griechischer Joghurt (2 %)|Yaourt grec (2 %)|Yogur griego (2 %)|Yogurt greco (2%)|Iogurte grego (2%)|Griekse yoghurt (2%)|Jogurt grecki (2%)|Görög joghurt (2%)|Řecký jogurt (2 %)|Гръцко кисело мляко (2%)|Грецький йогурт (2%)|Süzme yoğurt (%2)'],
  ['kefir', 'dairy', 50, 3.3, 4.7, 2, 0, 'glass', 250, 'Kefir|Chefir|Kefir|Kéfir|Kéfir|Kefir|Kefir|Kefir|Kefir|Kefir|Kefír|Кефир|Кефір|Kefir'],
  ['cottage-cheese', 'dairy', 98, 11.1, 3.4, 4.3, 0, 'cup', 225, 'Cottage cheese|Brânză de vaci|Hüttenkäse|Cottage cheese|Requesón|Fiocchi di latte|Queijo cottage|Hüttenkaas|Serek wiejski|Túró|Cottage sýr|Извара|Кисломолочний сир|Lor peyniri'],
  ['feta', 'dairy', 264, 14.2, 4.1, 21.3, 0, 'slice', 30, 'Feta / brine cheese|Telemea|Feta (Schafskäse)|Feta|Queso feta|Feta|Queijo feta|Feta|Ser feta|Feta (juhsajt)|Balkánský sýr|Сирене|Бринза|Beyaz peynir'],
  ['hard-cheese', 'dairy', 380, 25, 1.5, 30, 0, 'slice', 20, 'Hard cheese (cheddar, gouda)|Cașcaval|Hartkäse (Gouda)|Fromage à pâte dure|Queso curado|Formaggio stagionato|Queijo curado|Harde kaas|Ser żółty|Kemény sajt|Tvrdý sýr|Кашкавал|Твердий сир|Kaşar peyniri'],
  ['mozzarella', 'dairy', 280, 22, 2.2, 21, 0, 'slice', 28, 'Mozzarella|Mozzarella|Mozzarella|Mozzarella|Mozzarella|Mozzarella|Mozzarella|Mozzarella|Mozzarella|Mozzarella|Mozzarella|Моцарела|Моцарела|Mozzarella'],
  ['parmesan', 'dairy', 431, 38, 4.1, 28.6, 0, 'tbsp', 5, 'Parmesan|Parmezan|Parmesan|Parmesan|Parmesano|Parmigiano|Parmesão|Parmezaan|Parmezan|Parmezán|Parmazán|Пармезан|Пармезан|Parmesan'],
  ['sour-cream', 'dairy', 204, 2.7, 3.6, 20, 0, 'tbsp', 15, 'Sour cream (20%)|Smântână 20%|Saure Sahne (20 %)|Crème fraîche (20 %)|Nata agria (20 %)|Panna acida (20%)|Natas azedas (20%)|Zure room (20%)|Śmietana 20%|Tejföl (20%)|Zakysaná smetana (20 %)|Сметана 20%|Сметана 20%|Ekşi krema (%20)'],
  ['cream-cheese', 'dairy', 342, 6, 4, 34, 0, 'tbsp', 15, 'Cream cheese|Cremă de brânză|Frischkäse|Fromage à la crème|Queso crema|Formaggio spalmabile|Queijo creme|Roomkaas|Serek śmietankowy|Krémsajt|Smetanový sýr|Крема сирене|Вершковий сир|Krem peynir'],
  ['ricotta', 'dairy', 174, 11.3, 3, 13, 0, 'serving', 100, 'Ricotta|Urdă|Ricotta|Ricotta|Ricota|Ricotta|Ricota|Ricotta|Ricotta|Ricotta|Ricotta|Рикота|Рікота|Lor (ricotta)'],

  ['chicken-breast', 'meat', 165, 31, 0, 3.6, 0, 'serving', 120, 'Chicken breast (cooked)|Piept de pui gătit|Hähnchenbrust (gegart)|Blanc de poulet (cuit)|Pechuga de pollo (cocinada)|Petto di pollo (cotto)|Peito de frango (cozinhado)|Kipfilet (gegaard)|Pierś z kurczaka (gotowana)|Csirkemell (sült)|Kuřecí prsa (tepelně upravená)|Пилешко филе (готово)|Куряче філе (приготоване)|Tavuk göğsü (pişmiş)'],
  ['chicken-breast-raw', 'meat', 120, 22.5, 0, 2.6, 0, 'serving', 150, 'Chicken breast (raw)|Piept de pui crud|Hähnchenbrust (roh)|Blanc de poulet (cru)|Pechuga de pollo (cruda)|Petto di pollo (crudo)|Peito de frango (cru)|Kipfilet (rauw)|Pierś z kurczaka (surowa)|Csirkemell (nyers)|Kuřecí prsa (syrová)|Пилешко филе (сурово)|Куряче філе (сире)|Tavuk göğsü (çiğ)'],
  ['chicken-thigh', 'meat', 209, 26, 0, 10.9, 0, 'piece', 90, 'Chicken thigh (cooked, skinless)|Pulpă de pui gătită fără piele|Hähnchenschenkel (gegart, ohne Haut)|Cuisse de poulet (cuite, sans peau)|Muslo de pollo (cocinado, sin piel)|Coscia di pollo (cotta, senza pelle)|Coxa de frango (cozinhada, sem pele)|Kippendij (gegaard, zonder vel)|Udko z kurczaka (bez skóry)|Csirkecomb (bőr nélkül, sült)|Kuřecí stehno (bez kůže)|Пилешко бутче (без кожа)|Куряче стегно (без шкіри)|Tavuk but (derisiz, pişmiş)'],
  ['turkey-breast', 'meat', 147, 30, 0, 2.1, 0, 'serving', 120, 'Turkey breast (cooked)|Piept de curcan gătit|Putenbrust (gegart)|Blanc de dinde (cuit)|Pechuga de pavo (cocinada)|Petto di tacchino (cotto)|Peito de peru (cozinhado)|Kalkoenfilet (gegaard)|Pierś z indyka (gotowana)|Pulykamell (sült)|Krůtí prsa (tepelně upravená)|Пуешко филе (готово)|Філе індички (приготоване)|Hindi göğsü (pişmiş)'],
  ['pork-chop', 'meat', 242, 27, 0, 14, 0, 'serving', 120, 'Pork chop (cooked)|Cotlet de porc gătit|Schweinekotelett (gegart)|Côte de porc (cuite)|Chuleta de cerdo (cocinada)|Braciola di maiale (cotta)|Costeleta de porco (cozinhada)|Varkenskotelet (gegaard)|Kotlet schabowy bez panierki|Sertéskaraj (sült)|Vepřová kotleta (tepelně upravená)|Свинска пържола (готова)|Свиняча відбивна (приготована)|Domuz pirzola (pişmiş)'],
  ['beef-steak', 'meat', 217, 26, 0, 12, 0, 'serving', 150, 'Beef steak (grilled)|Friptură de vită la grătar|Rindersteak (gegrillt)|Steak de bœuf (grillé)|Filete de ternera (a la parrilla)|Bistecca di manzo (alla griglia)|Bife de vaca (grelhado)|Biefstuk (gegrild)|Stek wołowy (grillowany)|Marhasteak (grillezett)|Hovězí steak (grilovaný)|Телешка пържола (на скара)|Яловичий стейк (гриль)|Dana biftek (ızgara)'],
  ['ground-beef', 'meat', 250, 26, 0, 15, 0, 'serving', 100, 'Ground beef 15% (cooked)|Carne tocată de vită gătită|Rinderhack (gegart)|Bœuf haché 15 % (cuit)|Carne picada de ternera (cocinada)|Macinato di manzo (cotto)|Carne picada de vaca (cozinhada)|Rundergehakt (gegaard)|Mielona wołowina (smażona)|Darált marhahús (sült)|Mleté hovězí (tepelně upravené)|Телешка кайма (готова)|Яловичий фарш (приготований)|Dana kıyma (pişmiş)'],
  ['ham', 'meat', 145, 21, 1.5, 6, 0, 'slice', 15, 'Cooked ham|Șuncă presată|Kochschinken|Jambon blanc|Jamón cocido|Prosciutto cotto|Fiambre|Gekookte ham|Szynka gotowana|Főtt sonka|Šunka|Шунка|Шинка варена|Haşlanmış jambon'],
  ['bacon', 'meat', 541, 37, 1.4, 42, 0, 'slice', 8, 'Bacon (fried)|Bacon prăjit|Speck (gebraten)|Bacon (grillé)|Beicon (frito)|Pancetta (fritta)|Bacon (frito)|Bacon (gebakken)|Boczek (smażony)|Bacon (sült)|Slanina (smažená)|Бекон (пържен)|Бекон (смажений)|Bacon (kızarmış)'],
  ['salami', 'meat', 390, 22, 2, 33, 0, 'slice', 10, 'Salami|Salam|Salami|Saucisson sec|Salami|Salame|Salame|Salami|Salami|Szalámi|Salám|Салам|Салямі|Salam'],
  ['frankfurter', 'meat', 290, 11, 2, 26, 0, 'piece', 45, 'Frankfurter|Crenvurșt|Wiener Würstchen|Saucisse de Francfort|Salchicha de Fráncfort|Würstel|Salsicha|Knakworst|Parówka|Virsli|Párek|Кренвирш|Сосиска|Sosis'],
  ['lamb', 'meat', 294, 25, 0, 21, 0, 'serving', 120, 'Lamb (cooked)|Miel gătit|Lammfleisch (gegart)|Agneau (cuit)|Cordero (cocinado)|Agnello (cotto)|Borrego (cozinhado)|Lamsvlees (gegaard)|Jagnięcina (gotowana)|Bárányhús (sült)|Jehněčí (tepelně upravené)|Агнешко (готово)|Баранина (приготована)|Kuzu eti (pişmiş)'],
  ['chicken-liver', 'meat', 172, 25, 1, 6.5, 0, 'serving', 100, 'Chicken liver (cooked)|Ficat de pui gătit|Hühnerleber (gegart)|Foie de volaille (cuit)|Hígado de pollo (cocinado)|Fegatini di pollo (cotti)|Fígado de frango (cozinhado)|Kippenlever (gegaard)|Wątróbka drobiowa (smażona)|Csirkemáj (sült)|Kuřecí játra (tepelně upravená)|Пилешки дробчета (готови)|Куряча печінка (приготована)|Tavuk ciğeri (pişmiş)'],
  ['pate', 'meat', 319, 14, 2, 28, 0, 'tbsp', 15, 'Liver pâté|Pateu de ficat|Leberpastete|Pâté de foie|Paté de hígado|Paté di fegato|Patê de fígado|Leverpastei|Pasztet z wątróbki|Májpástétom|Játrová paštika|Пастет|Печінковий паштет|Ciğer ezmesi'],

  ['salmon', 'fish', 206, 22, 0, 12.4, 0, 'serving', 150, 'Salmon (cooked)|Somon gătit|Lachs (gegart)|Saumon (cuit)|Salmón (cocinado)|Salmone (cotto)|Salmão (cozinhado)|Zalm (gegaard)|Łosoś (pieczony)|Lazac (sült)|Losos (tepelně upravený)|Сьомга (готова)|Лосось (приготований)|Somon (pişmiş)'],
  ['tuna-water', 'fish', 116, 25.5, 0, 0.8, 0, 'can', 120, 'Tuna in water (drained)|Ton în suc propriu|Thunfisch im eigenen Saft|Thon au naturel|Atún al natural|Tonno al naturale|Atum ao natural|Tonijn op water|Tuńczyk w sosie własnym|Tonhal saját lében|Tuňák ve vlastní šťávě|Риба тон в собствен сос|Тунець у власному соку|Su ile ton balığı'],
  ['tuna-oil', 'fish', 198, 29, 0, 8.2, 0, 'can', 120, 'Tuna in oil (drained)|Ton în ulei|Thunfisch in Öl|Thon à l’huile|Atún en aceite|Tonno sott’olio|Atum em óleo|Tonijn in olie|Tuńczyk w oleju|Tonhal olajban|Tuňák v oleji|Риба тон в олио|Тунець в олії|Yağlı ton balığı'],
  ['cod', 'fish', 105, 22.8, 0, 0.9, 0, 'serving', 150, 'Cod (cooked)|Cod gătit|Kabeljau (gegart)|Cabillaud (cuit)|Bacalao fresco (cocinado)|Merluzzo (cotto)|Bacalhau fresco (cozinhado)|Kabeljauw (gegaard)|Dorsz (pieczony)|Tőkehal (sült)|Treska (tepelně upravená)|Треска (готова)|Тріска (приготована)|Morina (pişmiş)'],
  ['mackerel', 'fish', 262, 24, 0, 17.8, 0, 'serving', 100, 'Mackerel (cooked)|Macrou gătit|Makrele (gegart)|Maquereau (cuit)|Caballa (cocinada)|Sgombro (cotto)|Cavala (cozinhada)|Makreel (gegaard)|Makrela (pieczona)|Makréla (sült)|Makrela (tepelně upravená)|Скумрия (готова)|Скумбрія (приготована)|Uskumru (pişmiş)'],
  ['sardines', 'fish', 208, 24.6, 0, 11.5, 0, 'can', 90, 'Sardines in oil (drained)|Sardine în ulei|Sardinen in Öl|Sardines à l’huile|Sardinas en aceite|Sardine sott’olio|Sardinhas em óleo|Sardines in olie|Sardynki w oleju|Szardínia olajban|Sardinky v oleji|Сардини в олио|Сардини в олії|Yağlı sardalya'],
  ['shrimp', 'fish', 99, 24, 0.2, 0.3, 0, 'serving', 100, 'Shrimp (cooked)|Creveți gătiți|Garnelen (gegart)|Crevettes (cuites)|Gambas (cocidas)|Gamberi (cotti)|Camarão (cozido)|Garnalen (gekookt)|Krewetki (gotowane)|Garnéla (főtt)|Krevety (vařené)|Скариди (варени)|Креветки (варені)|Karides (pişmiş)'],
  ['trout', 'fish', 168, 24, 0, 7.4, 0, 'serving', 150, 'Trout (cooked)|Păstrăv gătit|Forelle (gegart)|Truite (cuite)|Trucha (cocinada)|Trota (cotta)|Truta (cozinhada)|Forel (gegaard)|Pstrąg (pieczony)|Pisztráng (sült)|Pstruh (tepelně upravený)|Пъстърва (готова)|Форель (приготована)|Alabalık (pişmiş)'],
  ['carp', 'fish', 162, 22.9, 0, 7.2, 0, 'serving', 150, 'Carp (cooked)|Crap gătit|Karpfen (gegart)|Carpe (cuite)|Carpa (cocinada)|Carpa (cotta)|Carpa (cozinhada)|Karper (gegaard)|Karp (smażony bez panierki)|Ponty (sült)|Kapr (tepelně upravený)|Шаран (готов)|Короп (приготований)|Sazan (pişmiş)'],
  ['fish-fingers', 'fish', 220, 12, 19, 10.5, 1, 'piece', 28, 'Fish fingers|Pește pane (batoane)|Fischstäbchen|Bâtonnets de poisson|Varitas de pescado|Bastoncini di pesce|Douradinhos|Vissticks|Paluszki rybne|Halrudacska|Rybí prsty|Рибни пръчици|Рибні палички|Balık kroket'],

  ['lentils', 'legumes', 116, 9, 20, 0.4, 7.9, 'cup', 198, 'Lentils (cooked)|Linte fiartă|Linsen (gekocht)|Lentilles (cuites)|Lentejas (cocidas)|Lenticchie (cotte)|Lentilhas (cozidas)|Linzen (gekookt)|Soczewica (gotowana)|Lencse (főtt)|Čočka (vařená)|Леща (варена)|Сочевиця (варена)|Mercimek (haşlanmış)'],
  ['chickpeas', 'legumes', 164, 8.9, 27.4, 2.6, 7.6, 'cup', 164, 'Chickpeas (cooked)|Năut fiert|Kichererbsen (gekocht)|Pois chiches (cuits)|Garbanzos (cocidos)|Ceci (cotti)|Grão-de-bico (cozido)|Kikkererwten (gekookt)|Ciecierzyca (gotowana)|Csicseriborsó (főtt)|Cizrna (vařená)|Нахут (варен)|Нут (варений)|Nohut (haşlanmış)'],
  ['white-beans', 'legumes', 139, 9.7, 25, 0.4, 6.3, 'cup', 179, 'White beans (cooked)|Fasole albă fiartă|Weiße Bohnen (gekocht)|Haricots blancs (cuits)|Alubias blancas (cocidas)|Fagioli cannellini (cotti)|Feijão-branco (cozido)|Witte bonen (gekookt)|Biała fasola (gotowana)|Fehér bab (főtt)|Bílé fazole (vařené)|Бял боб (варен)|Біла квасоля (варена)|Kuru fasulye (haşlanmış)'],
  ['kidney-beans', 'legumes', 127, 8.7, 22.8, 0.5, 6.4, 'cup', 177, 'Red kidney beans (cooked)|Fasole roșie fiartă|Kidneybohnen (gekocht)|Haricots rouges (cuits)|Alubias rojas (cocidas)|Fagioli rossi (cotti)|Feijão-vermelho (cozido)|Kidneybonen (gekookt)|Czerwona fasola (gotowana)|Vörösbab (főtt)|Červené fazole (vařené)|Червен боб (варен)|Червона квасоля (варена)|Barbunya (haşlanmış)'],
  ['hummus', 'legumes', 166, 7.9, 14.3, 9.6, 6, 'tbsp', 15, 'Hummus|Humus|Hummus|Houmous|Hummus|Hummus|Húmus|Hummus|Hummus|Humusz|Hummus|Хумус|Хумус|Humus'],
  ['tofu', 'legumes', 144, 15.8, 2.8, 8.7, 2.3, 'serving', 100, 'Tofu (firm)|Tofu|Tofu (fest)|Tofu (ferme)|Tofu (firme)|Tofu (compatto)|Tofu (firme)|Tofu (stevig)|Tofu (twarde)|Tofu (kemény)|Tofu (pevné)|Тофу|Тофу|Tofu'],
  ['soy-milk', 'legumes', 33, 2.9, 1.7, 1.6, 0.4, 'glass', 250, 'Soy drink (unsweetened)|Băutură de soia neîndulcită|Sojadrink (ungesüßt)|Boisson au soja (non sucrée)|Bebida de soja (sin azúcar)|Bevanda di soia (senza zucchero)|Bebida de soja (sem açúcar)|Sojadrink (ongezoet)|Napój sojowy (niesłodzony)|Szójaital (cukrozatlan)|Sójový nápoj (neslazený)|Соева напитка (без захар)|Соєвий напій (без цукру)|Soya içeceği (şekersiz)'],

  ['almonds', 'nuts', 579, 21, 21.6, 50, 12.5, 'handful', 30, 'Almonds|Migdale|Mandeln|Amandes|Almendras|Mandorle|Amêndoas|Amandelen|Migdały|Mandula|Mandle|Бадеми|Мигдаль|Badem'],
  ['walnuts', 'nuts', 654, 15.2, 13.7, 65, 6.7, 'handful', 30, 'Walnuts|Nuci|Walnüsse|Noix|Nueces|Noci|Nozes|Walnoten|Orzechy włoskie|Dió|Vlašské ořechy|Орехи|Волоські горіхи|Ceviz'],
  ['peanuts', 'nuts', 585, 23.7, 21.5, 49.7, 8, 'handful', 30, 'Peanuts (roasted)|Arahide prăjite|Erdnüsse (geröstet)|Cacahuètes (grillées)|Cacahuetes (tostados)|Arachidi (tostate)|Amendoins (torrados)|Pinda’s (geroosterd)|Orzeszki ziemne (prażone)|Földimogyoró (pörkölt)|Arašídy (pražené)|Фъстъци (печени)|Арахіс (смажений)|Yer fıstığı (kavrulmuş)'],
  ['peanut-butter', 'nuts', 588, 25, 20, 50, 6, 'tbsp', 16, 'Peanut butter|Unt de arahide|Erdnussbutter|Beurre de cacahuète|Crema de cacahuete|Burro di arachidi|Manteiga de amendoim|Pindakaas|Masło orzechowe|Mogyoróvaj|Arašídové máslo|Фъстъчено масло|Арахісова паста|Fıstık ezmesi'],
  ['cashews', 'nuts', 553, 18.2, 30.2, 43.9, 3.3, 'handful', 30, 'Cashews|Caju|Cashewkerne|Noix de cajou|Anacardos|Anacardi|Cajus|Cashewnoten|Orzechy nerkowca|Kesudió|Kešu|Кашу|Кеш’ю|Kaju'],
  ['hazelnuts', 'nuts', 628, 15, 16.7, 60.8, 9.7, 'handful', 30, 'Hazelnuts|Alune de pădure|Haselnüsse|Noisettes|Avellanas|Nocciole|Avelãs|Hazelnoten|Orzechy laskowe|Mogyoró|Lískové ořechy|Лешници|Фундук|Fındık'],
  ['sunflower-seeds', 'nuts', 584, 20.8, 20, 51.5, 8.6, 'handful', 30, 'Sunflower seeds|Semințe de floarea-soarelui|Sonnenblumenkerne|Graines de tournesol|Pipas de girasol|Semi di girasole|Sementes de girassol|Zonnebloempitten|Pestki słonecznika|Napraforgómag|Slunečnicová semínka|Слънчогледови семки|Насіння соняшника|Ayçiçeği çekirdeği'],
  ['pumpkin-seeds', 'nuts', 559, 30, 10.7, 49, 6, 'handful', 30, 'Pumpkin seeds|Semințe de dovleac|Kürbiskerne|Graines de courge|Pipas de calabaza|Semi di zucca|Sementes de abóbora|Pompoenpitten|Pestki dyni|Tökmag|Dýňová semínka|Тиквени семки|Гарбузове насіння|Kabak çekirdeği'],
  ['chia-seeds', 'nuts', 486, 16.5, 42, 30.7, 34.4, 'tbsp', 12, 'Chia seeds|Semințe de chia|Chiasamen|Graines de chia|Semillas de chía|Semi di chia|Sementes de chia|Chiazaad|Nasiona chia|Chiamag|Chia semínka|Семена от чиа|Насіння чіа|Chia tohumu'],
  ['flax-seeds', 'nuts', 534, 18.3, 28.9, 42.2, 27.3, 'tbsp', 10, 'Flax seeds|Semințe de in|Leinsamen|Graines de lin|Semillas de lino|Semi di lino|Sementes de linhaça|Lijnzaad|Siemię lniane|Lenmag|Lněné semínko|Ленено семе|Насіння льону|Keten tohumu'],
  ['pistachios', 'nuts', 560, 20, 27.2, 45.3, 10.6, 'handful', 30, 'Pistachios|Fistic|Pistazien|Pistaches|Pistachos|Pistacchi|Pistácios|Pistachenoten|Pistacje|Pisztácia|Pistácie|Шам фъстък|Фісташки|Antep fıstığı'],

  ['olive-oil', 'fats', 884, 0, 0, 100, 0, 'tbsp', 14, 'Olive oil|Ulei de măsline|Olivenöl|Huile d’olive|Aceite de oliva|Olio d’oliva|Azeite|Olijfolie|Oliwa z oliwek|Olívaolaj|Olivový olej|Зехтин|Оливкова олія|Zeytinyağı'],
  ['sunflower-oil', 'fats', 884, 0, 0, 100, 0, 'tbsp', 14, 'Sunflower oil|Ulei de floarea-soarelui|Sonnenblumenöl|Huile de tournesol|Aceite de girasol|Olio di girasole|Óleo de girassol|Zonnebloemolie|Olej słonecznikowy|Napraforgóolaj|Slunečnicový olej|Слънчогледово олио|Соняшникова олія|Ayçiçek yağı'],
  ['butter', 'fats', 717, 0.9, 0.1, 81, 0, 'tbsp', 14, 'Butter|Unt|Butter|Beurre|Mantequilla|Burro|Manteiga|Boter|Masło|Vaj|Máslo|Масло|Вершкове масло|Tereyağı'],
  ['mayonnaise', 'fats', 680, 1, 0.6, 75, 0, 'tbsp', 14, 'Mayonnaise|Maioneză|Mayonnaise|Mayonnaise|Mayonesa|Maionese|Maionese|Mayonaise|Majonez|Majonéz|Majonéza|Майонеза|Майонез|Mayonez'],
  ['ketchup', 'fats', 101, 1, 25, 0.1, 0.3, 'tbsp', 17, 'Ketchup|Ketchup|Ketchup|Ketchup|Kétchup|Ketchup|Ketchup|Ketchup|Keczup|Ketchup|Kečup|Кетчуп|Кетчуп|Ketçap'],
  ['mustard', 'fats', 66, 4.4, 5.8, 4, 3.3, 'tsp', 5, 'Mustard|Muștar|Senf|Moutarde|Mostaza|Senape|Mostarda|Mosterd|Musztarda|Mustár|Hořčice|Горчица|Гірчиця|Hardal'],
  ['tomato-sauce', 'fats', 29, 1.3, 5.5, 0.2, 1.5, 'cup', 245, 'Tomato sauce (passata)|Sos de roșii (pasată)|Passierte Tomaten|Coulis de tomate|Tomate triturado|Passata di pomodoro|Polpa de tomate|Gezeefde tomaten|Passata pomidorowa|Paradicsompüré|Rajčatové pyré|Доматено пюре|Томатне пюре|Domates sosu'],

  ['dark-chocolate', 'sweets', 598, 7.8, 45.9, 42.6, 10.9, 'piece', 10, 'Dark chocolate (70%)|Ciocolată neagră 70%|Zartbitterschokolade (70 %)|Chocolat noir (70 %)|Chocolate negro (70 %)|Cioccolato fondente (70%)|Chocolate preto (70%)|Pure chocolade (70%)|Czekolada gorzka (70%)|Étcsokoládé (70%)|Hořká čokoláda (70 %)|Черен шоколад (70%)|Чорний шоколад (70%)|Bitter çikolata (%70)'],
  ['milk-chocolate', 'sweets', 535, 7.7, 59.4, 29.7, 3.4, 'piece', 10, 'Milk chocolate|Ciocolată cu lapte|Vollmilchschokolade|Chocolat au lait|Chocolate con leche|Cioccolato al latte|Chocolate de leite|Melkchocolade|Czekolada mleczna|Tejcsokoládé|Mléčná čokoláda|Млечен шоколад|Молочний шоколад|Sütlü çikolata'],
  ['sugar', 'sweets', 387, 0, 100, 0, 0, 'tsp', 4, 'Sugar|Zahăr|Zucker|Sucre|Azúcar|Zucchero|Açúcar|Suiker|Cukier|Cukor|Cukr|Захар|Цукор|Şeker'],
  ['honey', 'sweets', 304, 0.3, 82.4, 0, 0.2, 'tsp', 7, 'Honey|Miere|Honig|Miel|Miel|Miele|Mel|Honing|Miód|Méz|Med|Мед|Мед|Bal'],
  ['jam', 'sweets', 250, 0.4, 63, 0.1, 1, 'tbsp', 20, 'Jam|Gem|Konfitüre|Confiture|Mermelada|Marmellata|Compota|Jam|Dżem|Lekvár|Džem|Сладко|Варення|Reçel'],
  ['ice-cream', 'sweets', 207, 3.5, 23.6, 11, 0.7, 'scoop', 66, 'Vanilla ice cream|Înghețată de vanilie|Vanilleeis|Glace à la vanille|Helado de vainilla|Gelato alla vaniglia|Gelado de baunilha|Vanille-ijs|Lody waniliowe|Vaníliafagylalt|Vanilková zmrzlina|Ванилов сладолед|Ванільне морозиво|Vanilyalı dondurma'],
  ['biscuits', 'sweets', 480, 6, 68, 20, 2, 'piece', 10, 'Biscuits|Biscuiți|Kekse|Biscuits|Galletas|Biscotti|Bolachas|Koekjes|Herbatniki|Keksz|Sušenky|Бисквити|Печиво|Bisküvi'],
  ['chips', 'sweets', 536, 7, 53, 35, 4.8, 'handful', 30, 'Potato chips|Chipsuri|Kartoffelchips|Chips|Patatas fritas de bolsa|Patatine|Batatas fritas de pacote|Chips|Chipsy|Burgonyachips|Brambůrky|Чипс|Чипси|Patates cipsi'],
  ['popcorn', 'sweets', 387, 13, 78, 4.5, 14.5, 'cup', 8, 'Popcorn (air-popped)|Popcorn fără ulei|Popcorn (ohne Fett)|Pop-corn (sans matière grasse)|Palomitas (sin aceite)|Popcorn (senza olio)|Pipocas (sem óleo)|Popcorn (zonder olie)|Popcorn (bez tłuszczu)|Pattogatott kukorica (olaj nélkül)|Popcorn (bez oleje)|Пуканки (без олио)|Попкорн (без олії)|Patlamış mısır (yağsız)'],
  ['chocolate-cake', 'sweets', 371, 5, 51, 17, 2.8, 'slice', 80, 'Chocolate cake|Prăjitură cu ciocolată|Schokoladenkuchen|Gâteau au chocolat|Tarta de chocolate|Torta al cioccolato|Bolo de chocolate|Chocoladetaart|Ciasto czekoladowe|Csokoládétorta|Čokoládový dort|Шоколадова торта|Шоколадний торт|Çikolatalı kek'],
  ['gummies', 'sweets', 343, 6.9, 77, 0.2, 0, 'handful', 30, 'Gummy candy|Jeleuri|Fruchtgummi|Bonbons gélifiés|Gominolas|Caramelle gommose|Gomas|Winegums|Żelki|Gumicukor|Želé bonbony|Желирани бонбони|Желейні цукерки|Jelibon'],
  ['protein-bar', 'sweets', 360, 30, 35, 11, 4, 'piece', 60, 'Protein bar|Baton proteic|Proteinriegel|Barre protéinée|Barrita de proteínas|Barretta proteica|Barra de proteína|Proteïnereep|Baton proteinowy|Fehérjeszelet|Proteinová tyčinka|Протеиново блокче|Протеїновий батончик|Protein bar'],
  ['granola-bar', 'sweets', 471, 10, 64, 20, 5, 'piece', 25, 'Granola bar|Baton cu cereale|Müsliriegel|Barre de céréales|Barrita de cereales|Barretta ai cereali|Barra de cereais|Mueslireep|Baton zbożowy|Müzliszelet|Cereální tyčinka|Зърнено блокче|Злаковий батончик|Granola bar'],

  ['water', 'drinks', 0, 0, 0, 0, 0, 'glass', 250, 'Water|Apă|Wasser|Eau|Agua|Acqua|Água|Water|Woda|Víz|Voda|Вода|Вода|Su'],
  ['coffee', 'drinks', 2, 0.3, 0, 0, 0, 'cup', 240, 'Black coffee|Cafea neagră|Schwarzer Kaffee|Café noir|Café solo|Caffè nero|Café simples|Zwarte koffie|Czarna kawa|Fekete kávé|Černá káva|Черно кафе|Чорна кава|Sade kahve'],
  ['latte', 'drinks', 54, 2.9, 4.3, 2.9, 0, 'cup', 240, 'Caffè latte|Cafea cu lapte|Milchkaffee|Café au lait|Café con leche|Caffellatte|Galão|Koffie verkeerd|Kawa z mlekiem|Tejeskávé|Káva s mlékem|Кафе с мляко|Кава з молоком|Sütlü kahve'],
  ['tea', 'drinks', 1, 0, 0.3, 0, 0, 'cup', 240, 'Tea (unsweetened)|Ceai neîndulcit|Tee (ungesüßt)|Thé (non sucré)|Té (sin azúcar)|Tè (senza zucchero)|Chá (sem açúcar)|Thee (ongezoet)|Herbata (bez cukru)|Tea (cukor nélkül)|Čaj (neslazený)|Чай (без захар)|Чай (без цукру)|Çay (şekersiz)'],
  ['orange-juice', 'drinks', 45, 0.7, 10.4, 0.2, 0.2, 'glass', 250, 'Orange juice|Suc de portocale|Orangensaft|Jus d’orange|Zumo de naranja|Succo d’arancia|Sumo de laranja|Sinaasappelsap|Sok pomarańczowy|Narancslé|Pomerančový džus|Портокалов сок|Апельсиновий сік|Portakal suyu'],
  ['apple-juice', 'drinks', 46, 0.1, 11.3, 0.1, 0.2, 'glass', 250, 'Apple juice|Suc de mere|Apfelsaft|Jus de pomme|Zumo de manzana|Succo di mela|Sumo de maçã|Appelsap|Sok jabłkowy|Almalé|Jablečný džus|Ябълков сок|Яблучний сік|Elma suyu'],
  ['cola', 'drinks', 42, 0, 10.6, 0, 0, 'can', 330, 'Cola|Cola|Cola|Cola|Refresco de cola|Cola|Refrigerante de cola|Cola|Cola|Kóla|Kola|Кола|Кола|Kola'],
  ['cola-zero', 'drinks', 0.3, 0, 0, 0, 0, 'can', 330, 'Cola (zero sugar)|Cola fără zahăr|Cola (zuckerfrei)|Cola (sans sucre)|Refresco de cola sin azúcar|Cola (senza zucchero)|Cola (sem açúcar)|Cola (zonder suiker)|Cola (bez cukru)|Kóla (cukormentes)|Kola (bez cukru)|Кола (без захар)|Кола (без цукру)|Kola (şekersiz)'],
  ['beer', 'drinks', 43, 0.5, 3.6, 0, 0, 'bottle', 500, 'Beer|Bere|Bier|Bière|Cerveza|Birra|Cerveja|Bier|Piwo|Sör|Pivo|Бира|Пиво|Bira'],
  ['red-wine', 'drinks', 85, 0.1, 2.6, 0, 0, 'glass', 150, 'Red wine|Vin roșu|Rotwein|Vin rouge|Vino tinto|Vino rosso|Vinho tinto|Rode wijn|Wino czerwone|Vörösbor|Červené víno|Червено вино|Червоне вино|Kırmızı şarap'],
  ['white-wine', 'drinks', 82, 0.1, 2.6, 0, 0, 'glass', 150, 'White wine|Vin alb|Weißwein|Vin blanc|Vino blanco|Vino bianco|Vinho branco|Witte wijn|Wino białe|Fehérbor|Bílé víno|Бяло вино|Біле вино|Beyaz şarap'],
  ['spirits', 'drinks', 231, 0, 0, 0, 0, 'shot', 40, 'Spirits (40%)|Tărie (țuică, vodcă 40%)|Spirituosen (40 %)|Alcool fort (40 %)|Licor fuerte (40 %)|Superalcolico (40%)|Aguardente (40%)|Sterke drank (40%)|Wódka (40%)|Pálinka, vodka (40%)|Lihovina (40 %)|Ракия, водка (40%)|Міцний алкоголь (40%)|Rakı, votka (%40)'],
  ['energy-drink', 'drinks', 45, 0, 11, 0, 0, 'can', 250, 'Energy drink|Băutură energizantă|Energydrink|Boisson énergisante|Bebida energética|Bevanda energetica|Bebida energética|Energiedrank|Napój energetyczny|Energiaital|Energetický nápoj|Енергийна напитка|Енергетичний напій|Enerji içeceği'],

  ['sarmale', 'dishes', 150, 8, 8, 9.5, 1.5, 'piece', 80, 'Cabbage rolls (sarmale)|Sarmale|Kohlrouladen (Sarmale)|Chou farci (sarmale)|Rollitos de col (sarmale)|Involtini di cavolo (sarmale)|Charutos de couve (sarmale)|Koolrolletjes (sarmale)|Gołąbki|Töltött káposzta|Plněné zelí (sarmale)|Сарми|Голубці|Lahana sarması'],
  ['mici', 'dishes', 260, 17, 2, 21, 0, 'piece', 60, 'Grilled minced-meat rolls (mici)|Mici|Hackfleischröllchen (Mici)|Mici (rouleaux de viande grillés)|Mici (rollitos de carne a la parrilla)|Mici (rotolini di carne alla griglia)|Mici (rolinhos de carne grelhados)|Mici (gegrilde gehaktrolletjes)|Mici (grillowane kiełbaski z mięsa mielonego)|Mici (grillezett darált hús)|Mici (grilované válečky z mletého masa)|Кебапчета|Мічі (смажені ковбаски з фаршу)|Köfte (mici)'],
  ['meatball-soup', 'dishes', 55, 3.5, 4, 2.8, 0.6, 'bowl', 350, 'Meatball soup (ciorbă de perișoare)|Ciorbă de perișoare|Saure Suppe mit Fleischbällchen|Soupe aigre aux boulettes|Sopa agria de albóndigas|Zuppa acidula con polpettine|Sopa azeda com almôndegas|Zure soep met gehaktballetjes|Kwaśna zupa z pulpetami|Savanyú húsgombócleves|Kyselá polévka s masovými knedlíčky|Супа топчета|Кислий суп з фрикадельками|Ekşili köfte çorbası'],
  ['tripe-soup', 'dishes', 80, 5, 3, 5.5, 0, 'bowl', 350, 'Tripe soup (ciorbă de burtă)|Ciorbă de burtă|Kuttelsuppe|Soupe aux tripes|Sopa de callos|Zuppa di trippa|Sopa de dobrada|Pensensoep|Flaki|Pacalleves|Dršťková polévka|Шкембе чорба|Суп із рубця|İşkembe çorbası'],
  ['chicken-soup', 'dishes', 45, 3, 4.5, 1.5, 0.3, 'bowl', 350, 'Chicken noodle soup|Supă de pui cu tăiței|Hühnersuppe mit Nudeln|Soupe de poulet aux vermicelles|Sopa de pollo con fideos|Brodo di pollo con pastina|Canja de galinha|Kippensoep met vermicelli|Rosół z makaronem|Húsleves cérnametélttel|Kuřecí vývar s nudlemi|Пилешка супа с фиде|Курячий суп з локшиною|Şehriyeli tavuk çorbası'],
  ['vegetable-soup', 'dishes', 35, 1.2, 5.5, 0.8, 1.2, 'bowl', 350, 'Vegetable soup|Supă de legume|Gemüsesuppe|Soupe de légumes|Sopa de verduras|Zuppa di verdure|Sopa de legumes|Groentesoep|Zupa jarzynowa|Zöldségleves|Zeleninová polévka|Зеленчукова супа|Овочевий суп|Sebze çorbası'],
  ['polenta-cheese', 'dishes', 140, 5.5, 14, 7, 0.8, 'serving', 300, 'Polenta with cheese and sour cream|Mămăligă cu brânză și smântână|Polenta mit Käse und Sauerrahm|Polenta au fromage et à la crème|Polenta con queso y nata agria|Polenta con formaggio e panna acida|Polenta com queijo e natas|Polenta met kaas en zure room|Polenta z serem i śmietaną|Túrós puliszka tejföllel|Polenta se sýrem a smetanou|Качамак със сирене и сметана|Мамалига з бринзою і сметаною|Peynirli ve kremalı mısır lapası'],
  ['zacusca', 'dishes', 110, 1.5, 8, 8, 2.5, 'tbsp', 20, 'Vegetable spread (zacuscă)|Zacuscă|Gemüseaufstrich (Zacuscă)|Tartinade de légumes (zacuscă)|Paté de verduras (zacuscă)|Crema di verdure (zacuscă)|Pasta de legumes (zacuscă)|Groentespread (zacuscă)|Pasta warzywna (zacuscă)|Zöldségkrém (zakuszka)|Zeleninová pomazánka (zacuscă)|Зеленчуков пастет (лютеница)|Овочева ікра|Sebze ezmesi (zacuscă)'],
  ['beef-salad', 'dishes', 200, 6, 8, 16, 1.8, 'serving', 150, 'Beef salad with mayonnaise (salată de boeuf)|Salată de boeuf|Fleischsalat mit Mayonnaise|Salade de bœuf à la mayonnaise|Ensaladilla con carne|Insalata russa con carne|Salada russa com carne|Huzarensalade|Sałatka jarzynowa z mięsem|Franciasaláta hússal|Vlašský salát s masem|Руска салата|Олів’є|Rus salatası (etli)'],
  ['pizza', 'dishes', 235, 10, 30, 8.5, 1.8, 'slice', 110, 'Pizza margherita|Pizza margherita|Pizza Margherita|Pizza margherita|Pizza margarita|Pizza margherita|Pizza margherita|Pizza margherita|Pizza margherita|Margherita pizza|Pizza margherita|Пица Маргарита|Піца маргарита|Margarita pizza'],
  ['hamburger', 'dishes', 250, 13, 27, 10, 1.5, 'piece', 110, 'Hamburger|Hamburger|Hamburger|Hamburger|Hamburguesa|Hamburger|Hambúrguer|Hamburger|Hamburger|Hamburger|Hamburger|Хамбургер|Гамбургер|Hamburger'],
  ['fries', 'dishes', 312, 3.4, 41, 15, 3.8, 'serving', 117, 'French fries|Cartofi prăjiți|Pommes frites|Frites|Patatas fritas|Patatine fritte|Batatas fritas|Friet|Frytki|Hasábburgonya|Hranolky|Пържени картофи|Картопля фрі|Patates kızartması'],
  ['lasagna', 'dishes', 150, 8.5, 13, 7, 1.2, 'serving', 250, 'Lasagna|Lasagna|Lasagne|Lasagnes|Lasaña|Lasagne|Lasanha|Lasagne|Lasagne|Lasagne|Lasagne|Лазаня|Лазанья|Lazanya'],
  ['spaghetti-bolognese', 'dishes', 140, 6.5, 17, 4.8, 1.5, 'serving', 350, 'Spaghetti bolognese|Spaghete bolognese|Spaghetti Bolognese|Spaghettis bolognaise|Espaguetis a la boloñesa|Spaghetti alla bolognese|Esparguete à bolonhesa|Spaghetti bolognese|Spaghetti po bolońsku|Bolognai spagetti|Špagety po boloňsku|Спагети болонезе|Спагеті болоньєзе|Bolonez soslu spagetti'],
  ['omelette', 'dishes', 154, 10.6, 0.6, 11.7, 0, 'serving', 120, 'Omelette|Omletă|Omelett|Omelette|Tortilla francesa|Frittata|Omelete|Omelet|Omlet|Omlett|Omeleta|Омлет|Омлет|Omlet'],
  ['schnitzel', 'dishes', 250, 20, 12, 13, 0.8, 'piece', 150, 'Chicken schnitzel|Șnițel de pui|Hähnchenschnitzel|Escalope de poulet panée|Escalope de pollo|Cotoletta di pollo|Panado de frango|Kipschnitzel|Kotlet z kurczaka panierowany|Rántott csirkemell|Kuřecí řízek|Пилешки шницел|Курячий шніцель|Tavuk şinitzel'],
  ['fried-egg', 'dishes', 196, 13.6, 0.8, 14.8, 0, 'piece', 46, 'Fried egg|Ou ochi|Spiegelei|Œuf au plat|Huevo frito|Uovo fritto|Ovo estrelado|Spiegelei|Jajko sadzone|Tükörtojás|Volské oko|Пържено яйце|Яєчня-глазунья|Sahanda yumurta'],
  ['scrambled-eggs', 'dishes', 149, 10, 1.6, 11, 0, 'serving', 120, 'Scrambled eggs|Omletă jumări|Rührei|Œufs brouillés|Huevos revueltos|Uova strapazzate|Ovos mexidos|Roerei|Jajecznica|Rántotta|Míchaná vejce|Бъркани яйца|Яєшня-бовтанка|Çırpılmış yumurta'],
  ['sandwich', 'dishes', 260, 13, 26, 11, 1.5, 'piece', 150, 'Ham and cheese sandwich|Sandviș cu șuncă și cașcaval|Schinken-Käse-Sandwich|Sandwich jambon-fromage|Sándwich de jamón y queso|Panino prosciutto e formaggio|Sanduíche de fiambre e queijo|Broodje ham-kaas|Kanapka z szynką i serem|Sonkás-sajtos szendvics|Sendvič se šunkou a sýrem|Сандвич с шунка и кашкавал|Сендвіч із шинкою та сиром|Jambonlu kaşarlı sandviç'],
  ['cozonac', 'dishes', 350, 8, 52, 12, 1.5, 'slice', 50, 'Sweet bread (cozonac)|Cozonac|Hefezopf (Cozonac)|Brioche roumaine (cozonac)|Pan dulce (cozonac)|Pan dolce (cozonac)|Pão doce (cozonac)|Zoet brood (cozonac)|Drożdżowa babka (cozonac)|Kalács|Mazanec (cozonac)|Козунак|Паска (козонак)|Paskalya çöreği (cozonac)'],
  ['papanasi', 'dishes', 300, 9, 35, 14, 0.8, 'serving', 200, 'Cheese doughnuts with jam (papanași)|Papanași|Quarkkrapfen mit Konfitüre (Papanași)|Beignets au fromage blanc (papanași)|Buñuelos de requesón (papanași)|Ciambelle di ricotta (papanași)|Sonhos de requeijão (papanași)|Kwarkbollen met jam (papanași)|Pączki serowe z dżemem (papanași)|Túrófánk lekvárral|Tvarohové koblihy s džemem|Понички с извара и сладко|Сирні пончики з варенням|Reçelli peynirli lokma (papanași)'],
  ['shawarma', 'dishes', 230, 11, 22, 11, 1.8, 'piece', 400, 'Chicken shawarma wrap|Shaorma de pui|Hähnchen-Dürüm|Wrap shawarma au poulet|Shawarma de pollo|Shawarma di pollo|Shawarma de frango|Shoarmarol met kip|Kebab z kurczakiem w tortilli|Csirkés gyros tortillában|Kuřecí kebab v tortille|Пилешки дюнер|Шаурма з куркою|Tavuk dürüm'],
  ['caesar-salad', 'dishes', 130, 9, 6, 8, 1.5, 'bowl', 300, 'Caesar salad with chicken|Salată Caesar cu pui|Caesar Salad mit Hähnchen|Salade César au poulet|Ensalada César con pollo|Insalata Caesar con pollo|Salada César com frango|Caesarsalade met kip|Sałatka Cezar z kurczakiem|Cézár saláta csirkével|Caesar salát s kuřetem|Салата Цезар с пилешко|Салат Цезар з куркою|Tavuklu Sezar salata'],
  ['greek-salad', 'dishes', 105, 3.5, 4.5, 8.5, 1.5, 'bowl', 250, 'Greek salad|Salată grecească|Griechischer Salat|Salade grecque|Ensalada griega|Insalata greca|Salada grega|Griekse salade|Sałatka grecka|Görög saláta|Řecký salát|Гръцка салата|Грецький салат|Çoban salata (Yunan)'],
];

/** @typedef {{ id: string, category: string, kcal: number, protein: number, carbs: number, fat: number, fiber: number, portion: string, portionGrams: number, names: Record<string, string> }} Food */

/** @type {Food[]} */
export const FOODS = ROWS.map(([id, category, kcal, protein, carbs, fat, fiber, portion, portionGrams, names]) => {
  const list = names.split('|');
  if (list.length !== NAME_LOCALES.length) throw new Error(`${id}: ${list.length} names`);
  return { id, category, kcal, protein, carbs, fat, fiber, portion, portionGrams, names: Object.fromEntries(NAME_LOCALES.map((code, i) => [code, list[i]])) };
});

export const FOOD_BY_ID = new Map(FOODS.map((food) => [food.id, food]));

export const foodName = (food, locale) => food.names[locale] ?? food.names.en;

/** Lower case, without diacritics, for matching what people type. */
export const fold = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();

const wordsOf = (text) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * Foods with a word starting with each word of `query`: in their name in
 * `locale` first, then in English, then in any language. Names that start
 * with the query come first.
 */
export function searchFoods(query, locale, { limit = 20, category } = {}) {
  const words = wordsOf(query);
  const pool = category ? FOODS.filter((food) => food.category === category) : FOODS;
  if (!words.length) return pool.slice(0, limit);
  const hits = [];
  for (const food of pool) {
    const local = wordsOf(foodName(food, locale));
    const matches = (list) => words.every((word) => list.some((candidate) => candidate.startsWith(word)));
    let rank;
    if (matches(local)) rank = local[0].startsWith(words[0]) ? 0 : 1;
    else if (matches(wordsOf(food.names.en))) rank = 2;
    // A dish's name in another language, such as "sarmale" or "telemea".
    else if (matches(Object.values(food.names).flatMap(wordsOf))) rank = 3;
    else continue;
    hits.push({ food, rank });
  }
  // Other languages only when the page's language and English find nothing.
  const best = hits.some((hit) => hit.rank < 3) ? hits.filter((hit) => hit.rank < 3) : hits;
  return best
    .sort((a, b) => a.rank - b.rank || foodName(a.food, locale).localeCompare(foodName(b.food, locale), locale))
    .slice(0, limit)
    .map((hit) => hit.food);
}
