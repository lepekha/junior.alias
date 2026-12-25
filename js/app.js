// Screens and moving between them.
import { confetti, h, icon, reduceMotion, replay, svg } from './dom.js';
import { keepScreenOn, play, prepareSounds } from './feedback.js';
import { Game, MIN_TEAMS, TEAM_ANIMALS } from './game.js';
import {
  CARDS, CATEGORIES, LANGUAGES, ROUND_DURATIONS, TARGET_SCORES, cardGroupsInGame, cardWord, isHidden, language, markShown,
  saveSettings, settings, shownCards, teamName, text, visibleCount,
} from './store.js';

const app = document.getElementById('app');
/** The game in progress. */
let game = null;
let homeCard = 'cat';
/** Pictures of the next cards, held here so the browser keeps them ready. */
let preloaded = [];

// Shared parts

const cardImage = (card, isSmall = false) =>
  h('img', { class: 'picture', src: `images/cards/${isSmall ? 'small/' : ''}${card}.webp`, alt: '', draggable: false });

const avatar = (team, size) => h('span', { class: `avatar ${team.animal}`, style: `--size: ${size / 10}rem` },
  h('img', { src: `images/team_${team.animal}.svg`, alt: '' }));

const mainButton = (label, iconName, onclick, props = {}) =>
  h('button', { class: 'main-button', onclick, ...props }, h('span', { class: 'disc' }, icon(iconName)), h('span', {}, label));

const secondaryButton = (label, iconName, onclick, className = '') =>
  h('button', { class: `secondary-button ${className}`, onclick }, iconName && icon(iconName), h('span', {}, label));

const roundButton = (iconName, label, onclick) =>
  h('button', { class: 'round-button', 'aria-label': label, onclick }, icon(iconName));

const sectionTitle = (label) => h('h2', { class: 'section-title' }, label);

const toggle = (label, key) => h('label', { class: 'toggle' }, h('span', {}, label),
  h('input', {
    type: 'checkbox', role: 'switch', checked: settings[key],
    onchange: (event) => { settings[key] = event.target.checked; saveSettings(); },
  }));

/** A screen with a title on top, scrolling content and buttons that float over it. */
function page(title, parent, content, bottom) {
  return h('div', { class: 'screen page' },
    h('header', { class: 'bar' }, roundButton('back', text('back'), () => go(parent)), h('h1', {}, title)),
    h('div', { class: 'scroll' }, h('div', { class: 'column' }, content)),
    bottom && h('div', { class: 'bottom' }, h('div', { class: 'column' }, bottom)));
}

const wiggle = (event) => replay(event.currentTarget, 'wiggle');

// Main screen, settings and rules

function homeScreen() {
  const front = () => h('div', { class: 'front-card', 'data-card': homeCard }, cardImage(homeCard));
  const cards = h('div', { class: 'home-cards', 'aria-hidden': 'true', onclick: () => {
    const others = CATEGORIES.flatMap((category) => CARDS[category]).filter((card) => card !== homeCard);
    homeCard = others[Math.floor(Math.random() * others.length)];
    const old = cards.querySelector('.front-card:not(.leaving)');
    const next = front();
    next.classList.add('pop');
    old.before(next);
    old.classList.add('leaving');
    setTimeout(() => old.remove(), 300);
  } }, h('div', { class: 'card-back' }), front());

  return h('div', { class: 'screen home' },
    svg('0 0 118 68', '<rect y="34" width="118" height="34" rx="17"/><circle cx="33" cy="43" r="24"/><circle cx="57" cy="31" r="30"/><circle cx="85" cy="42" r="26"/>', 'cloud left'),
    svg('0 0 118 68', '<rect y="34" width="118" height="34" rx="17"/><circle cx="33" cy="43" r="24"/><circle cx="57" cy="31" r="30"/><circle cx="85" cy="42" r="26"/>', 'cloud right'),
    h('div', { class: 'hills', 'aria-hidden': 'true' }),
    h('div', { class: 'column' },
      h('div', { class: 'corner' }, roundButton('gear', text('settings'), () => go('settings'))),
      h('div', { class: 'middle' }, cards, h('h1', { class: 'logo' }, 'Junior ', h('span', {}, 'Alias'))),
      h('div', { class: 'buttons' },
        mainButton(text('newGame'), 'play', () => go('setup')),
        h('div', { class: 'pair' },
          secondaryButton(text('categories'), 'grid', () => go('categories')),
          secondaryButton(text('rules'), 'question', () => go('rules'))))));
}

