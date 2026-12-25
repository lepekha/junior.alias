// Settings, texts and everything else the game remembers in this browser.
import { CARDS, TEXTS } from './data.js';
import { MIN_TEAMS, TEAM_ANIMALS } from './game.js';

export const LANGUAGES = { uk: 'Українська', en: 'English', ru: 'Русский' };
export const ROUND_DURATIONS = [30, 60, 90];
export const TARGET_SCORES = [20, 30, 50];
export const CATEGORIES = Object.keys(CARDS);
export { CARDS };

/** Texts that only the web version needs. */
const WEB_TEXTS = {
  uk: { 'game.passComputer': 'Покличте до екрана гравця, який пояснюватиме. Картинку має бачити лише він.', back: 'Назад' },
  en: { 'game.passComputer': 'Call the player who will explain to the screen. Nobody else should see the picture.', back: 'Back' },
  ru: { 'game.passComputer': 'Позовите к экрану игрока, который будет объяснять. Картинку должен видеть только он.', back: 'Назад' },
};

const DEFAULTS = {
  language: null,
  isSoundOn: true,
  isVibrationOn: true,
  teams: [{ animal: 'cat' }, { animal: 'hare' }],
  roundDuration: 60,
  targetScore: 20,
  showsWord: true,
  skipCostsPoint: false,
  lastWordIsUntimed: false,
  categories: ['animals', 'food'],
  // Plays with every category evenly. The selection above stays saved for when this is turned off.
  isMixed: false,
  hiddenCards: [],
};

// Pages of one GitHub user share the storage, so the names carry a prefix.
function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(`juniorAlias.${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(`juniorAlias.${key}`, JSON.stringify(value));
  } catch {
    // Storage can be off or full. The game still works, it only forgets.
  }
}

/** Keeps saved values that still make sense, so an update never breaks or resets the rest. */
export function cleanSettings(saved) {
  const result = structuredClone(DEFAULTS);
  if (!saved || typeof saved !== 'object') return result;
  if (saved.language in LANGUAGES) result.language = saved.language;
  if (ROUND_DURATIONS.includes(saved.roundDuration)) result.roundDuration = saved.roundDuration;
  if (TARGET_SCORES.includes(saved.targetScore)) result.targetScore = saved.targetScore;
  for (const key of ['isSoundOn', 'isVibrationOn', 'showsWord', 'skipCostsPoint', 'lastWordIsUntimed', 'isMixed']) {
    if (typeof saved[key] === 'boolean') result[key] = saved[key];
  }
  if (Array.isArray(saved.categories)) result.categories = CATEGORIES.filter((id) => saved.categories.includes(id));
  if (Array.isArray(saved.hiddenCards)) result.hiddenCards = saved.hiddenCards.filter((id) => typeof id === 'string');
  if (Array.isArray(saved.teams)) {
    const animals = new Set();
    const teams = saved.teams.filter((team) => TEAM_ANIMALS.includes(team?.animal) && !animals.has(team.animal) && animals.add(team.animal))
      .map(({ animal, name }) => (typeof name === 'string' ? { animal, name } : { animal }));
    if (teams.length >= MIN_TEAMS) result.teams = teams;
  }
  return result;
}

export const settings = cleanSettings(load('settings', null));
const shownList = load('shownCards', []);
export const shownCards = new Set(Array.isArray(shownList) ? shownList : []);

export function saveSettings() {
  save('settings', settings);
}

export function language() {
  if (settings.language) return settings.language;
  const known = (navigator.languages ?? [navigator.language]).map((tag) => tag.slice(0, 2)).find((tag) => tag in LANGUAGES);
  return known ?? 'en';
}

/** The text in the chosen language. Numbers and names take the places of %lld and %@. */
export function text(key, ...values) {
  let format = WEB_TEXTS[language()][key] ?? TEXTS[language()][key] ?? key;
  if (typeof format === 'object') format = format[new Intl.PluralRules(language()).select(values[0])] ?? format.other;
  let next = 0;
  return format.replace(/%(?:(\d+)\$)?(?:lld|@)/g, (_, position) => values[position ? position - 1 : next++]);
}

export const cardWord = (card) => text(`card.${card}`);
export const teamName = (team) => team.name || text(`team.${team.animal}`);
export const isHidden = (card) => settings.hiddenCards.includes(card);
export const visibleCount = (category) => CARDS[category].filter((card) => !isHidden(card)).length;

/** Cards of the selected categories that parents have not hidden. A mixed game takes them from every category evenly. */
export function cardGroupsInGame() {
  const groups = settings.isMixed ? Object.values(CARDS) : [settings.categories.flatMap((category) => CARDS[category])];
  return groups.map((cards) => cards.filter((card) => !isHidden(card))).filter((cards) => cards.length);
}

export function markShown(card) {
  // A card comes back only when the whole selection has been shown, so a new cycle starts here.
  // In a mixed game every category has a cycle of its own.
  if (shownCards.has(card)) {
    for (const other of cardGroupsInGame().find((cards) => cards.includes(card)) ?? [card]) shownCards.delete(other);
  }
  shownCards.add(card);
  save('shownCards', [...shownCards]);
}
