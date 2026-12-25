// Rules of the game and the round timer, without any screens.

export const TEAM_ANIMALS = ['cat', 'hare', 'bear', 'fox', 'frog', 'fish'];
export const MIN_TEAMS = 2;

/** Two answers closer together than this are one accidental double tap. */
const ANSWER_INTERVAL = 250;
/** Taps this soon after a screen appears are meant for the previous one, so they are ignored. */
const SETTLE_INTERVAL = 800;
const FINAL_SECONDS = 5;

function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Shuffled cards that don't repeat until all of them have been shown. */
export class Deck {
  /** Starts with the cards that earlier games have not shown. */
  constructor(cards, shown = new Set()) {
    this.cards = cards;
    this.pile = shuffled(cards.filter((card) => !shown.has(card)));
    this.pileCards = new Set(this.pile);
  }

  draw() {
    if (!this.pile.length) {
      // The first pile may hold only a few cards. They wait at the bottom, so they don't come back too soon.
      this.pile = [
        ...shuffled(this.cards.filter((card) => this.pileCards.has(card))),
        ...shuffled(this.cards.filter((card) => !this.pileCards.has(card))),
      ];
      this.pileCards = new Set(this.cards);
      // Don't show the same one twice in a row after a reshuffle.
      const last = this.pile.length - 1;
      if (last > 0 && this.pile[last] === this.lastDrawn) {
        [this.pile[0], this.pile[last]] = [this.pile[last], this.pile[0]];
      }
    }
    this.lastDrawn = this.pile.pop();
    return this.lastDrawn;
  }
}

/**
 * Takes one card from every group in a random order, then goes around again.
 * Each group has its own deck, so its cards don't repeat until all of them have been shown.
 */
export class MixedDeck {
  constructor(groups, shown) {
    this.decks = groups.filter((cards) => cards.length).map((cards) => new Deck(cards, shown));
    this.next = [];
  }

  draw() {
    this.#fill(1);
    return this.next.shift();
  }

  /** The next cards, so their pictures can be loaded in advance. */
  upcoming(count) {
    this.#fill(count);
    return this.next.slice(0, count);
  }

  #fill(count) {
    const largest = Math.max(...this.decks.map((deck) => deck.cards.length));
    while (this.next.length < count) {
      // A group with few cards sits out some of the turns, or its cards would come back too often.
      const turn = this.decks.filter((deck) => Math.random() * largest < deck.cards.length);
      this.next.push(...shuffled(turn).map((deck) => deck.draw()));
    }
  }
}

/** One game: whose turn it is, the current card, the points, the phases and the timer. */
export class Game {
  /**
   * cardGroups: lists of cards that are played evenly
   * rules: { roundDuration, targetScore, showsWord, skipCostsPoint, lastWordIsUntimed }
   * phase: ready (the device is passed on), playing, paused, timeUp, roundResult, winner
   */
  constructor({ teams, cardGroups, shown, rules, onEvent = () => {}, onCardShown = () => {}, now = () => performance.now() }) {
    this.rules = rules;
    this.scores = teams.map((team) => ({ team, points: 0, guessedCards: 0 }));
    this.deck = new MixedDeck(cardGroups, shown);
    this.card = this.deck.draw();
    this.currentIndex = 0;
    this.entries = [];
    this.winner = null;
    this.isLastWord = false;
    this.secondsLeft = rules.roundDuration;
    this.onEvent = onEvent;
    this.onCardShown = onCardShown;
    this.now = now;
    this.phase = 'ready';
    this.phaseStart = -Infinity;
  }

  get currentTeam() { return this.scores[this.currentIndex].team; }
  get guessedCount() { return this.entries.filter((entry) => entry.isGuessed).length; }
  /** The card left without an answer when time ran out never costs a point. */
  get skippedCount() { return this.entries.filter((entry) => !entry.isGuessed && !entry.isUnfinished).length; }
  get roundPoints() { return this.guessedCount - (this.rules.skipCostsPoint ? this.skippedCount : 0); }