function settingsScreen() {
  const languages = h('div', { class: 'languages', role: 'radiogroup', 'aria-label': text('home.language') },
    Object.entries(LANGUAGES).map(([code, name]) => h('label', { class: 'choice', lang: code },
      h('input', {
        type: 'radio', name: 'language', value: code, checked: language() === code,
        onchange: () => {
          settings.language = code;
          saveSettings();
          render();
          app.querySelector(`input[value=${code}]`).focus();
        },
      }), h('span', {}, name))));
  const canVibrate = 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches;
  return page(text('settings'), '', [
    sectionTitle(text('home.language')), languages,
    sectionTitle(text(canVibrate ? 'settings.feedback' : 'settings.sound')),
    h('div', { class: 'panel' },
      toggle(text('settings.sound'), 'isSoundOn'),
      canVibrate && toggle(text('settings.vibration'), 'isVibrationOn')),
  ]);
}

const rulesScreen = () => page(text('rules'), '',
  h('ol', { class: 'rules' }, [1, 2, 3, 4, 5].map((number) => h('li', {},
    h('img', { src: `images/rule_${number}.svg`, alt: '' }),
    h('div', {}, h('strong', {}, text(`rule.${number}.title`)), h('p', {}, text(`rule.${number}.text`)))))),
  mainButton(text('startGame'), 'play', () => go('setup')));

// New game

function setupScreen() {
  const teams = h('div', { class: 'teams' });
  const warning = h('p', { class: 'warning', role: 'status' }, text('setup.noCards'));
  const start = mainButton(text('startGame'), 'play', startGame);

  const showTeams = () => {
    saveSettings();
    teams.replaceChildren(...settings.teams.map(teamRow));
    if (settings.teams.length < TEAM_ANIMALS.length) {
      teams.append(h('button', { class: 'add-team', onclick: () => {
        const animal = TEAM_ANIMALS.find((name) => !settings.teams.some((team) => team.animal === name));
        settings.teams.push({ animal });
        showTeams();
        teams.children[settings.teams.length - 1].classList.add('pop');
      } }, icon('plus'), text('setup.addTeam')));
    }
  };

  const teamRow = (team) => h('div', { class: `team ${team.animal}` }, avatar(team, 42),
    h('input', {
      type: 'text', value: teamName(team), placeholder: text(`team.${team.animal}`), maxlength: '20',
      'aria-label': text('setup.teamName'), autocomplete: 'off', enterkeyhint: 'done',
      // Saved on every keystroke. An empty name brings the default one back.
      oninput: (event) => {
        const name = event.target.value.trim();
        if (name && name !== text(`team.${team.animal}`)) team.name = name;
        else delete team.name;
        saveSettings();
      },
      onblur: (event) => { event.target.value = teamName(team); },
      onkeydown: (event) => { if (event.key === 'Enter') event.target.blur(); },
    }),
    settings.teams.length > MIN_TEAMS && h('button', {
      class: 'remove', 'aria-label': `${text('setup.removeTeam')}: ${teamName(team)}`,
      onclick: () => { settings.teams = settings.teams.filter((other) => other !== team); showTeams(); },
    }, icon('cross')));

  const options = (key, label, values, format) => h('div', { class: 'options', role: 'radiogroup', 'aria-label': label },
    h('span', {}, label),
    values.map((value) => h('label', { class: 'choice' },
      h('input', {
        type: 'radio', name: key, checked: settings[key] === value,
        onchange: () => { settings[key] = value; saveSettings(); },
      }), h('span', {}, format(value)))));

  const checkCards = () => {
    const canStart = cardGroupsInGame().length > 0;
    start.disabled = !canStart;
    warning.hidden = canStart;
  };

  const boxes = {};
  const categoryTile = (id, onchange) => {
    boxes[id] = h('input', { type: 'checkbox', onchange: () => {
      onchange(boxes[id].checked);
      saveSettings();
      showSelection();
    } });
    return h('label', { class: `category ${id}` }, boxes[id], h('span', {},
      h('img', { src: `images/category_${id}.svg`, alt: '' }), text(`category.${id}`)));
  };
  const showSelection = () => {
    boxes.mixed.checked = settings.isMixed;
    for (const id of CATEGORIES) boxes[id].checked = !settings.isMixed && settings.categories.includes(id);
    checkCards();
  };
  const categories = [
    // Turning it off brings the earlier selection back.
    categoryTile('mixed', (isOn) => { settings.isMixed = isOn; }),
    ...CATEGORIES.map((category) => categoryTile(category, (isOn) => {
      const selected = settings.isMixed ? [] : settings.categories;
      settings.isMixed = false;
      settings.categories = CATEGORIES.filter((id) => (id === category ? isOn : selected.includes(id)));
    })),
  ];

  showTeams();
  showSelection();
  return page(text('newGame'), '', [
    sectionTitle(text('setup.teams')), teams,
    h('div', { class: 'panel' },
      options('roundDuration', text('setup.roundTime'), ROUND_DURATIONS, (value) => text('setup.seconds', value)),
      options('targetScore', text('setup.playTo'), TARGET_SCORES, String),
      toggle(text('setup.showWord'), 'showsWord'),
      toggle(text('setup.skipPenalty'), 'skipCostsPoint'),
      toggle(text('setup.untimedLastWord'), 'lastWordIsUntimed')),
    sectionTitle(text('categories')), h('div', { class: 'categories' }, categories),
  ], [warning, start]);
}

