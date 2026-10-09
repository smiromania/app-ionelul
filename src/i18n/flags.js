/**
 * One flag per locale for the language menu. Kept apart from locales.js, which
 * scripts/prerender.js reads under plain Node and so can't import images.
 * English shows the UK flag and Portuguese the Brazilian one (the Portuguese
 * strings are Brazilian). SVGs are from flag-icons (MIT), see the licence file.
 */
import bg from '../assets/flags/bg.svg?url';
import cs from '../assets/flags/cs.svg?url';
import de from '../assets/flags/de.svg?url';
import en from '../assets/flags/en.svg?url';
import es from '../assets/flags/es.svg?url';
import fr from '../assets/flags/fr.svg?url';
import hu from '../assets/flags/hu.svg?url';
import it from '../assets/flags/it.svg?url';
import nl from '../assets/flags/nl.svg?url';
import pl from '../assets/flags/pl.svg?url';
import pt from '../assets/flags/pt.svg?url';
import ro from '../assets/flags/ro.svg?url';
import tr from '../assets/flags/tr.svg?url';
import uk from '../assets/flags/uk.svg?url';

export const FLAGS = { en, ro, de, fr, es, it, pt, nl, pl, hu, cs, bg, uk, tr };