  /** Scores with the current round added. A total never goes below zero. */
  get projectedScores() {
    return this.scores.map((score, index) => (index !== this.currentIndex ? score : {
      team: score.team,
      points: Math.max(0, score.points + this.roundPoints),
      guessedCards: score.guessedCards + this.guessedCount,
    }));
  }

  get isWinningRound() { return this.projectedScores[this.currentIndex].points >= this.rules.targetScore; }
  /** Best score first; equal scores keep the playing order. */
  get ranking() { return [...this.scores].sort((a, b) => b.points - a.points); }

  startRound() {
    if (this.phase !== 'ready' || !this.#isSettled()) return;
    this.secondsLeft = this.rules.roundDuration;
    this.timeLeft = this.secondsLeft * 1000;
    this.lastAnswer = -Infinity;
    this.isLastWord = false;
    this.#run();
    this.onCardShown(this.card);
  }

  pause() {
    this.tick();
    // The last tick may have ended the round.
    if (this.phase !== 'playing') return;
    this.timeLeft = this.deadline - this.now();
    this.#setPhase('paused');
  }

  resume() {
    if (this.phase === 'paused') this.#run();
  }

  /** Called several times a second while a round is running. */
  tick() {
    if (this.phase !== 'playing' || this.isLastWord) return;
    const left = this.deadline - this.now();
    if (left <= 0) {
      this.secondsLeft = 0;
      this.onEvent('timeUp');
      if (this.rules.lastWordIsUntimed) this.isLastWord = true;
      else this.#endRound(false, true);
      return;
    }
    const seconds = Math.ceil(left / 1000);
    if (seconds === this.secondsLeft) return;
    this.secondsLeft = seconds;
    if (seconds <= FINAL_SECONDS) this.onEvent('tick');
  }

  /** Returns false when the answer is ignored: the round isn't running or it was a double tap. */
  answer(isGuessed) {
    if (this.phase !== 'playing' || this.now() - this.lastAnswer < ANSWER_INTERVAL) return false;
    this.lastAnswer = this.now();
    if (this.isLastWord) {
      this.#endRound(isGuessed, false);
    } else {
      this.entries.push({ card: this.card, isGuessed, isUnfinished: false });
      this.card = this.deck.draw();
      this.onCardShown(this.card);
    }
    this.onEvent(isGuessed ? 'guessed' : 'skipped');
    return true;
  }

  showRoundResult() {
    if (this.phase === 'timeUp' && this.#isSettled()) this.#setPhase('roundResult');
  }

  toggleEntry(index) {
    if (this.phase === 'roundResult') this.entries[index].isGuessed = !this.entries[index].isGuessed;
  }

  /** Adds the round to the score, then names the winner or passes the turn. */
  confirmRound() {
    if (this.phase !== 'roundResult' || !this.#isSettled()) return;
    const isWinning = this.isWinningRound;
    this.scores = this.projectedScores;
    this.entries = [];
    if (isWinning) {
      this.winner = this.scores[this.currentIndex];
      this.#setPhase('winner');
      this.onEvent('win');
    } else {
      this.currentIndex = (this.currentIndex + 1) % this.scores.length;
      this.card = this.deck.draw();
      this.#setPhase('ready');
    }
  }

  #run() {
    this.deadline = this.now() + this.timeLeft;
    this.#setPhase('playing');
  }

  /** The card on screen joins the list, so players can still mark it as guessed. */
  #endRound(isGuessed, isUnfinished) {
    this.entries.push({ card: this.card, isGuessed, isUnfinished });
    this.#setPhase('timeUp');
  }

  #setPhase(phase) {
    this.phase = phase;
    this.phaseStart = this.now();
  }

  #isSettled() { return this.now() - this.phaseStart >= SETTLE_INTERVAL; }
}