function startGame() {
  const { roundDuration, targetScore, showsWord, skipCostsPoint, lastWordIsUntimed } = settings;
  prepareSounds();
  game = new Game({
    teams: settings.teams.map((team) => ({ animal: team.animal, name: teamName(team) })),
    cardGroups: cardGroupsInGame(),
    shown: shownCards,
    rules: { roundDuration, targetScore, showsWord, skipCostsPoint, lastWordIsUntimed },
    onEvent: play,
    onCardShown: markShown,
  });
  keepScreenOn(true);
  go('game');
}

// Categories

const categoriesScreen = () => page(text('categories'), '', [
  h('p', { class: 'hint' }, text('categories.hint')),
  CATEGORIES.map((category) => {
    const total = CARDS[category].length;
    const visible = visibleCount(category);
    return h('button', { class: 'category-row', onclick: () => go(`categories/${category}`) },
      h('span', { class: `tile ${category}` }, h('img', { src: `images/category_${category}.svg`, alt: '' })),
      h('span', { class: 'names' }, h('strong', {}, text(`category.${category}`)),
        h('span', {}, visible === total ? text('count.cards', total) : text('cards.inPlayCount', visible, total))),
      icon('forward'));
  }),
]);

/** Parents hide single cards here. */
function categoryScreen(category) {
  const cards = CARDS[category];
  const count = h('strong', { role: 'status' });
  const showAll = h('button', { class: 'text-button', onclick: () => {
    settings.hiddenCards = settings.hiddenCards.filter((card) => !cards.includes(card));
    boxes.forEach((box) => { box.checked = true; });
    update();
  } }, text('cards.showAll'));
  const boxes = cards.map((card) => h('input', {
    type: 'checkbox', checked: !isHidden(card),
    onchange: (event) => {
      settings.hiddenCards = settings.hiddenCards.filter((other) => other !== card);
      if (!event.target.checked) settings.hiddenCards.push(card);
      update();
    },
  }));
  const update = () => {
    saveSettings();
    const visible = visibleCount(category);
    count.textContent = text('cards.inPlayCount', visible, cards.length);
    showAll.disabled = visible === cards.length;
  };
  update();
  return page(text(`category.${category}`), 'categories', [
    h('p', { class: 'hint' }, text('cards.hint')),
    h('div', { class: 'count-row' }, count, showAll),
    h('div', { class: 'card-grid' }, cards.map((card, index) => h('label', { class: 'card-tile' }, boxes[index],
      h('span', {}, cardImage(card, true), h('b', { style: `--letters: ${longestWord(cardWord(card))}` }, cardWord(card)),
        h('small', { class: 'shown' }, text('cards.inPlay')), h('small', { class: 'hidden' }, text('cards.hidden')),
        h('i', {}, icon('check')))))),
  ]);
}

const longestWord = (words) => Math.max(...words.split(/[ -]/).map((word) => word.length));

// Game

function gameScreen() {
  const screens = {
    ready: readyScreen, playing: roundScreen, paused: pauseScreen,
    timeUp: timeUpScreen, roundResult: resultScreen, winner: winnerScreen,
  };
  return screens[game.phase]();
}

/** Does something with the game and shows the next screen when the phase changes. */
function act(action) {
  const { phase } = game;
  action();
  if (game.phase !== phase) render();
}

function preloadCards() {
  preloaded = [game.card, ...game.deck.upcoming(6)].map((card) => cardImage(card));
}

function readyScreen() {
  preloadCards();
  const team = game.currentTeam;
  const isComputer = !matchMedia('(any-pointer: coarse)').matches;
  const isTablet = Math.min(screen.width, screen.height) >= 700;
  const hint = isComputer ? 'game.passComputer' : isTablet ? 'game.passTablet' : 'game.passDevice';
  return h('div', { class: 'screen game' }, h('div', { class: 'column' },
    h('div', { class: 'corner left' }, roundButton('cross', text('game.exit'), askToExit)),
    h('div', { class: 'middle' },
      h('div', { class: 'pop', onclick: wiggle }, avatar(team, 180)),
      h('div', {}, h('p', { class: 'hint big' }, text('game.explaining')), h('h1', {}, teamName(team))),
      h('p', { class: 'hint' }, text(hint))),
    mainButton(text('game.start'), 'play', () => act(() => game.startRound()))));
}

const pauseScreen = () => h('div', { class: 'screen game' }, h('div', { class: 'column' },
  h('div', { class: 'middle' }, h('div', { class: 'pause-sign pop' }, icon('pause')), h('h1', {}, text('game.pause'))),
  mainButton(text('game.resume'), 'play', () => act(() => game.resume())),
  secondaryButton(text('game.exit'), null, askToExit, 'red')));

/** Updates the running round. Set while the round is on screen. */
let updateRound = null;
let answerCard = null;

function roundScreen() {
  const team = game.currentTeam;
  const clock = h('div', { class: 'clock', role: 'timer', 'aria-label': text('game.timeLeft') });
  const bar = h('div', {});
  const pill = (key, iconName, className) => {
    const number = h('span', {});
    return { number, element: h('div', { class: `pill ${className}`, role: 'img' }, icon(iconName), number), label: text(key) };
  };
  const skipped = pill('game.skipped', 'cross', 'red');
  const guessed = pill('game.guessed', 'check', 'green');
  const stack = h('div', { class: 'stack' });
  let card = null;
  let lastSeconds = null;

  const setCount = ({ number, element, label }, count) => {
    if (number.textContent === String(count)) return;
    if (number.textContent) replay(element, 'bounce');
    number.textContent = count;
    element.setAttribute('aria-label', `${label}: ${count}`);
  };

  const showCard = () => {
    const isFirst = card === null;
    card = h('div', { class: `play-card ${isFirst ? '' : 'next'}` }, cardImage(game.card),
      game.rules.showsWord && h('p', {}, cardWord(game.card)), h('div', { class: 'tint' }));
    if (!game.rules.showsWord) card.classList.add('no-word');
    stack.prepend(card);
    addSwipe(card);
    preloadCards();
  };

  const move = (element, x, y) => {
    element.style.transform = `translate(${x}px, ${y * 0.2}px) rotate(${x / 20}deg)`;
    const tint = element.querySelector('.tint');
    tint.style.background = x > 0 ? 'var(--green)' : 'var(--red)';
    tint.style.opacity = Math.min(Math.abs(x) / SWIPE, 1) * 0.25;
  };

  answerCard = (isGuessed, x = 0, y = 0) => {
    const old = card;
    const { phase } = game;
    if (!game.answer(isGuessed)) return settle(old);
    if (game.phase !== phase) return render();
    // The answer counts at once. The old card flies away on top of the next one.
    old.classList.remove('next');
    old.classList.add('thrown');
    move(old, x, y);
    old.querySelector('.tint').style.opacity = 0.25;
    if (reduceMotion()) {
      old.remove();
    } else {
      const direction = isGuessed ? 1 : -1;
      if (!x) old.querySelector('.tint').style.background = isGuessed ? 'var(--green)' : 'var(--red)';
      old.animate([
        { transform: old.style.transform, opacity: 1 },
        { transform: `translate(${direction * 900}px, ${y * 0.2}px) rotate(${direction * 45}deg)`, opacity: 0 },
      ], { duration: 300, easing: 'ease-in', fill: 'forwards' }).finished.then(() => old.remove(), () => old.remove());
    }
    showCard();
    updateRound();
  };

  const settle = (element) => {
    element.classList.add('settling');
    move(element, 0, 0);
  };

  const addSwipe = (element) => {
    let start = null;
    let last = null;
    let speed = 0;
    element.addEventListener('pointerdown', (event) => {
      if (start || event.button) return;
      start = last = event;
      speed = 0;
      element.classList.remove('settling', 'next');
      element.setPointerCapture(event.pointerId);
    });
    element.addEventListener('pointermove', (event) => {
      if (event.pointerId !== start?.pointerId) return;
      const time = event.timeStamp - last.timeStamp;
      if (time > 0) speed = 0.6 * speed + 0.4 * (event.clientX - last.clientX) / time;
      last = event;
      move(element, event.clientX - start.clientX, event.clientY - start.clientY);
    });
    const end = (event) => {
      if (event.pointerId !== start?.pointerId) return;
      const x = event.clientX - start.clientX;
      const y = event.clientY - start.clientY;
      // A finger that stopped before lifting is not a flick.
      const flick = event.timeStamp - last.timeStamp > 80 ? 0 : speed * 250;
      start = null;
      const isFlick = Math.abs(x + flick) > SWIPE * 2 && flick * x > 0;
      if (event.type === 'pointerup' && (Math.abs(x) > SWIPE || isFlick)) answerCard(x > 0, x, y);
      else settle(element);
    };
    element.addEventListener('pointerup', end);
    element.addEventListener('pointercancel', end);
  };

  updateRound = () => {
    const seconds = game.secondsLeft;
    setCount(skipped, game.skippedCount);
    setCount(guessed, game.guessedCount);
    if (game.isLastWord) {
      if (!clock.classList.contains('last-word')) {
        clock.className = 'clock last-word pop';
        clock.replaceChildren(h('small', {}, text('game.timeUp')), h('strong', {}, text('game.lastWord')));
      }
    } else if (seconds !== lastSeconds) {
      clock.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      const isEnding = seconds <= 5;
      clock.classList.toggle('ending', isEnding);
      bar.classList.toggle('ending', isEnding);
      if (isEnding && lastSeconds !== null) replay(clock, 'bounce');
    }
    lastSeconds = seconds;
    bar.style.width = `${(seconds / game.rules.roundDuration) * 100}%`;
  };

  const answerButton = (label, iconName, isGuessed) =>
    h('button', { class: `answer ${isGuessed ? 'green' : 'coral'}`, onclick: () => answerCard(isGuessed) }, icon(iconName), h('span', {}, label));

  showCard();
  updateRound();
  return h('div', { class: 'screen game round' }, h('div', { class: 'column' },
    h('header', { class: 'round-header' }, avatar(team, 44),
      h('div', {}, h('small', {}, text('game.explaining')), h('strong', {}, teamName(team))),
      roundButton('pause', text('game.pause'), () => act(() => game.pause()))),
    h('div', { class: 'timer' }, h('div', {}, clock, h('div', { class: 'pills' }, skipped.element, guessed.element)),
      h('div', { class: 'time-bar', 'aria-hidden': 'true' }, bar)),
    stack,
    h('div', { class: 'answers' }, answerButton(text('game.skip'), 'cross', false), answerButton(text('game.guessed'), 'check', true))));
}

/** How far a card is dragged to count as an answer. */
const SWIPE = 100;

/** A smiling face, or a puzzled one with a straight mouth: skipping a card is nothing to be sad about. */
const face = (isHappy) => svg('0 0 100 100', `<circle cx="50" cy="50" r="46" fill="#FFC928" stroke="#173057" stroke-width="6"/>
  <circle cx="34" cy="40" r="6" fill="#173057"/><circle cx="66" cy="40" r="6" fill="#173057"/>
  <path d="${isHappy ? 'M32 62Q50 86 68 62' : 'M32 62L62 66'}" fill="none" stroke="#173057" stroke-width="6" stroke-linecap="round"/>`);

function timeUpScreen() {
  const tile = (count, label, isGuessed) => h('div', { class: `count-tile pop ${isGuessed ? 'green' : 'red'}` },
    h('div', { onclick: wiggle }, h('span', { class: 'face' }, face(isGuessed), h('i', {}, icon(isGuessed ? 'check' : 'cross'))),
      h('strong', {}, count), h('span', {}, label)));
  return h('div', { class: 'screen game time-up' }, h('div', { class: 'column' },
    h('div', { class: 'middle' },
      h('div', { class: 'pop' }, h('img', { class: 'watch', src: 'images/rule_4.svg', alt: '', onclick: wiggle })),
      h('h1', {}, text('game.timeUp')),
      h('div', { class: 'count-tiles' },
        tile(game.skippedCount, text('game.skipped'), false), tile(game.guessedCount, text('game.guessed'), true))),
    mainButton(text('game.toResult'), 'right', () => act(() => game.showRoundResult()))));
}

function resultScreen() {
  const team = game.currentTeam;
  const points = h('b', {});
  const table = h('div', {});
  const next = h('div', {});
  const rows = game.entries.map((entry, index) => {
    const status = h('span', { class: 'status' });
    const row = h('button', { class: 'result-row', onclick: () => { game.toggleEntry(index); update(); } },
      h('span', { class: `tile ${CATEGORIES.find((category) => CARDS[category].includes(entry.card))}` }, cardImage(entry.card, true)),
      h('strong', {}, cardWord(entry.card)), status);
    return { entry, row, status };
  });
  const update = () => {
    for (const { entry, status } of rows) {
      const key = entry.isGuessed ? 'game.guessed' : entry.isUnfinished ? 'game.unfinished' : 'game.skipped';
      status.classList.toggle('green', entry.isGuessed);
      status.replaceChildren(icon(entry.isGuessed ? 'check' : 'cross'), text(key));
    }
    const sum = game.roundPoints;
    const sign = sum > 0 ? '+' : sum < 0 ? '−' : '';
    points.textContent = sign + Math.abs(sum);
    points.className = sum < 0 ? 'red' : 'green';
    replay(points, 'bounce');
    table.replaceChildren(...game.projectedScores.map((score) => h('div', { class: 'score' },
      avatar(score.team, 26), h('span', {}, teamName(score.team)), h('b', {}, score.points))));
    const confirm = () => act(() => game.confirmRound());
    next.replaceChildren(game.isWinningRound
      ? mainButton(text('result.toWinner'), 'trophy', confirm)
      : mainButton(text('result.next'), 'right', confirm));
  };
  update();
  return h('div', { class: 'screen game result' },
    h('header', { class: 'column' }, h('h1', {}, text('result.title')),
      h('div', { class: 'round-points' }, avatar(team, 32), h('strong', {}, teamName(team)), points),
      h('p', { class: 'hint' }, text('result.hint'))),
    h('div', { class: 'scroll' }, h('div', { class: 'column' }, rows.map(({ row }) => row))),
    h('div', { class: 'column footer' },
      h('div', { class: 'scoreboard' }, h('h2', {}, text('result.score', game.rules.targetScore)), table), next));
}

function winnerScreen() {
  const { winner } = game;
  confetti();
  return h('div', { class: 'screen page winner' },
    h('div', { class: 'scroll' }, h('div', { class: 'column' },
      h('div', { class: 'pop' }, h('img', { class: 'trophy', src: 'images/trophy.svg', alt: '', onclick: (event) => { wiggle(event); confetti(); } })),
      h('h1', {}, text('winner.title', teamName(winner.team))),
      h('p', { class: 'hint' }, text('winner.guessed', winner.guessedCards)),
      h('ol', { class: 'ranking' }, game.ranking.map((score, index) => h('li', {},
        h('i', {}, index + 1), avatar(score.team, 36), h('span', {}, teamName(score.team)), h('b', {}, score.points)))))),
    h('div', { class: 'bottom' }, h('div', { class: 'column' },
      mainButton(text('winner.playAgain'), 'again', () => endGame('setup')),
      secondaryButton(text('winner.home'), 'home', () => endGame('')))));
}

/** Slides up from the bottom to ask before the game ends and the score is lost. */
function askToExit() {
  if (document.querySelector('dialog')) return;
  const dialog = h('dialog', { 'aria-labelledby': 'exit-title', onclose: () => dialog.remove(),
    onclick: (event) => { if (event.target === dialog) dialog.close(); } },
  h('div', { class: 'column' },
    h('h1', { id: 'exit-title' }, text('game.exitQuestion')), h('p', { class: 'hint' }, text('game.exitWarning')),
    mainButton(text('game.keepPlaying'), 'play', () => dialog.close()),
    secondaryButton(text('game.exit'), null, () => { dialog.close(); endGame(''); }, 'red')));
  document.body.append(dialog);
  dialog.showModal();
}

function endGame(route) {
  game = null;
  preloaded = [];
  keepScreenOn(false);
  document.querySelector('.confetti')?.remove();
  go(route);
}

// Moving between screens. The address after # is the screen, so the browser's Back button works.

const currentRoute = () => location.hash.slice(1);

function go(route) {
  if (currentRoute() === route) render();
  else location.hash = route;
}

function screenFor(route) {
  const [name, category] = route.split('/');
  switch (name) {
    case 'setup': return setupScreen();
    case 'settings': return settingsScreen();
    case 'rules': return rulesScreen();
    case 'categories': return CATEGORIES.includes(category) ? categoryScreen(category) : categoriesScreen();
    case 'game': return game ? gameScreen() : homeScreen();
    default: return homeScreen();
  }
}

function render() {
  updateRound = null;
  answerCard = null;
  document.documentElement.lang = language();
  app.replaceChildren(screenFor(currentRoute()));
}

addEventListener('hashchange', () => {
  if (game && currentRoute() !== 'game') {
    if (game.phase === 'winner') {
      endGame(currentRoute());
      return;
    }
    // Back during a game asks first.
    history.pushState(null, '', '#game');
    game.pause();
    render();
    askToExit();
    return;
  }
  render();
});

document.addEventListener('visibilitychange', () => {
  if (!game) return;
  if (document.hidden) act(() => game.pause());
  else keepScreenOn(true);
});

addEventListener('beforeunload', (event) => {
  if (game && game.phase !== 'winner') event.preventDefault();
});

// On a computer the arrow keys answer like a swipe.
addEventListener('keydown', (event) => {
  if (!answerCard || event.repeat) return;
  if (event.key === 'ArrowRight') answerCard(true);
  if (event.key === 'ArrowLeft') answerCard(false);
});

setInterval(() => {
  if (game?.phase !== 'playing') return;
  act(() => game.tick());
  updateRound?.();
}, 100);

render();
